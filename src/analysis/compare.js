import { CHECKS, checkById } from './checks.js';
import { turn } from './track.js';

const MIN_CONFIDENCE = 0.5;
export const VIEW_LIMIT = 30; // degrees between camera angles before it matters
// The faster tracking lands up to about twice as far from the exact one as two
// exact readings land from each other, so with it only clear faults count.
const ROUGH = 1.8;
// The app's own drawn swing and pitch are a place to start, not one real player's
// form, so only clear differences from them count, and timing not at all.
const BASIC = 1.5;

/**
 * Compares a swing or pitch with the goal. Both are results of an analyzer in
 * moves.js. Returns the faults, worst first, and what matched.
 */
export function compare(mine, goal, checks = CHECKS[mine.sport]) {
  const viewGap = Math.abs(turn(mine.view ?? goal.view ?? 0, goal.view ?? mine.view ?? 0));
  const viewOff = viewGap > VIEW_LIMIT;
  const rough = !!(mine.lite || goal.lite);
  const faults = [], matches = [], skipped = [];
  let sum = 0, weights = 0;
  for (const check of checks) {
    const m = mine.metrics[check.id], g = goal.metrics[check.id];
    if (!m || !g || (rough && check.fine) || (goal.basic && check.timing)) continue;
    const item = { id: check.id, check, mine: m.value, goal: g.value };
    const confidence = Math.min(m.confidence, g.confidence);
    if (confidence < MIN_CONFIDENCE) { skipped.push({ ...item, reason: 'hidden' }); continue; }
    if (viewOff && check.flat) { skipped.push({ ...item, reason: 'angle' }); continue; }
    const delta = check.circular ? turn(m.value, g.value) : m.value - g.value;
    // Times can only be told apart by whole frames, however good the player is.
    const tol = (check.timing ? Math.max(check.tol, 1000 / mine.fps + 1000 / goal.fps) : check.tol) * Math.max(rough ? ROUGH : 1, goal.basic ? BASIC : 1);
    const off = Math.abs(delta) / tol;
    const side = delta > 0 ? 'high' : 'low';
    Object.assign(item, { delta, off, side });
    const isFault = off > 1 && check[side];
    // Full marks inside the tolerance. A fault costs at least half, and one
    // three times past the tolerance costs everything.
    const mark = isFault ? Math.max(0, 0.5 * (1 - (off - 1) / 2)) : 1;
    sum += mark * check.weight;
    weights += check.weight;
    if (isFault) faults.push({ ...item, rank: Math.min(off, 4) * check.weight * (0.5 + confidence / 2) });
    else matches.push(item);
  }
  faults.sort((a, b) => b.rank - a.rank);
  return { score: weights ? Math.round((sum / weights) * 100) : null, faults, matches, skipped, viewGap, viewOff };
}

/** The wording for a fault, the coach's own where there is any. */
export function tell(fault) {
  const check = fault.check ?? checkById[fault.id];
  return { ...check, ...check[fault.side] };
}

/**
 * What to say out loud after a rep. One thing at a time: the coach stays on
 * what it last asked for until that is fixed, then moves to the next.
 * focus: { id, side, off } from the rep before, or null.
 * only: the id of the one check the player chose to work on, or null.
 */
export function callOut(result, focus, only = null) {
  const asFocus = (f) => (f ? { id: f.id, side: f.side, off: f.off } : null);
  const better = (again) => ({ say: `Better, but not all the way. ${tell(again).cue}`, tone: 'better', focus: asFocus(again), fault: again });
  const fix = (f) => ({ say: tell(f).cue, tone: 'fix', focus: asFocus(f), fault: f });
  const again = focus && result.faults.find((f) => f.id === focus.id && f.side === focus.side);
  if (only) {
    const fault = result.faults.find((f) => f.id === only);
    if (fault) return again && again.off < focus.off * 0.7 ? better(again) : fix(fault);
    const match = result.matches.find((m) => m.id === only);
    return match
      ? { say: `${match.check.good}.`, tone: 'match', focus: null, fault: null }
      : { say: 'I could not see that one well enough. Go again.', tone: 'unseen', focus, fault: null };
  }
  const next = result.faults[0] ?? null;
  if (focus) {
    const done = result.matches.find((m) => m.id === focus.id) ?? result.faults.find((f) => f.id === focus.id);
    if (again && again.off < focus.off * 0.7) return better(again);
    // Something much worse than the old problem should not have to wait.
    if (again && !(next.rank > again.rank * 1.6)) return fix(again);
    if (!again && done) {
      const praise = `${done.check.good}.`;
      return next
        ? { say: `${praise} Now, ${lower(tell(next).cue)}`, tone: 'fixed', focus: asFocus(next), fault: next }
        : { say: `${praise} That matches your goal.`, tone: 'match', focus: null, fault: null };
    }
  }
  return next ? fix(next) : { say: 'That one matched your goal.', tone: 'match', focus: null, fault: null };
}

export const lower = (s) => s[0].toLowerCase() + s.slice(1);

/** Which faults keep coming back over several reps, most common first. */
export function habits(results) {
  const count = new Map();
  for (const r of results) {
    for (const f of r.faults) {
      const key = `${f.id}:${f.side}`;
      const h = count.get(key) ?? { id: f.id, side: f.side, check: f.check, times: 0, off: 0 };
      h.times++; h.off += f.off;
      count.set(key, h);
    }
  }
  return [...count.values()]
    .filter((h) => h.times >= 2 || results.length === 1)
    .map((h) => ({ ...h, of: results.length, off: h.off / h.times }))
    .sort((a, b) => b.times * b.off * b.check.weight - a.times * a.off * a.check.weight);
}
