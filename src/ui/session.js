import { day, dial, fold, h, icon, plural, topBar, when } from './dom.js';
import { clips, goalFor, goalOf, judge, list, player, players, update } from '../store.js';
import { MOVES, moveOf } from '../analysis/moves.js';
import { checkById } from '../analysis/checks.js';
import { aimed, practiceDays, summarize } from '../analysis/practice.js';
import { tell } from '../analysis/compare.js';
import { empty } from './art.js';
import { repList } from './home.js';
import { celebrate } from './film.js';
import { canFilm, shareReel } from './reel.js';
import { earned, medal, medalName } from './medals.js';

/** The three best reps that still have their video, best first. */
const finest = (reps, results) => reps.map((rep, i) => ({ rep, n: i + 1, score: results[i].score })).filter((x) => !x.rep.light && x.score != null).sort((a, b) => b.score - a.score || a.n - b.n).slice(0, 3);

/** How one practice went. */
export async function session(id) {
  const rows = await list(), s = rows.find((r) => r.id === id && r.kind === 'session');
  const gone = () => ({ el: h('section.page', {}, topBar('Practice'), empty('Nothing left here', 'The videos of this practice were deleted.', '#home', 'Back to start')) });
  if (!s) return gone();
  const who = (await players()).find((p) => p.id === s.player) ?? await player();
  const [goals, now] = await Promise.all([clips('goal', s.sport, who), goalFor(s.sport, who)]);
  const reps = rows.filter((r) => r.kind === 'rep' && r.session === id).sort((a, b) => a.created - b.created);
  if (!reps.length) return gone();
  let cheer = null;
  const w = MOVES[s.move], goal = goalOf({ ...reps[0], goal: s.goal }, goals, now);
  const parts = [topBar(`Practice, ${Date.now() - s.created < 432e5 ? when(s.created) : day(s.created)}`)];
  if (goal) {
    const results = reps.map((r) => judge(r, goal)), sum = summarize(results);
    const final = h('div.final', {}, sum.score != null ? dial(sum.score) : h('b.count', {}, String(sum.count)),
      h('p', {}, h('strong', {}, plural(sum.count, w.rep, w.reps)), sum.score != null ? ', average match with your goal' : ''));
    parts.push(final);
    const notes = [];
    // Something to be proud of, where there is something.
    const before = rows.filter((r) => r.kind === 'rep' && r.player === who.id && moveOf(r) === s.move && r.created < reps[0].created);
    const high = Math.max(...results.map((r) => r.score ?? 0));
    // Of each row of medals only the highest one won here.
    const won = [...new Map((await earned(who)).all.filter((m) => m.at >= reps[0].created && m.at <= reps.at(-1).created).map((m) => [m.row, m])).values()];
    const earlier = before.filter((r) => goalOf(r, goals, now)?.id === goal.id).map((r) => judge(r, goal).score ?? 0);
    const best = earlier.length >= 5 && high > Math.max(...earlier);
    if (best) final.append(h('p.proud', {}, `${high}% is your best match with this goal so far.`));
    // The practice that made it to the days a week this player wants.
    const days = (until) => practiceDays(rows.filter((r) => r.kind === 'rep' && r.player === who.id && r.source === 'live' && r.created < until).map((r) => r.created));
    const to = days(reps.at(-1).created + 1), from = days(reps[0].created);
    if (who.weekly && to.thisWeek === who.weekly && from.thisWeek < who.weekly) final.append(h('p.proud', {}, `${plural(who.weekly, 'day')} this week. You made your goal!`));
    if (won.length) final.append(h('a.won', { href: '#medals', 'aria-label': `New: ${won.map(medalName).join(', ')}. See all medals` }, won.map((m) => h('div', {}, medal(m), h('span', {}, medalName(m))))));
    // The first look at a practice like that starts with a small film.
    if ((best || won.length) && !s.cheered && Date.now() - s.created < 864e5) cheer = won.length ? { medals: won } : { score: high, title: 'Your best match yet' };
    if (s.only) {
      const { good, seen } = aimed(results, s.only);
      notes.push(h('section', {}, h('h2', {}, `You worked on: ${checkById[s.only].label.toLowerCase()}`), h('p', {}, seen ? `It matched your goal in ${good} of ${seen}.` : 'It could not be seen well enough to judge this time.')));
    }
    if (sum.better.length) {
      notes.push(h('section', {}, h('h2', {}, 'What got better'), h('ul.better', {}, sum.better.slice(0, 3).map((b) => h('li', {}, h('strong', {}, b.check.label),
        `: ${tell(b).title.toLowerCase()} went from ${b.before} of the first ${b.half} ${w.reps} to ${b.after || 'none'} of the last ${b.half}.`)))));
    }
    if (sum.next) {
      const t = tell(sum.next);
      notes.push(h('article', {}, h('span.flag', {}, 'Work on this next'), h('h2', {}, t.title), h('p', {}, t.why), h('p.drill', {}, h('strong', {}, 'Try this: '), t.fix)));
    } else notes.push(h('section', {}, h('h2', {}, 'Nothing kept going wrong'), h('p', {}, `Your last ones matched your goal. Try it at full speed, or ${s.sport === 'pitching' ? 'with a batter standing in' : 'against live pitching'}.`)));
    const top = reps[sum.best];
    if (top && !top.light && sum.count > 1) notes.push(h('section', {}, h('h2', {}, `Your best ${w.rep}`), repList([top], goals, now, 1, () => `${w.act} ${sum.best + 1} of ${sum.count}`),
      canFilm() && h('button.plain.wide', { type: 'button', onclick: () => shareReel({ who, move: s.move, sum, date: day(s.created), top: finest(reps, results) }) }, icon('film'), 'Make a highlight film')));
    parts.push(h('div.notes', {}, notes));
  } else {
    parts.push(h('p', {}, `${plural(reps.length, w.rep, w.reps)} recorded. Open your best one and make it your goal.`));
  }
  const all = repList([...reps].reverse(), goals, goal ?? now, 30);
  parts.push(goal && reps.length > 1 ? fold(`All ${plural(reps.length, w.rep, w.reps)}`, null, all) : all,
    h('div.row', {}, h('a.button.plain', { href: '#home' }, 'Done'), h('a.button.main', { href: '#live' }, 'Go again')));
  return { el: h('section.page.session', { class: goal ? 'page session' : 'page' }, parts), shown: () => { if (cheer) { update(id, { cheered: true }); celebrate(cheer); } } };
}
