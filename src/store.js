// Keeps players, goals, reps and settings in this browser's own storage
// (IndexedDB). Nothing is uploaded. Where storage is blocked, the app still
// works until the page is closed.
//
// The 'meta' store holds small rows, told apart by kind:
//   goal, rep   a clip without its pictures, tied to a player
//   player      { name, bats, throws, goals: { sport: id }, focus: { move: id } }
//   session     one practice, tied to a player; its reps carry its id
//   speed       a timed pitch or run to first, tied to a player
//   coach       a coach's own settings for the checks, see analysis/checks.js
// The 'frames' store holds the pictures and body points of each clip.
import { BAT, CHECKS, coached } from './analysis/checks.js';
import { compare } from './analysis/compare.js';
import { moveOf } from './analysis/moves.js';

const KEEP_EACH = 60; // videos of reps kept per player, and in all; starred ones stay
const KEEP_ALL = 180;
let opening = null;
const memory = { meta: new Map(), frames: new Map() };

function open() {
  opening ??= new Promise((resolve) => {
    let req;
    try { req = indexedDB.open('softball-coach', 1); } catch { return resolve(null); }
    req.onupgradeneeded = () => {
      req.result.createObjectStore('meta', { keyPath: 'id' });
      req.result.createObjectStore('frames', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = req.onblocked = () => resolve(null);
  });
  return opening;
}

async function run(stores, mode, work) {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const req = work(...stores.map((s) => tx.objectStore(s)));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('storage'));
  });
}

export const persistent = async () => !!(await open());
const allRows = async () => ((await open()) ? run(['meta'], 'readonly', (m) => m.getAll()) : [...memory.meta.values()]);
const getRow = async (id) => ((await open()) ? run(['meta'], 'readonly', (m) => m.get(id)) : memory.meta.get(id));

/** Writes one row, and the clip's frames where given, as they are. */
export async function put(meta, row) {
  if (!(await open())) { memory.meta.set(meta.id, meta); if (row) memory.frames.set(row.id, row); return; }
  await run(row ? ['meta', 'frames'] : ['meta'], 'readwrite', (m, f) => { m.put(meta); if (row) f.put(row); });
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;

// --- players ---------------------------------------------------------------

let preparing = null;
/** Makes sure there is a player, and that clips from before players have one. */
function prepare() {
  preparing ??= (async () => {
    const rows = await allRows();
    settings = rows.find((r) => r.kind === 'coach')?.settings ?? null;
    if (rows.some((r) => r.kind === 'player')) return;
    const p = prefs();
    const first = { id: newId(), kind: 'player', name: 'Me', bats: p.bats ?? 'R', throws: p.throws ?? 'R', created: Date.now(), auto: true };
    await put(first);
    for (const r of rows) if ((r.kind === 'goal' || r.kind === 'rep') && !r.player) await put({ ...r, player: first.id });
  })().catch((e) => { preparing = null; throw e; });
  return preparing;
}

/** Everything but the pictures, newest first. */
export async function list() {
  await prepare();
  return (await allRows()).sort((a, b) => b.created - a.created);
}

export const players = async () => (await list()).filter((r) => r.kind === 'player').sort((a, b) => a.created - b.created);
export async function player() {
  const all = await players(), { player: id } = prefs();
  return all.find((p) => p.id === id) ?? all[0];
}
/** What the coach calls a player: the first name, or nothing where there is none yet. */
export const called = (who) => (['Me', 'Player'].includes(who.name) ? '' : who.name.trim().split(/\s+/)[0]);
export async function addPlayer(about) {
  const row = { bats: 'R', throws: 'R', ...about, id: about.id ?? newId(), kind: 'player', created: about.created ?? Date.now() };
  await prepare();
  await put(row);
  return row;
}
/** Removes a player with everything of theirs. The last one cannot go. */
export async function removePlayer(id) {
  const rows = await list();
  if (rows.filter((r) => r.kind === 'player').length < 2) return false;
  for (const r of rows) if (r.player === id) await remove(r.id);
  await remove(id);
  return true;
}
export const sideFor = (sport, who) => (sport === 'hitting' ? who.bats : who.throws);

// --- goals and reps --------------------------------------------------------

/** One player's clips of a kind and sport, newest first. */
export async function clips(kind, sport, who) {
  const id = (who ?? await player()).id;
  return (await list()).filter((c) => c.kind === kind && c.player === id && (!sport || c.sport === sport));
}

/** The goal a player is working toward now, or null. */
export async function goalFor(sport, who) {
  const p = who ?? await player(), goals = await clips('goal', sport, p);
  return goals.find((g) => g.id === p.goals?.[sport]) ?? goals[0] ?? null;
}
export async function chooseGoal(goal) {
  const p = await getRow(goal.player);
  if (p) await put({ ...p, goals: { ...p.goals, [goal.sport]: goal.id } });
}
/** The goals a rep can be compared with: a bunt only with bunts, and so on. */
export const goalsLike = (rep, goals) => goals.filter((g) => moveOf(g) === moveOf(rep));
/** The goal a rep was made for, or else the one in use, if it is the same move. */
export function goalOf(rep, goals, now) {
  const fit = goalsLike(rep, goals);
  return fit.find((g) => g.id === rep.goal) ?? fit.find((g) => g.id === now?.id) ?? fit[0] ?? null;
}
/** Compares a rep with a goal the way the coach set it up. */
export const judge = (rep, goal) => compare(rep.analysis, goal.analysis, checksFor(moveOf(rep)));

/** A clip with its pictures: { ...meta, frames: [{ t, p, w, jpeg: Blob }] }. */
export async function load(id) {
  const raw = await loadRaw(id);
  return raw && { ...raw.meta, frames: raw.row.frames.map((f) => ({ ...f, jpeg: new Blob([f.jpeg], { type: 'image/jpeg' }) })) };
}
export async function loadRaw(id) {
  const meta = await getRow(id);
  const row = (await open()) ? await run(['frames'], 'readonly', (f) => f.get(id)) : memory.frames.get(id);
  return meta && row ? { meta, row } : null;
}

/** Saves a clip for the player in use. A new goal becomes the one in use. */
export async function save(clip) {
  const { frames, ...rest } = clip;
  const meta = { ...rest, player: rest.player ?? (await player()).id };
  // Pictures are stored as plain bytes; some browsers lose blobs in storage.
  const row = { id: meta.id, frames: await Promise.all(frames.map(async (f) => ({ ...f, jpeg: await f.jpeg.arrayBuffer() }))) };
  try { await put(meta, row); } catch (e) {
    // Out of room: drop the oldest videos and try once more.
    const old = (await videos()).filter((c) => c.id !== meta.id);
    if (!old.length) throw e;
    for (const c of old.slice(-10)) await lighten(c);
    await put(meta, row);
  }
  if (meta.kind === 'goal') await chooseGoal(meta);
  await trim();
  // Asks the browser not to clear this when space runs low. Safe to repeat.
  globalThis.navigator?.storage?.persist?.().catch(() => {});
}

const videos = async () => (await list()).filter((c) => c.kind === 'rep' && !c.starred && !c.drawn && !c.light);
async function trim() {
  const each = new Map(), all = await videos();
  // The first video of each kind stays, to look back at how it all began.
  const firsts = new Set(), seen = new Set();
  for (const c of [...all].reverse()) { const k = `${c.player} ${moveOf(c)}`; if (!seen.has(k)) { seen.add(k); firsts.add(c.id); } }
  for (const [i, c] of all.filter((c) => !firsts.has(c.id)).entries()) {
    const n = (each.get(c.player) ?? 0) + 1;
    each.set(c.player, n);
    if (n > KEEP_EACH || i >= KEEP_ALL) await lighten(c);
  }
}
/** Drops a rep's video but keeps its numbers, which progress is drawn from. */
async function lighten({ thumb, bat, ...meta }) {
  await put({ ...meta, light: true });
  memory.frames.delete(meta.id);
  if (await open()) await run(['frames'], 'readwrite', (f) => { f.delete(meta.id); });
}

export async function update(id, change) {
  const meta = await getRow(id);
  if (meta) await put({ ...meta, ...change });
}

export async function remove(id) {
  memory.meta.delete(id); memory.frames.delete(id);
  if (await open()) await run(['meta', 'frames'], 'readwrite', (m, f) => { m.delete(id); f.delete(id); });
}

// --- a coach's settings ----------------------------------------------------

let settings = null;
export const coachSettings = () => settings;
export async function saveCoach(next) {
  await prepare();
  settings = next;
  if (next) await put({ id: 'coach', kind: 'coach', created: Date.now(), settings: next }); else await remove('coach');
}
/** The checks for a move, as the coach set them. Call list() or player() first. */
export const checksFor = (move) => coached(CHECKS[move], settings);
export const batChecks = () => coached(BAT, settings);

// --- small settings of this device -----------------------------------------

const DEFAULTS = { sport: 'hitting', voice: true, camera: 'environment', ghost: true, path: true, tracking: 'auto', count: 0, replay: true, pace: 0.25 };
export function prefs() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('softball-prefs') ?? '{}') }; } catch { return { ...DEFAULTS, ...prefs.memory }; }
}
export function setPrefs(change) {
  prefs.memory = { ...prefs(), ...change };
  try { localStorage.setItem('softball-prefs', JSON.stringify(prefs.memory)); } catch { /* kept for this visit */ }
  return prefs.memory;
}
