// Looks at many reps at once: one practice session, or progress over weeks.
import { habits, lower, tell } from './compare.js';

// A rep has no score when the coach turned off everything it could be judged on.
const average = (a) => { const v = a.filter((x) => x != null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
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
