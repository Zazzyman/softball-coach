import { day, dial, face, h, plural, sports, topBar } from './dom.js';
import { clips, goalFor, goalOf, judge, list, players, prefs, setPrefs } from '../store.js';
import { MOVES, moveOf } from '../analysis/moves.js';
import { habits, lower, tell } from '../analysis/compare.js';
import { average, practiceDays, shared } from '../analysis/practice.js';

/** Everyone on this phone at a glance, for whoever coaches them. */
export async function team() {
  const { sport } = prefs(), [all, rows] = await Promise.all([players(), list()]);
  const each = await Promise.all(all.map(async (who) => {
    const [goals, goal, reps] = await Promise.all([clips('goal', sport, who), goalFor(sport, who), clips('rep', sport, who)]);
    const lately = goal ? reps.filter((r) => goalOf(r, goals, goal)?.id === goal.id).slice(0, 12).map((r) => judge(r, goal)) : [];
    const days = practiceDays(rows.filter((r) => r.kind === 'rep' && r.player === who.id && r.source === 'live').map((r) => r.created)).thisWeek;
    return { who, goal, last: reps[0]?.created, score: average(lately.map((r) => r.score)), seen: lately.length, work: habits(lately), days };
  }));

  const item = ({ who, goal, last, score, seen, work, days }) => h('li', {}, h('button', { type: 'button', onclick: () => { setPrefs({ player: who.id }); location.hash = '#progress'; } },
    face(who.name), h('div', {}, h('span', {}, who.name),
      h('small', {}, !last ? `No ${MOVES[sport].reps} yet` : work.length ? `Work on: ${lower(tell(work[0]).label)}` : seen ? 'Nothing keeps going wrong' : goal ? 'New goal, nothing to compare yet' : 'No goal yet'),
      last && h('small', {}, days ? `${who.weekly ? `${days} of ${who.weekly} days` : plural(days, 'day')} this week` : `Last on ${day(last)}`)),
    score != null && dial(score, 'mini')));

  // One drill that helps several of them at once.
  const [most] = shared(each.map((e) => e.work)), t = most && tell(most);
  return { el: h('section.page', {}, topBar('Everyone', '#players', sports(sport, (s) => { setPrefs({ sport: s }); dispatchEvent(new HashChangeEvent('hashchange')); })),
    h('ul.people.team', {}, each.map(item)),
    most && h('section.panel', {}, h('h2', {}, 'Work on this together'),
      h('p', {}, h('strong', {}, t.title), `: ${most.players} of ${each.length} players`), h('p.drill', {}, h('strong', {}, 'Try this: '), t.fix),
      h('a.button.plain', { href: `#drill-${most.id}` }, 'See the drill'))) };
}
