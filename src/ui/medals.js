// Medals: something to show for turning up, and for getting closer.
import { day, h, topBar } from './dom.js';
import { goalFor, goalOf, judge, list, player, update } from '../store.js';
import { MEDALS, medals as work } from '../analysis/practice.js';

const rowOf = (m) => MEDALS.find((r) => r.id === m.row);
/** What a medal is for, such as "50 swings and pitches". */
export const medalName = (m) => (m.row === 'match' ? `${m.n}% match` : `${m.n} ${rowOf(m).many}`);
/** The medal itself, dimmed while it is still to be earned. */
export const medal = (m, kind = '') => h('div.medal', { class: ['medal', kind, m.at ? '' : 'open'].filter(Boolean).join(' '), role: 'img', 'aria-label': `${medalName(m)}, ${m.at ? `earned ${day(m.at)}` : 'not yet'}` },
  h('img', { src: `art/medal-${m.metal}.webp`, alt: '', width: 420, height: 420 }), h('b', { 'aria-hidden': 'true', class: m.n > 999 ? 'long' : '' }, String(m.n), m.row === 'match' && h('small', {}, '%')));

/** A player's medals; new ones are written down, so that they stay whatever is deleted later. */
export async function earned(who) {
  const reps = (await list()).filter((r) => r.kind === 'rep' && r.player === who.id), goals = (await list()).filter((r) => r.kind === 'goal' && r.player === who.id);
  const now = { hitting: await goalFor('hitting', who), pitching: await goalFor('pitching', who) };
  const score = (r) => {
    const goal = goalOf(r, goals.filter((g) => g.sport === r.sport), now[r.sport]);
    // A goal made from this very rep would be a perfect match with itself.
    if (!goal || ['scale', 'topSpeed', 'view'].every((k) => goal.analysis[k] === r.analysis[k])) return null;
    const { score: s, faults, matches } = judge(r, goal);
    return faults.length + matches.length > 3 ? s : null;
  };
  const out = work(reps.map((r) => ({ created: r.created, live: r.source === 'live', score: score(r) })), who.medals);
  const fresh = out.all.filter((m) => m.at && !who.medals?.[m.id]);
  if (fresh.length) await update(who.id, { medals: { ...who.medals, ...Object.fromEntries(fresh.map((m) => [m.id, m.at])) } });
  return out;
}

/** What is still to go to the next one of a row, in words, or '' where all are won. */
function toGo({ id, one, many, more = many }, next, have) {
  if (!next) return 'You have them all.';
  if (id === 'match') return have ? `Your best so far is ${have}%` : 'Practice with a goal to start this row';
  // A row of weeks starts again after a missed one, so it says what it takes.
  if (id === 'weeks') return `${have > 1 ? `Your best so far is ${have} in a row. ` : ''}The next one takes ${next.n}`;
  const left = next.n - have;
  return `${left} more ${left === 1 ? one : more} to the next one`;
}

export async function medals() {
  const who = await player(), { all, have } = await earned(who), won = all.filter((m) => m.at).sort((a, b) => b.at - a.at || b.n - a.n), last = won[0];
  const rows = MEDALS.map((r) => {
    const mine = all.filter((m) => m.row === r.id), next = mine.find((m) => !m.at);
    return h('section.panel.medal-row', {}, h('h2', {}, r.title), h('ul.medals', {}, mine.map((m) => h('li', {}, medal(m), h('span', {}, m.at ? day(m.at) : '')))),
      next && h('div.bar.big', { 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.min(100, (have[r.id] / next.n) * 100)}%` } })),
      h('p.small', {}, toGo(r, next, have[r.id])));
  });
  return { el: h('section.page.medal-page', {}, topBar('Medals', '#progress'),
    h('div.plan-top.medal-top', {}, last ? medal(last) : medal(all[0]), h('div', {}, last ? [h('strong', {}, medalName(last)), h('p', {}, `Earned ${day(last.at).replace(' ', '\u00a0')}. ${won.length} of ${all.length} medals so far.`)]
      : [h('strong', {}, 'Your first medal'), h('p', {}, `Show your coach ${all[0].n} swings or pitches and it’s yours.`)])),
    h('div.notes', {}, rows)) };
}

/** A strip for the progress screen: the newest ones, and the way to the rest. */
export async function medalStrip(who) {
  const { all } = await earned(who), won = all.filter((m) => m.at).sort((a, b) => b.at - a.at || b.n - a.n);
  const show = won.length > 3 ? won.slice(0, 4) : [...won, ...MEDALS.map((r) => all.find((m) => m.row === r.id && !m.at)).filter(Boolean)].slice(0, 4);
  return h('a.card.card-link.medal-strip', { href: '#medals' }, h('div.band-head', {}, h('h2', {}, 'Medals'), h('span', {}, `${won.length} of ${all.length}`)), h('div.medals', {}, show.map((m) => medal(m))));
}
