// Files the app writes and opens again: a backup of everything, or one goal,
// one rep or a coach's settings to send to someone else's app. Each is a zip
// with softball.json inside and one file per clip.
import { makeZip, openZip } from './zip.js';
import { MOVES } from './analysis/moves.js';
import { STRICT, checkById } from './analysis/checks.js';
import { addPlayer, called, chooseGoal, coachSettings, list, loadRaw, newId, player, players, put, remove, saveCoach, setPrefs, update } from './store.js';

const MARK = 'softball-coach';
const FORMAT = 1;

/** Packs clips by id. type: 'backup', 'goal', 'swing' or 'coach'. */
export async function pack(type, { ids = [], onProgress = () => {}, bare = false, ...rest }) {
  async function* files() {
    yield { name: 'softball.json', data: new TextEncoder().encode(JSON.stringify({ app: MARK, format: FORMAT, type, made: Date.now(), ...rest, clips: ids })) };
    for (const [i, id] of ids.entries()) {
      const raw = await loadRaw(id);
      if (raw && bare) raw.meta = { ...raw.meta, note: undefined };
      if (raw) yield { name: `clips/${id}.bin`, data: freeze(raw) };
      onProgress((i + 1) / ids.length);
    }
  }
  return makeZip(files());
}

const person = ({ id, name, bats, throws, created, goals, focus, medals, weekly }) => ({ id, name, bats, throws, created, goals, focus, medals, weekly });

/** Everything there is, or only goals and starred reps. */
export async function backup({ only = false, onProgress } = {}) {
  const rows = await list();
  const wanted = rows.filter((r) => (r.kind === 'goal' || r.kind === 'rep') && !r.light && (!only || r.kind === 'goal' || r.starred));
  return pack('backup', {
    ids: wanted.map((r) => r.id), onProgress,
    players: rows.filter((r) => r.kind === 'player').map(person), sessions: rows.filter((r) => r.kind === 'session'), speeds: rows.filter((r) => r.kind === 'speed'),
    history: rows.filter((r) => r.kind === 'rep' && (r.light || !wanted.includes(r))).map(({ thumb, bat, ...r }) => ({ ...r, light: true })),
    coach: coachSettings(), now: (await player()).id,
  });
}
export const packGoal = (goal) => pack('goal', { ids: [goal.id] });
export const packCoach = () => pack('coach', { coach: coachSettings() });
export async function packRep(rep, goal) {
  const who = (await players()).find((p) => p.id === rep.player);
  // A player's own notes stay on their phone.
  return pack('swing', { bare: true, ids: [rep.id, ...(goal ? [goal.id] : [])], players: who ? [person(who)] : [] });
}

/**
 * Opens a file from the app and stores what is in it. Returns { type, ... } with
 * what came in, or { type: 'coach', settings } to be confirmed first. Throws
 * where the file is something else or damaged.
 */
export async function open(blob, onProgress = () => {}) {
  const zip = await openZip(blob);
  const head = JSON.parse(new TextDecoder().decode(await zip.read('softball.json')));
  if (head?.app !== MARK) throw new Error('another kind of file');
  if (!(head.format <= FORMAT)) throw new Error('made by a newer version');
  const coach = cleanCoach(head.coach);
  if (head.type === 'coach') return { type: 'coach', settings: coach };

  const names = zip.names.filter((n) => /^clips\/[a-z0-9]{6,24}\.bin$/i.test(n));
  const before = await list(), there = new Set(before.map((r) => r.id));
  const people = (head.players ?? []).map(cleanPlayer).filter(Boolean);
  const me = await player();
  const out = { type: head.type, clips: 0, players: 0, rep: null, goal: null };

  if (head.type !== 'goal') {
    for (const p of people) if (!there.has(p.id)) { await addPlayer(p); there.add(p.id); out.players++; }
  }
  const known = new Set((await players()).map((p) => p.id));
  const order = head.type === 'swing' ? names.sort((a, b) => head.clips.indexOf(b.slice(6, -4)) - head.clips.indexOf(a.slice(6, -4))) : names;
  for (const [i, name] of order.entries()) {
    const clip = cleanClip(thaw(await zip.read(name)));
    if (!clip) continue;
    if (head.type === 'goal') {
      if (clip.meta.kind !== 'goal') continue;
      const id = newId();
      Object.assign(clip.meta, { id, player: me.id, created: Date.now() });
      clip.row.id = id;
    } else if (!known.has(clip.meta.player)) clip.meta.player = me.id;
    const old = before.find((r) => r.id === clip.meta.id);
    if (!old || old.light) { await put(clip.meta, clip.row); out.clips++; }
    // A swing that went to a coach and came back keeps everything, and gains what the coach drew on it.
    else if (head.type === 'swing' && clip.meta.drawn) await update(old.id, { drawn: [...(old.drawn ?? []).filter((d) => !clip.meta.drawn.some((n) => n.t === d.t)), ...clip.meta.drawn].sort((a, b) => a.t - b.t).slice(0, 12) });
    out[clip.meta.kind] = clip.meta;
    if (clip.meta.kind === 'goal' && head.type !== 'backup') await chooseGoal(clip.meta);
    onProgress((i + 1) / order.length);
  }
  if (head.type === 'backup') {
    for (const r of [...(head.history ?? []).map((h) => cleanMeta({ ...h, light: true })), ...(head.sessions ?? []).map(cleanSession), ...(head.speeds ?? []).map(cleanSpeed)]) {
      if (r && !there.has(r.id) && known.has(r.player)) await put(r);
    }
    if (coach && !coachSettings()) await saveCoach(coach);
    // A new phone starts with an empty player, which has now had its day. So has one given a name that came back with the backup.
    const twin = me.auto || !called(me) || people.some((p) => p.name.trim().toLowerCase() === me.name.trim().toLowerCase());
    // It may not be the one in use any more, where an earlier try was cut off halfway.
    const rows = await list(), spare = (p) => (p.id === me.id ? twin : p.auto) && !people.some((q) => q.id === p.id) && !rows.some((r) => r.player === p.id);
    if (people.length) for (const p of rows.filter((r) => r.kind === 'player' && spare(r))) {
      await remove(p.id);
      if (p.id === me.id) setPrefs({ player: people.some((q) => q.id === head.now) ? head.now : people[0].id });
    }
  } else if (head.type === 'swing' && out.rep) setPrefs({ player: out.rep.player, sport: out.rep.sport });
  if (head.type !== 'backup' && !out.clips && !out.rep && !out.goal) throw new Error('nothing in it');
  return out;
}

// --- one clip as bytes -----------------------------------------------------

/** Numbers and pictures go behind a small JSON part that points at them. */
export function freeze(value) {
  const blobs = [];
  let at = 0;
  const json = new TextEncoder().encode(JSON.stringify(value, (_, v) => {
    if (!(v instanceof ArrayBuffer) && !ArrayBuffer.isView(v)) return v;
    const bytes = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    blobs.push(bytes);
    at += bytes.length;
    return { $: v instanceof Float32Array ? 'f32' : 'bytes', at: at - bytes.length, n: bytes.length };
  }));
  const out = new Uint8Array(4 + json.length + at);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  let p = 4 + json.length;
  for (const b of blobs) { out.set(b, p); p += b.length; }
  return out;
}
export function thaw(bytes) {
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), from = 4 + n;
  return JSON.parse(new TextDecoder().decode(bytes.subarray(4, from)), (_, v) => {
    if (!v || typeof v !== 'object' || !v.$) return v;
    if (!(v.at >= 0 && v.n >= 0 && from + v.at + v.n <= bytes.length)) return null;
    const part = bytes.slice(from + v.at, from + v.at + v.n).buffer;
    return v.$ === 'f32' && v.n % 4 === 0 ? new Float32Array(part) : part;
  });
}

// --- files come from other people, so only what is expected gets in --------

const ID = /^[a-z0-9]{6,24}$/i;
const text = (v, most) => (typeof v === 'string' ? v.slice(0, most) : undefined);
const num = (v) => (Number.isFinite(v) ? v : undefined);
const side = (v) => (v === 'L' ? 'L' : 'R');
const numbers = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => Number.isFinite(v)));

function cleanPlayer(p) {
  if (!ID.test(p?.id)) return null;
  const links = (o, test) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => test(k, v)));
  return { id: p.id, name: text(p.name, 40)?.trim() || 'Player', bats: side(p.bats), throws: side(p.throws), created: num(p.created), goals: links(p.goals, (k, v) => ['hitting', 'pitching'].includes(k) && ID.test(v)), focus: links(p.focus, (k, v) => MOVES[k] && checkById[v]), medals: links(p.medals, (k, v) => /^(reps|days|weeks|match)\d{1,4}$/.test(k) && Number.isFinite(v)), ...(p.weekly >= 1 && p.weekly <= 7 ? { weekly: Math.round(p.weekly) } : {}) };
}
const cleanSession = (s) => (ID.test(s?.id) && ID.test(s.player) && Number.isFinite(s.created) && MOVES[s.move]
  ? { id: s.id, kind: 'session', player: s.player, sport: MOVES[s.move].sport, move: s.move, goal: ID.test(s.goal) ? s.goal : null, target: num(s.target) ?? 0, ...(checkById[s.only] ? { only: s.only } : {}), created: s.created } : null);

const cleanSpeed = (s) => (ID.test(s?.id) && ID.test(s.player) && Number.isFinite(s.created) && ['pitch', 'run'].includes(s.what) && s.seconds > 0.1 && s.seconds < 20 && s.feet > 5 && s.feet < 400
  ? { id: s.id, kind: 'speed', player: s.player, what: s.what, seconds: s.seconds, feet: s.feet, fps: num(s.fps) ?? 30, created: s.created } : null);

const cleanMetrics = (m) => Object.fromEntries(Object.entries(m ?? {}).filter(([k, v]) => checkById[k] && Number.isFinite(v?.value) && Number.isFinite(v?.confidence)).map(([k, v]) => [k, { value: v.value, confidence: v.confidence }]));
function cleanDrawn(all) {
  const line = (l) => (['pen', 'line', 'ring'].includes(l?.tool) && [0, 1, 2].includes(l.colour) && Array.isArray(l.pts) && l.pts.length > 1 && l.pts.length <= 1300 && l.pts.every(Number.isFinite) ? { tool: l.tool, colour: l.colour, pts: [...l.pts] } : null);
  const drawn = (Array.isArray(all) ? all : []).slice(0, 12).filter((d) => Number.isFinite(d?.t) && Array.isArray(d.lines)).map((d) => ({ t: d.t, lines: d.lines.slice(0, 60).map(line).filter(Boolean) })).filter((d) => d.lines.length);
  return drawn.length ? { drawn } : {};
}
function cleanMeta(m) {
  const a = m?.analysis;
  if (!ID.test(m?.id) || !['goal', 'rep'].includes(m.kind) || !MOVES[a?.sport] || !Number.isFinite(m.created) || !(m.width > 0 && m.height > 0)) return null;
  const analysis = {
    ok: true, sport: a.sport, side: side(a.side), dir: a.dir === -1 ? -1 : 1, facing: a.facing === -1 ? -1 : 1,
    scale: num(a.scale) ?? 0.2, slow: !!a.slow, stretch: num(a.stretch) || 1, topSpeed: num(a.topSpeed) ?? 0, fps: num(a.fps) || 30,
    times: numbers(a.times), metrics: cleanMetrics(a.metrics), ...(Number.isFinite(a.view) ? { view: a.view } : {}), ...(a.lite ? { lite: true } : {}), ...(a.picked ? { picked: true } : {}), ...(a.basic ? { basic: true } : {}),
  };
  return {
    id: m.id, kind: m.kind, sport: MOVES[a.sport].sport, side: side(m.side), source: m.source === 'live' ? 'live' : 'upload', created: m.created, width: m.width, height: m.height, analysis,
    player: ID.test(m.player) ? m.player : null, ...(m.kind === 'goal' ? { name: text(m.name, 40) } : {}),
    ...(ID.test(m.goal) ? { goal: m.goal } : {}), ...(ID.test(m.session) ? { session: m.session } : {}), ...(m.starred ? { starred: true } : {}), ...(m.light ? { light: true } : {}), ...(text(m.note, 300) ? { note: text(m.note, 300) } : {}), ...cleanDrawn(m.drawn),
    ...(m.thumb instanceof ArrayBuffer ? { thumb: m.thumb } : {}),
  };
}
function cleanClip(raw) {
  const meta = cleanMeta(raw?.meta), frames = raw?.row?.frames;
  if (!meta || !Array.isArray(frames) || !frames.length || frames.length > 3000) return null;
  const points = (v, n) => (v instanceof Float32Array && v.length === n ? v : null);
  const good = frames.filter((f) => Number.isFinite(f?.t) && f.jpeg instanceof ArrayBuffer).map((f) => {
    const p = points(f.p, 132), w = points(f.w, 99);
    return { t: f.t, p: w && p, w: p && w, jpeg: f.jpeg };
  });
  // Bat and ball are left out: the app reads them again when the clip is opened.
  return good.length ? { meta, row: { id: meta.id, frames: good } } : null;
}
function cleanCoach(c) {
  if (!c || typeof c !== 'object') return null;
  const strict = (v) => (v in STRICT ? { strict: v } : {});
  const words = (w) => Object.fromEntries([['cue', 80], ['fix', 400]].map(([k, most]) => [k, text(w?.[k], most)]).filter(([, v]) => v));
  return {
    ...strict(c.strict),
    checks: Object.fromEntries(Object.entries(c.checks ?? {}).filter(([k]) => checkById[k]).map(([k, v]) => [k, { ...(v?.off ? { off: true } : {}), ...strict(v?.strict), low: words(v?.low), high: words(v?.high) }])),
  };
}
