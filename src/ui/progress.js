import { day, dial, face, fold, h, icon, pick, plural, select, sports, topBar } from './dom.js';
import { clips, goalFor, goalOf, judge, list, player, players, prefs, setPrefs, update } from '../store.js';
import { MOVES, goalName, moveOf } from '../analysis/moves.js';
import { periods, practiceDays, trends } from '../analysis/practice.js';
import { lower, tell } from '../analysis/compare.js';
import { empty } from './art.js';
import { shareProgress } from './card.js';
import { line } from './chart.js';
import { earned, medalStrip } from './medals.js';

/** How a player's reps have changed, for one goal at a time. */
export async function progress() {
  const { sport } = prefs(), who = await player();
  const [goals, active, reps, rows] = await Promise.all([clips('goal', sport, who), goalFor(sport, who), clips('rep', sport, who), list()]);
  let goal = active;
  const el = h('section.page.progress', {}), body = h('div.notes');
  const strip = await medalStrip(who);
  let redraw = () => {};

  function draw() {
    if (!goal) { body.replaceChildren(empty('Add a goal first', 'Then you can see how close you get to it.', '#goal', 'Add my goal video'), strip); return; }
    const w = MOVES[moveOf(goal)];
    const mine = reps.filter((r) => goalOf(r, goals, active)?.id === goal.id).map((r) => ({ ...r, result: judge(r, goal) }));
    if (!mine.length) { body.replaceChildren(empty('Nothing here yet', `Your progress starts with your first ${w.reps}.`, '#live', 'Start live coaching'), strip); return; }
    const { by, list: parts } = periods(mine), name = (p) => (by === 'week' ? `Week of ${day(p.start)}` : day(p.start));
    const problems = trends(parts), charts = [], shown = parts.filter((p) => p.score != null), wide = [];

    const match = h('section', {}, h('h2', {}, 'Match with your goal'));
    if (shown.length) {
      const now = shown.at(-1), before = shown.at(-2), recent = Date.now() - now.start < (by === 'week' ? 7 : 1) * 864e5;
      match.append(h('div.verdict', {}, dial(now.score), h('div', {}, h('h3', {}, recent ? (by === 'week' ? 'This week' : 'Today') : name(now)),
        before && h('p', {}, now.score === before.score ? `The same as the ${by} before` : `${now.score > before.score ? 'Up' : 'Down'} from ${before.score}% the ${by} before`))));
      if (shown.length > 1) {
        const at = h('div.chart');
        match.append(at);
        charts.push(() => line(at, shown.map((p) => ({ label: day(p.start), full: name(p), value: p.score, note: plural(p.count, w.rep, w.reps) })), 'Average match with your goal'));
      } else match.append(h('p.small', {}, 'Practice on another day to start your chart.'));
    }
    wide.push(match);

    const still = problems.filter((t) => t.shares.at(-1) > 0).sort((a, b) => b.shares.at(-1) - a.shares.at(-1)).slice(0, 3), gone = problems.filter((t) => !t.shares.at(-1));
    if (problems.length) {
      const pct = (v) => `${Math.round(v * 100)}%`;
      wide.push(h('section', {}, h('h2', {}, still.length ? 'What to work on' : 'Nothing to work on right now'), still.length > 0 && h('p.small', {}, `How often it shows in your ${w.reps}`), still.length > 0 && h('ul.trends', {}, still.map((t) => {
        const first = t.shares[0], last = t.shares.at(-1);
        return h('li', {}, h('div.habit-head', {}, h('h3', {}, tell(t).title), h('b', {}, pct(last))), h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: pct(last) } })),
          parts.length > 1 && first !== last && h('p.small', {}, `Was ${pct(first)} at first`));
      })), gone.length > 0 && h('p.fixed', {}, h('strong', {}, 'Fixed: '), gone.map((t) => lower(tell(t).title)).join(', '))));
    }
    if (times.length) wide.push(week(times, who));

    const practices = rows.filter((r) => r.kind === 'session' && r.player === who.id && r.sport === sport)
      .map((s) => ({ s, of: mine.filter((r) => r.session === s.id) })).filter((x) => x.of.length);
    if (practices.length) {
      const item = ({ s, of }) => {
        const marks = of.map((r) => r.result.score).filter((v) => v != null);
        return h('li', {}, h('a', { href: `#session-${s.id}` }, h('div', {}, h('strong', {}, day(s.created)), h('span', {}, plural(of.length, w.rep, w.reps))),
          marks.length > 0 && dial(Math.round(marks.reduce((x, y) => x + y, 0) / marks.length), 'mini')));
      };
      const ul = h('ul.menu', {}, practices.slice(0, 3).map(item)), all = practices.slice(0, 30);
      const rest = all.length > 3 && h('button.plain', { type: 'button', onclick: () => { ul.append(...all.slice(3).map(item)); rest.remove(); } }, `See all ${all.length}`);
      wide.push(h('section', {}, h('h2', {}, 'Your practices'), ul, rest));
    }
    const head = [by === 'week' ? 'Week' : 'Day', `${w.reps[0].toUpperCase()}${w.reps.slice(1)}`, 'Match', ...problems.map((t) => tell(t).title)];
    wide.push(strip, fold('All the numbers', null, h('div.table-box', { tabIndex: 0, role: 'region', 'aria-label': 'All the numbers' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, parts.map((p, i) => h('tr', {}, h('th', { scope: 'row' }, day(p.start)), h('td', {}, String(p.count)), h('td', {}, p.score == null ? '' : `${p.score}%`), problems.map((t) => h('td', {}, `${Math.round(t.shares[i] * 100)}%`))))))),
    times.length > 0 && calendar(times)),
    h('button.plain.wide', { type: 'button', onclick: async () => {
      const won = (await earned(who)).all.filter((m) => m.at).sort((a, b) => b.at - a.at || b.n - a.n);
      const made = mine.map((r) => r.created);
      shareProgress({ who, goal, parts, problems, won, dates: [Math.min(...made), Math.max(...made)] });
    } }, icon('share'), 'Send my progress'));
    body.replaceChildren(...wide);
    redraw = () => charts.forEach((c) => c());
    if (el.isConnected) redraw();
  }

  const times = rows.filter((r) => r.kind === 'rep' && r.player === who.id && r.source === 'live').map((r) => r.created);
  // With several players on one phone, it says whose progress this is.
  const several = (await players()).length > 1;
  el.append(...[topBar('Progress', null, sports(sport, (s) => { setPrefs({ sport: s }); dispatchEvent(new HashChangeEvent('hashchange')); })),
    several && h('a.whose', { href: '#team' }, face(who.name), h('strong', {}, who.name), h('span', {}, 'See everyone')),
    goals.length > 1 && select('goal-shown', 'Goal', goals.map((g) => [g.id, goalName(g)]), goal.id, (id) => { goal = goals.find((g) => g.id === id); draw(); }), body].filter(Boolean));
  draw();
  let width = 0;
  const watch = new ResizeObserver(() => { if (Math.abs(body.clientWidth - width) > 2) { width = body.clientWidth; redraw(); } });
  return { el, shown: () => { redraw(); width = body.clientWidth; watch.observe(body); }, leave: () => watch.disconnect() };
}

/** The days of this week with practice, how many weeks in a row, and how many days a week the player wants. */
function week(times, who) {
  const { weeks, thisWeek, inRow } = practiceDays(times), today = new Date().toDateString(), want = who.weekly;
  const set = async () => {
    const n = await pick('How many days a week?', [...[2, 3, 4, 5, 6].map((d) => [String(d), `${d} days`]), ...(want ? [['0', 'No goal']] : [])]);
    if (n) { await update(who.id, { weekly: +n || undefined }); dispatchEvent(new HashChangeEvent('hashchange')); }
  };
  return h('section', {}, h('div.band-head', {}, h('h2', {}, 'Practice days'), h('button.link', { type: 'button', 'aria-label': want ? 'Change how many days a week' : null, onclick: set }, want ? 'Change' : 'Set a goal')),
    h('p', {}, h('strong', {}, want ? `${thisWeek} of ${want} days` : plural(thisWeek, 'day')), ` this week${inRow > 1 ? `, ${inRow} weeks in a row` : ''}`),
    h('div.week', { 'aria-hidden': 'true' }, weeks.at(-1).map((d, i) => h('i', { class: [d.count ? 'on' : '', new Date(d.start).toDateString() === today ? 'now' : ''].join(' ').trim() }, 'MTWTFSS'[i]))));
}

function calendar(times) {
  const { weeks } = practiceDays(times), names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return h('div.days', {}, h('h3', {}, 'Swings and pitches each day'),
    h('div.table-box', {}, h('table.calendar', {}, h('thead', {}, h('tr', {}, h('th', {}, h('span.away', {}, 'Week of')), names.map((n) => h('th', { scope: 'col' }, h('span', { 'aria-hidden': 'true' }, n[0]), h('span.away', {}, n))))),
      h('tbody', {}, weeks.map((w) => h('tr', {}, h('th', { scope: 'row' }, day(w[0].start)), w.map((d) => h('td', { class: d.count ? 'on' : d.off ? 'off' : '', title: `${day(d.start)}: ${d.count}` }, h('span', {}, d.count ? String(d.count) : h('span.away', {}, d.off ? '' : 'none'))))))))));
}
