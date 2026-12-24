import { dial, face, h, icon, countUp, menu, plural, when } from './dom.js';
import { kitPicture, scene, setupPicture } from './art.js';
import { called, chooseGoal, clips, goalFor, goalOf, judge, load, player, prefs, setPrefs } from '../store.js';
import { habits, lower, tell } from '../analysis/compare.js';
import { basicButton, renewBasic } from './basics.js';
import { hosted, installHelp, installed, isApple, isPhone } from './install.js';
import { practiceDays } from '../analysis/practice.js';
import { MOVES, goalName, moveOf } from '../analysis/moves.js';
import { ClipView, bounds, frameAt, shaped } from './figure.js';
import { KEY_MOMENT } from '../analysis/checks.js';
import { rollIn } from './film.js';
import { setup } from './setup.js';

const READY = { hitting: 'Ready to hit', slapping: 'Ready to slap', bunting: 'Ready to bunt', pitching: 'Ready to pitch' };

/** from: the scene to fade over from, when only that has changed. */
export async function home(_, from = null) {
  const p = prefs(), { sport } = p, who = await player(), base = MOVES[sport];
  const [goals, goal, every] = await Promise.all([clips('goal', sport, who), goalFor(sport, who), clips('rep', null, who)]);
  const reps = every.filter((r) => r.sport === sport), times = every.filter((r) => r.source === 'live').map((r) => r.created);
  const move = goal ? MOVES[moveOf(goal)] : base;
  let el;
  const again = async () => { const next = await home(null, sport); el.replaceWith(next.el); el = next.el; next.shown?.(); };
  // Inside claude.ai this tag adds the page's own share and comment buttons.
  const header = (...more) => h(globalThis.claude ? 'claude-header' : 'header', { class: 'top' }, h('strong', {}, 'Softball coach'), ...more);
  const back = scene(sport, from);

  // On a phone the Home Screen comes first: an iPhone keeps what is saved in
  // Safari apart from the Home Screen app, so starting here would mean twice.
  if (isPhone() && !installed() && !hosted() && !goals.length && !every.length && !p.askedInstall) {
    el = h('div.home.first', {}, h('div.hero.scene-on', {}, back, header(), h('div.hero-in', {}, h('div.hero-text', {},
      h('h1', {}, 'First, put this on your Home Screen'),
      h('p', {}, isApple() ? 'It opens like any other app, even with no signal. Do it before you start, because videos saved in Safari don’t move over.' : 'It then opens like any other app and works at a field with no signal.'),
      installHelp(),
      h('button.link', { type: 'button', onclick: () => { setPrefs({ askedInstall: true }); dispatchEvent(new HashChangeEvent('hashchange')); } }, 'Not now, use it in the browser')))));
    return { el, bare: true };
  }

  // Whoever was welcomed by name, or has already begun, has been through this.
  if (who.auto && !goals.length && !every.length && !p.met) return setup(who, sport, () => dispatchEvent(new HashChangeEvent('hashchange')));

  const tabs = h('div.tabs', { role: 'group', 'aria-label': 'What to work on' }, ['hitting', 'pitching'].map((s) =>
    h('button', { type: 'button', 'aria-pressed': String(s === sport), onclick: () => { if (s === sport) return; setPrefs({ sport: s }); again(); } }, s === 'hitting' ? 'Hitting' : 'Pitching')));

  const hero = h('div.hero.scene-on', { class: goal ? 'hero scene-on' : 'hero scene-on bare-hero' }, back,
    header(h('a.who', { href: '#players', 'aria-label': `Player: ${who.name}. Change player` }, face(who.name), h('span', {}, who.name))),
    h('div.hero-in', {}, tabs, h('div.hero-text', {}, goal
      ? [h('h1', {}, `${[READY[moveOf(goal)], called(who)].filter(Boolean).join(', ')}?`),
        h('p', {}, `Prop your phone up and go. After each ${move.rep}, your coach tells you the one thing to fix.`),
        h('div.stack', {},
          h('a.button.main', { href: '#live' }, icon('camera'), 'Start live coaching'),
          h('a.button.plain', { href: '#check' }, icon('film'), 'Check a video of me'))]
      : [h('h1', {}, `Show your coach the ${base.rep} you want`),
        h('p', {}, `Add a video of a ${base.rep} to copy: a favorite player, a teammate, or your own best one. No video yet? Start with a basic one.`),
        h('div.stack', {},
          h('a.button.main', { href: '#goal' }, icon('film'), 'Add my goal video'),
          basicButton(sport, who, again))])));

  const sheet = h('div.sheet'), picture = h('div.goal-still');
  const forGoal = goal ? reps.filter((r) => goalOf(r, goals, goal)?.id === goal.id) : [], recent = forGoal.slice(0, 12).map((r) => judge(r, goal));
  const top = recent.length < 3 ? [] : habits(recent).slice(0, 3);
  if (goal) {
    const next = !reps.length ? `A warm-up, then your first ten ${move.reps}` : top.length ? `Warm up, then work on this: ${lower(tell(top[0]).title)}` : `Warm up, then show your coach ten ${move.reps}`;
    sheet.append(h('section.band.duo', {},
      h('a.today.card-link', { href: '#plan' }, kitPicture(), h('div', {}, h('strong', {}, 'Today’s practice'), h('span', {}, next)), h('span.go-on', {}, icon('go'))),
      h('figure.goal-card.card', {}, picture, h('figcaption', {}, h('span', {}, 'Your goal'),
        goals.length > 1
          ? menu('goal-in-use', goals.map((g) => [g.id, goalName(g)]), goal.id, async (id) => { await chooseGoal(goals.find((g) => g.id === id)); again(); }, { 'aria-label': 'Goal in use' })
          : h('strong', {}, goalName(goal)),
        h('a', { href: '#goals' }, goal.analysis.basic ? 'Use a real video' : 'Change goals')))));
  }
  if (times.length || recent.length) sheet.append(stats(recent, times, move));
  if (top.length) {
    sheet.append(h('section.band', {}, h('div.band-head', {}, h('h2', {}, 'What keeps coming up'), h('a', { href: '#progress' }, `Last ${plural(recent.length, move.rep, move.reps)}`)),
      h('ul.habits', {}, top.map((x) => {
        const t = tell(x);
        return h('li.card', {}, h('div.habit-head', {}, h('h3', {}, t.title), h('span', {}, `${x.times} of ${x.of}`)),
          h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${(x.times / x.of) * 100}%` } })),
          h('p', {}, t.fix));
      }))));
  }
  if (reps.length) sheet.append(h('section.band', {}, h('h2', {}, `Your ${base.reps}`), repList(reps.filter((r) => !r.light), goals, goal)));
  else {
    sheet.append(h('section.band.how', {},
      h('div', {}, h('h2', {}, 'Where to put your phone'),
        h('p', {}, sport === 'hitting'
          ? 'Stand it across the plate, facing your chest, about waist high. Your whole body should be in the picture, feet included.'
          : 'Stand it on your throwing-arm side, level with you, about waist high. Leave room in front for your stride.'),
        h('p', {}, 'Film your goal video from the same side if you can. The closer the two angles are, the better the coaching.')),
      setupPicture(sport)));
  }

  el = h('div.home', {}, hero, sheet);
  return { el, shown: async () => {
    if (goal) stillOf(goal.id, picture).then(() => renewBasic(goal)).then((renewed) => { if (renewed) stillOf(goal.id, picture); }).catch((e) => console.error(e));
    if (sport === 'hitting' && !from) rollIn(back);
  } };
}

/** The two numbers worth a glance: how close lately, and how often. */
function stats(recent, times, move) {
  const marks = recent.map((r) => r.score).filter((v) => v != null), { weeks, thisWeek, inRow, total } = practiceDays(times), week = weeks.at(-1), today = new Date().toDateString();
  const average = marks.length ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : null;
  return h('section.band', {}, h('div.stats', {},
    average != null && h('a.stat.card.card-link', { href: '#progress' }, h('span', {}, `Match with your goal, last ${plural(marks.length, move.rep, move.reps)}`), dial(average)),
    h('a.stat.card.card-link', { href: '#progress' }, h('span', {}, 'Practice days this week'),
      countUp(h('b'), thisWeek, 700),
      h('div.week', { 'aria-hidden': 'true' }, week.map((d, i) => h('i', { class: [d.count ? 'on' : '', new Date(d.start).toDateString() === today ? 'now' : ''].join(' ').trim() }, 'MTWTFSS'[i]))),
      h('span', {}, inRow > 1 ? `${inRow} weeks in a row` : `${total} with your coach so far`))));
}

export async function stillOf(id, into) {
  const clip = await load(id);
  if (!clip || !into.isConnected) return;
  const view = new ClipView(clip, { box: shaped(bounds(clip), clip, 0.8) });
  await view.show(frameAt(clip, clip.analysis.times[KEY_MOMENT[moveOf(clip)]]));
  view.canvas.setAttribute('role', 'img');
  view.canvas.setAttribute('aria-label', 'Your goal, with the body tracking drawn on it');
  into.replaceChildren(view.canvas);
}

/** A list of reps, each with what stood out; the older ones behind a button. */
export function repList(reps, goals, now, most = 12) {
  const item = (r) => {
    const goal = goalOf(r, goals, now), result = goal && judge(r, goal), top = result?.faults[0];
    const about = [when(r.created), goals.length > 1 && goal ? goalName(goal) : '', r.starred ? 'starred' : ''].filter(Boolean).join(', ');
    const inside = [thumb(r),
      h('div', {}, h('strong', {}, !result ? 'Not compared yet' : top ? tell(top).title : 'Matched your goal'), h('span', {}, about)),
      result?.score != null && dial(result.score, 'mini')];
    return h('li', {}, r.light ? h('div.rep-row', {}, inside) : h('a.rep-row', { href: `#rep-${r.id}` }, inside));
  };
  const ul = h('ul.reps', {}, reps.slice(0, most).map(item));
  if (reps.length <= most) return ul;
  const more = h('button.plain', { type: 'button', onclick: () => { ul.append(...reps.slice(most).map(item)); more.remove(); } }, `Show all ${reps.length}`);
  return h('div.rep-list', {}, ul, more);
}

export function thumb(clip) {
  const img = h('img', { alt: '', loading: 'lazy' });
  if (clip.thumb) { const url = URL.createObjectURL(new Blob([clip.thumb], { type: 'image/jpeg' })); img.onload = () => URL.revokeObjectURL(url); img.src = url; }
  return img;
}
