import { day, dial, h, plural, select, topBar } from './dom.js';
import { clips, goalFor, goalOf, judge, list, player, prefs } from '../store.js';
import { MOVES, goalName, moveOf } from '../analysis/moves.js';
import { periods, practiceDays, trends } from '../analysis/practice.js';
import { tell } from '../analysis/compare.js';
import { columns, line } from './chart.js';
import { medalStrip } from './medals.js';

/** How a player's reps have changed, for one goal at a time. */
export async function progress() {
  const { sport } = prefs(), who = await player();
  const [goals, active, reps, rows] = await Promise.all([clips('goal', sport, who), goalFor(sport, who), clips('rep', sport, who), list()]);
  let goal = active;
  const el = h('section.page.progress', {}), body = h('div.notes');
  let redraw = () => {};

  function draw() {
    if (!goal) { body.replaceChildren(h('p', {}, 'Progress is measured against a goal. Add one first.'), h('a.button.main', { href: '#goal' }, 'Add my goal video')); return; }
    const w = MOVES[moveOf(goal)];
    const mine = reps.filter((r) => goalOf(r, goals, active)?.id === goal.id).map((r) => ({ ...r, result: judge(r, goal) }));
    if (!mine.length) { body.replaceChildren(h('p', {}, `No ${w.reps} for this goal yet.`), h('a.button.main', { href: '#live' }, 'Start live coaching')); return; }
    const { by, list: parts } = periods(mine), name = (p) => (by === 'week' ? `Week of ${day(p.start)}` : day(p.start));
    const problems = trends(parts), charts = [], shown = parts.filter((p) => p.score != null);
    const wide = [];

    const match = h('section', {}, h('h2', {}, 'Match with your goal'));
    if (shown.length) {
      const now = shown.at(-1), before = shown.at(-2);
      const than = !before ? '' : now.score === before.score ? `, the same as the ${by} before` : `, ${now.score > before.score ? 'up' : 'down'} from ${before.score}% the ${by} before`;
      match.append(h('div.verdict', {}, dial(now.score), h('p', {}, `On average ${by === 'week' ? 'in the week of' : 'on'} ${day(now.start)}${than}.`)));
      if (shown.length > 1) {
        const at = h('div.chart');
        match.append(at);
        charts.push(() => line(at, shown.map((p) => ({ label: day(p.start), full: name(p), value: p.score, note: plural(p.count, w.rep, w.reps) })), 'Average match with your goal'));
      } else match.append(h('p.small', {}, 'Practice on another day and a chart of your progress starts here.'));
    }
    wide.push(match);

    const kinds = problems.map((t) => {
      const words = tell(t), at = h('div.chart.small-chart'), first = t.shares[0], last = t.shares.at(-1), pct = (v) => `${Math.round(v * 100)}%`;
      const box = h('li', {}, h('h3', {}, words.title), h('p.small', {}, parts.length > 1
        ? `${pct(first)} of your ${w.reps} at first, ${pct(last)} ${last < first ? 'now' : last > first ? 'lately' : 'still'}`
        : `${pct(last)} of your ${w.reps}`), at);
      if (parts.length > 1) charts.push(() => columns(at, parts.map((p, i) => ({ label: day(p.start), full: name(p), value: t.shares[i] * 100, note: `${Math.round(t.shares[i] * p.count)} of ${p.count}` })), words.title));
      return box;
    });
    if (kinds.length) {
      wide.push(h('section', {}, h('h2', {}, 'What keeps coming up'), h('p', {}, `How often each problem showed, ${by} by ${by}. Lower is better.`), h('ul.trends', {}, kinds)));
    }
    const head = ['', `${w.reps[0].toUpperCase()}${w.reps.slice(1)}`, 'Match', ...problems.map((t) => tell(t).title)];
    wide.push(h('details.more', {}, h('summary', {}, 'Show the numbers'), h('div.table-box', {}, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, parts.map((p, i) => h('tr', {}, h('th', { scope: 'row' }, name(p)), h('td', {}, String(p.count)), h('td', {}, p.score == null ? '' : `${p.score}%`), problems.map((t) => h('td', {}, `${Math.round(t.shares[i] * 100)}%`)))))))));

    const practices = rows.filter((r) => r.kind === 'session' && r.player === who.id && r.sport === sport)
      .map((s) => ({ s, of: mine.filter((r) => r.session === s.id) })).filter((x) => x.of.length);
    if (practices.length) {
      wide.push(h('section', {}, h('h2', {}, 'Practices'), h('ul.menu', {}, practices.slice(0, 20).map(({ s, of }) => {
        const marks = of.map((r) => r.result.score).filter((v) => v != null);
        return h('li', {}, h('a', { href: `#session-${s.id}` }, h('div', {}, h('strong', {}, day(s.created)), h('span', {}, plural(of.length, w.rep, w.reps))),
          marks.length > 0 && dial(Math.round(marks.reduce((a, b) => a + b, 0) / marks.length), 'mini')));
      }))));
    }
    body.replaceChildren(...wide);
    redraw = () => charts.forEach((c) => c());
    if (el.isConnected) redraw();
  }

  el.append(topBar('Progress', null), h('p', {}, `${who.name === 'Me' ? 'You' : who.name}, ${sport === 'hitting' ? 'hitting' : 'pitching'}`),
    ...(goals.length > 1 ? [select('goal-shown', 'Goal', goals.map((g) => [g.id, goalName(g)]), goal.id, (id) => { goal = goals.find((g) => g.id === id); draw(); })] : []), await medalStrip(who), body);
  const times = rows.filter((r) => r.kind === 'rep' && r.player === who.id && r.source === 'live').map((r) => r.created);
  if (times.length) el.append(calendar(times));
  draw();
  let width = 0;
  const watch = new ResizeObserver(() => { if (Math.abs(body.clientWidth - width) > 2) { width = body.clientWidth; redraw(); } });
  return { el, shown: () => { redraw(); width = body.clientWidth; watch.observe(body); }, leave: () => watch.disconnect() };
}

/** In a few words, how regular practice has been. */
export function regular(times) {
  const { thisWeek, inRow } = practiceDays(times);
  return `${thisWeek ? `${plural(thisWeek, 'practice day')} this week` : 'No practice yet this week'}${inRow > 1 ? `, ${inRow} weeks in a row` : ''}.`;
}

function calendar(times) {
  const { weeks } = practiceDays(times), names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return h('section.panel.days', {}, h('h2', {}, 'Practice days'), h('p', {}, regular(times)),
    h('div.table-box', {}, h('table.calendar', {}, h('thead', {}, h('tr', {}, h('th', {}, h('span.away', {}, 'Week of')), names.map((n) => h('th', { scope: 'col' }, n)))),
      h('tbody', {}, weeks.map((w) => h('tr', {}, h('th', { scope: 'row' }, day(w[0].start)), w.map((d) => h('td', { class: d.count ? 'on' : d.off ? 'off' : '', title: `${day(d.start)}: ${d.count}` }, d.count ? String(d.count) : h('span.away', {}, d.off ? '' : 'none')))))))),
    h('p.small', {}, 'The numbers are swings and pitches with the camera on. Rest days count for something too.'));
}
