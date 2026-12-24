// Every drill the coach knows, each shown by the app's own player.
import { fold, h, icon, row, select, topBar } from './dom.js';
import { checksFor, clips, goalFor, goalOf, judge, player, prefs, sideFor } from '../store.js';
import { KINDS, MOVES, moveOf } from '../analysis/moves.js';
import { checkById } from '../analysis/checks.js';
import { habits, tell } from '../analysis/compare.js';
import { bounds, drawBody, frameAt, shaped } from './figure.js';
import { LM } from '../analysis/landmarks.js';
import { demo } from './basics.js';
import { practiceOn } from './plan.js';

const PARTS = {
  stance: 'In your stance', set: 'Before you start', top: 'At the top of the circle', launch: 'As your hands start', contact: 'At contact', hold: 'As you hold the bat out', release: 'At release', finish: 'As you finish',
};
// The parts of the move in the order they happen.
const ORDER = ['stance', 'set', 'load', 'top', 'plant', 'launch', 'contact', 'hold', 'release', 'finish'];
const partOf = (c, sport) => (c.phase === 'plant' ? (sport === 'hitting' ? 'As your front foot lands' : 'As you land') : PARTS[c.phase]);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What the player's last reps say about each check: { id: { side, times, of } | { good, of } }. */
async function lately(who, sport, move) {
  const [goals, now, reps] = await Promise.all([clips('goal', sport, who), goalFor(sport, who), clips('rep', sport, who)]), said = {};
  const judged = reps.filter((r) => moveOf(r) === move).slice(0, 12).map((r) => { const g = goalOf(r, goals, now); return g && judge(r, g); }).filter(Boolean);
  if (judged.length < 3) return said;
  for (const c of checksFor(move)) {
    const good = judged.filter((r) => r.matches.some((m) => m.id === c.id)).length;
    if (good) said[c.id] = { good, of: judged.length };
  }
  for (const f of habits(judged).filter((x) => x.times > 1).reverse()) said[f.id] = f;
  return said;
}

let picked = null; // the move looked at last, to come back to
export async function drills() {
  const { sport } = prefs(), who = await player(), goal = await goalFor(sport, who);
  if (!KINDS[sport].some(([, m]) => m === picked)) picked = null;
  let move = picked ?? (goal ? moveOf(goal) : sport);
  const body = h('div.notes.drill-list');
  async function draw() {
    const said = await lately(who, sport, move), checks = checksFor(move), at = (c) => said[c.id];
    const line = (c) => { const s = at(c); return row(`#drill-${c.id}`, c.label, s?.times ? tell(s).title : '', { alert: s?.times > 0 }); };
    const now = checks.filter((c) => at(c)?.times).sort((a, b) => at(b).times - at(a).times).slice(0, 3), groups = new Map();
    for (const c of [...checks].sort((a, b) => ORDER.indexOf(a.phase) - ORDER.indexOf(b.phase))) { const p = partOf(c, sport); groups.set(p, [...(groups.get(p) ?? []), c]); }
    const parts = [...groups].map(([title, list]) => fold(title, String(list.length), h('ul.menu', {}, list.map(line))));
    // With nothing to fix yet, the first part stands open instead.
    if (!now.length && parts.length) parts[0].open = true;
    body.replaceChildren(...[now.length > 0 && h('section.part', {}, h('h2', {}, 'Work on these'), h('ul.menu', {}, now.map(line))), ...parts].filter(Boolean));
    if (!checks.length) body.replaceChildren(h('p', {}, 'Every check is turned off in the coach’s settings.'));
    snapshots(body, sport, sideFor(sport, who), move).catch((e) => console.error(e));
  }
  await draw();
  return { el: h('section.page.drills', {}, topBar('Drills', '#plan'), h('p', {}, 'Tap one to see how it should look.'),
    sport === 'hitting' && select('kind', 'Which swing', KINDS.hitting.map(([name, m]) => [m, name]), move, (m) => { move = picked = m; draw(); }), body) };
}

/** A small picture of the right moment at the head of each line, close on the part it is about. */
async function snapshots(body, sport, side, move) {
  const d = move === 'bunting' ? null : await demo(sport, side), done = new Map();
  if (!d) return;
  for (const a of body.querySelectorAll('.menu a')) {
    const c = checksFor(move).find((x) => `#drill-${x.id}` === a.hash), i = frameAt(d, d.analysis.times[c.phase] ?? 0);
    if (!done.has(i)) { const full = Object.assign(document.createElement('canvas'), { width: d.width, height: d.height }); await d.paint(full.getContext('2d'), i); done.set(i, full); }
    const p = d.frames[i].p, at = c.joints.map((n) => [p[LM[n] * 4] * d.height, p[LM[n] * 4 + 1] * d.height]), size = 250;
    const mid = (k) => at.reduce((s, v) => s + v[k], 0) / at.length, keep = (v, max) => Math.min(max - size, Math.max(0, v - size / 2));
    const small = h('canvas.shot', { width: 168, height: 168, 'aria-hidden': 'true' }), ctx = small.getContext('2d'), x = keep(mid(0), d.width), y = keep(mid(1), d.height);
    ctx.drawImage(done.get(i), x, y, size, size, 0, 0, 168, 168);
    ctx.scale(168 / size, 168 / size); ctx.translate(-x, -y);
    drawBody(ctx, p, (q) => [q.x * d.height, q.y * d.height], { width: 5, mark: [] });
    if (!body.isConnected) return;
    a.prepend(small);
  }
}

/** One of them: how it should look, what goes wrong, and what to do about it. */
export async function drill(id) {
  const { sport } = prefs(), who = await player(), goal = await goalFor(sport, who);
  const move = [picked, goal && moveOf(goal), sport, ...KINDS[sport].map(([, m]) => m)].find((m) => m && checksFor(m).some((c) => c.id === id));
  const check = move && checksFor(move).find((c) => c.id === id);
  if (!check) return { el: h('section.page', {}, topBar(checkById[id]?.label ?? 'Drill', '#drills'), h('p', {}, 'This one is turned off in the coach’s settings.'), h('a.button.main', { href: '#drills' }, 'All drills')) };
  const w = MOVES[move], mine = (await lately(who, sport, move))[id];
  const sides = ['low', 'high'].filter((s) => check[s]).sort((a, b) => (b === mine?.side) - (a === mine?.side));
  // What goes wrong for this player comes first; the other way round stays folded.
  const say = (t) => [h('p', {}, t.why), h('p.drill', {}, h('strong', {}, 'Try this: '), t.fix)];
  const stage = h('div.film-room.demo', { hidden: true });
  const practise = goal && moveOf(goal) === move;
  const el = h('section.page.review', {}, topBar(check.label, '#drills'), stage,
    h('div.notes', {},
      sides.map((side) => { const t = tell({ id, check, side }), own = mine?.times && mine.side === side; return mine?.times && !own ? fold(t.title, null, say(t)) : h('article', {}, own && h('span.flag', {}, `${mine.times} of your last ${mine.of}`), h('h2', {}, t.title), say(t)); }),
      !mine?.times && mine?.good && h('section', {}, h('h3', {}, check.good), h('p', {}, `It matched your goal in ${mine.good} of your last ${mine.of} ${w.reps}.`))),
    practise && h('button.main', { type: 'button', onclick: () => practiceOn(who, move, id, 10) }, icon('camera'), `10 ${w.reps} on just this`));
  let stop = () => {};
  return { el, shown: async () => {
    const d = move === 'bunting' ? null : await demo(sport, sideFor(sport, who));
    if (!d || !el.isConnected) return;
    const canvas = h('canvas', { role: 'img', 'aria-label': `The app’s player, showing this ${partOf(check, sport).toLowerCase()}` }), when = h('figcaption', {}, '');
    stage.append(h('div.views.one', {}, h('figure', {}, canvas, when)));
    stage.hidden = false;
    stop = loop(canvas, d, check, (still) => { when.textContent = still ? partOf(check, sport) : 'How it should look'; });
  }, leave: () => stop() };
}

/** Plays the move slowly, over and over, and stops at the moment that counts. */
function loop(canvas, d, check, tell2) {
  const box = shaped(bounds(d, 0.1), d, 1.12), key = frameAt(d, d.analysis.times[check.phase]), W = d.width, H = d.height, k = 1.5;
  canvas.width = Math.round(box.w * W * k); canvas.height = Math.round(box.h * H * k);
  const ctx = canvas.getContext('2d'), whole = Object.assign(document.createElement('canvas'), { width: W, height: H }), wc = whole.getContext('2d');
  let on = true, timer = 0;
  const show = async (i) => {
    await d.paint(wc, i);
    if (!on) return;
    ctx.setTransform(k, 0, 0, k, -box.x * W * k, -box.y * H * k);
    ctx.drawImage(whole, 0, 0);
    if (i === key) drawBody(ctx, d.frames[i].p, (q) => [q.x * H, q.y * H], { width: 5, mark: check.joints });
    tell2(i === key);
  };
  const step = async (i) => {
    const began = performance.now();
    try { await show(i); } catch (e) { console.error(e); return; }
    if (!on || calm()) return;
    const last = i === d.frames.length - 1, wait = i === key ? 2200 : last ? 700 : 1000 / 45 / 0.34;
    timer = setTimeout(() => step(last ? 0 : i + 1), Math.max(0, wait - (performance.now() - began)));
  };
  step(calm() ? key : 0);
  return () => { on = false; clearTimeout(timer); };
}
