// Looks at many reps at once: one practice session, or progress over weeks.
import { habits, lower, tell } from './compare.js';

// A rep has no score when the coach turned off everything it could be judged on.
export const average = (a) => { const v = a.filter((x) => x != null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
const key = (f) => `${f.id}:${f.side}`;
const share = (results, k) => (results.length ? results.filter((r) => r.faults.some((f) => key(f) === k)).length / results.length : 0);

/**
 * A session's results, in the order they were made. better holds what went
 * wrong in the first half and hardly any more in the second; next is what to
 * work on, judged by how the session ended.
 */
export function summarize(results) {
  const n = results.length, half = Math.floor(n / 2);
  const start = results.slice(0, half), end = results.slice(n - half);
  const all = habits(results);
  const count = (list, k) => Math.round(share(list, k) * list.length);
  const change = n < 4 ? [] : all.map((h) => ({ ...h, before: count(start, key(h)), after: count(end, key(h)), half }));
  const scores = results.map((r) => r.score);
  const better = change.filter((c) => c.before / half >= 0.5 && c.before - c.after >= Math.max(2, half * 0.4)).sort((a, b) => (b.before - b.after) - (a.before - a.after));
  // Something that was just put right is not what to work on next.
  const open = (list) => list.find((f) => !better.some((b) => key(b) === key(f)));
  return {
    count: n,
    score: average(scores),
    best: scores.reduce((b, s, i) => (s != null && (b < 0 || s > scores[b]) ? i : b), -1),
    better,
    next: open(habits(n < 4 ? results : end)) ?? open(all) ?? open(end.flatMap((r) => r.faults.slice(0, 1)).reverse()) ?? null,
  };
}

/** What several players keep doing, most of them first. each: the habits of every player. */
export function shared(each) {
  const count = new Map();
  for (const habit of each.flatMap((all) => all.slice(0, 3))) {
    const s = count.get(key(habit)) ?? { ...habit, players: 0 };
    s.players++;
    count.set(key(habit), s);
  }
  return [...count.values()].filter((s) => s.players > 1).sort((a, b) => b.players - a.players || b.check.weight - a.check.weight);
}

/** How a practice on one check went: right in good of the seen ones. */
export function aimed(results, id) {
  const good = results.filter((r) => r.matches.some((m) => m.id === id)).length;
  return { good, seen: good + results.filter((r) => r.faults.some((f) => f.id === id)).length };
}

/** The same in a few spoken sentences. names: { one, many } for the rep. */
export function spoken(s, names) {
  if (!s.count) return '';
  const parts = [`That's ${s.count} ${s.count === 1 ? names.one : names.many}.`];
  if (s.better[0]) parts.push(`You got better at this: ${lower(s.better[0].check.label)}.`);
  if (s.next) parts.push(`Next time, work on ${lower(s.next.check.label)}. ${tell(s.next).cue}`);
  else parts.push('Nothing kept going wrong. Nice work.');
  return parts.join(' ');
}

const day = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };

/**
 * Splits reps, each { created, result }, into days, or into weeks starting on
 * Monday once they span more than two weeks. Oldest first.
 */
export function periods(reps) {
  const sorted = [...reps].sort((a, b) => a.created - b.created);
  if (!sorted.length) return { by: 'day', list: [] };
  const weekly = day(sorted.at(-1).created) - day(sorted[0].created) > 14 * 864e5;
  const groups = new Map();
  for (const r of sorted) {
    const d = day(r.created);
    if (weekly) d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (!groups.has(+d)) groups.set(+d, []);
    groups.get(+d).push(r.result);
  }
  return { by: weekly ? 'week' : 'day', list: [...groups].map(([start, results]) => ({ start, count: results.length, score: average(results.map((r) => r.score)), results })) };
}

/** How often each of the commonest problems came up in each period, as shares. */
export function trends(list, most = 4) {
  const results = list.flatMap((p) => p.results);
  const total = new Map();
  for (const r of results) for (const f of r.faults) total.set(key(f), { fault: f, times: (total.get(key(f))?.times ?? 0) + 1 });
  return [...total].filter(([, v]) => v.times >= 2).sort((a, b) => b[1].times - a[1].times).slice(0, most)
    .map(([k, { fault }]) => ({ id: fault.id, side: fault.side, check: fault.check, shares: list.map((p) => share(p.results, k)) }));
}

/**
 * Which days had practice, from when each rep was made. weeks holds the last
 * few weeks, oldest first, each seven days from Monday: { start, count, off }
 * where off marks days still to come. inRow counts weeks with practice up to
 * now; a week that has only just begun does not break it.
 */
export function practiceDays(times, weeks = 6, now = Date.now()) {
  const count = new Map();
  for (const t of times) { const d = +day(t); count.set(d, (count.get(d) ?? 0) + 1); }
  const today = day(now), monday = (d, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) - back * 7);
  const week = (back) => { const m = monday(today, back); return Array.from({ length: 7 }, (_, i) => { const d = +new Date(m.getFullYear(), m.getMonth(), m.getDate() + i); return { start: d, count: count.get(d) ?? 0, off: d > +today }; }); };
  const active = (w) => w.some((d) => d.count);
  let inRow = 0;
  for (let back = active(week(0)) ? 0 : 1; active(week(back)); back++) inRow++;
  return { weeks: Array.from({ length: weeks }, (_, i) => week(weeks - 1 - i)), thisWeek: week(0).filter((d) => d.count).length, inRow, total: times.length };
}

/** What there is to earn, in four rows. Each number is what it takes. */
export const MEDALS = [
  { id: 'reps', title: 'Swings and pitches', one: 'swing or pitch', many: 'swings and pitches', more: 'swings or pitches', steps: [[10, 'bronze'], [50, 'bronze'], [100, 'silver'], [250, 'silver'], [500, 'gold'], [1000, 'gold']] },
  { id: 'days', title: 'Practice days', one: 'practice day', many: 'practice days', steps: [[3, 'bronze'], [10, 'bronze'], [25, 'silver'], [50, 'silver'], [75, 'gold'], [100, 'gold']] },
  { id: 'weeks', title: 'Weeks in a row', one: 'week in a row', many: 'weeks in a row', steps: [[2, 'bronze'], [3, 'bronze'], [4, 'silver'], [6, 'silver'], [8, 'gold'], [12, 'gold']] },
  { id: 'match', title: 'Best match with a goal', one: 'percent', many: 'percent', steps: [[70, 'bronze'], [80, 'silver'], [90, 'gold']] },
];

/**
 * Which medals a player has. reps: { created, live, score }, in any order;
 * kept: what was earned before, { id: when }, so that deleting an old video
 * never takes a medal away. Each comes back as { id, row, n, metal, at }, with
 * at null while it is still open, and rows says how far along each row is.
 */
export function medals(reps, kept = {}) {
  const sorted = [...reps].sort((a, b) => a.created - b.created), at = {}, have = { reps: 0, days: 0, weeks: 0, match: 0 };
  const reach = (row, n, when) => { for (let k = have[row] + 1; k <= n; k++) at[`${row}${k}`] ??= when; have[row] = Math.max(have[row], n); };
  let last = null, monday = null, inRow = 0;
  for (const r of sorted) {
    reach('reps', have.reps + 1, r.created);
    if (r.score != null) reach('match', r.score, r.created);
    if (!r.live) continue;
    const d = day(r.created), start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    if (+d !== last) { last = +d; reach('days', have.days + 1, r.created); }
    if (+start === monday) continue;
    // Rounded, because a week in which the clocks change is an hour off.
    inRow = monday != null && Math.round((+start - monday) / 6048e5) === 1 ? inRow + 1 : 1;
    monday = +start;
    reach('weeks', inRow, r.created);
  }
  const all = MEDALS.flatMap(({ id: row, steps }) => steps.map(([n, metal]) => ({ id: `${row}${n}`, row, n, metal, at: kept[`${row}${n}`] ?? at[`${row}${n}`] ?? null })));
  return { all, have };
}

/**
 * What changed between two reps, both judged against the same goal: put right,
 * still off, and new. Only things seen in both are compared.
 */
export function changes(was, is) {
  const find = (list, id) => list.find((x) => x.id === id);
  const pair = (then, now) => ({ id: now.id, check: now.check, side: now.side, then: then.mine, mine: now.mine, goal: now.goal });
  return {
    fixed: was.faults.filter((f) => find(is.matches, f.id)).map((f) => ({ ...pair(f, find(is.matches, f.id)), side: f.side })),
    still: is.faults.filter((f) => find(was.faults, f.id)).map((f) => pair(find(was.faults, f.id), f)),
    fresh: is.faults.filter((f) => find(was.matches, f.id)).map((f) => pair(find(was.matches, f.id), f)),
  };
}
