import { h, icon, choice, day, menu, plural, when } from './dom.js';
import { ball, setupPicture } from './art.js';
import { chooseGoal, clips, coachSettings, goalFor, goalOf, judge, load, persistent, player, players, prefs, setPrefs, sideFor, update } from '../store.js';
import { habits, tell } from '../analysis/compare.js';
import { MOVES, goalName, moveOf } from '../analysis/moves.js';
import { ClipView, bounds, frameAt, shaped } from './figure.js';
import { KEY_MOMENT } from '../analysis/checks.js';

const WEEK = 7 * 864e5;
const READY = { hitting: 'Ready to hit?', slapping: 'Ready to slap?', bunting: 'Ready to bunt?', pitching: 'Ready to pitch?' };

export async function home() {
  const p = prefs(), { sport } = p, who = await player(), base = MOVES[sport];
  const [everyone, goals, goal, reps, saved] = await Promise.all([players(), clips('goal', sport, who), goalFor(sport, who), clips('rep', sport, who), persistent()]);
  const move = goal ? MOVES[moveOf(goal)] : base;
  const again = async () => { const next = await home(); el.replaceWith(next.el); el = next.el; next.shown?.(); };
  // Inside claude.ai this tag adds the page's own share and comment buttons.
  const header = h(globalThis.claude ? 'claude-header' : 'header', { class: 'top' }, h('strong', {}, 'Softball coach'),
    h('a.who', { href: '#players', 'aria-label': `Player: ${who.name}. Change player` }, icon('person'), h('span', {}, who.name)));

  const tabs = h('div.tabs', { role: 'group', 'aria-label': 'What to work on' }, ['hitting', 'pitching'].map((s) =>
    h('button', { type: 'button', 'aria-pressed': String(s === sport), onclick: () => { setPrefs({ sport: s }); again(); } }, s === 'hitting' ? 'Hitting' : 'Pitching')));

  const picture = h('div.goal-still');
  const hero = goal
    ? h('div.hero.has-goal', {}, header, h('div.hero-in', {}, h('div.hero-text', {}, tabs,
      h('h1', {}, READY[moveOf(goal)]),
      h('p', {}, `Prop your phone up and go. After each ${move.rep}, your coach tells you the one thing to fix.`),
      h('div.stack', {},
        h('a.button.main', { href: '#live' }, icon('camera'), 'Start live coaching'),
        h('a.button.plain', { href: '#check' }, icon('film'), 'Check a video of me'))),
    h('figure.goal-card', {}, picture, h('figcaption', {},
      goals.length > 1
        ? menu('goal-in-use', goals.map((g) => [g.id, goalName(g)]), goal.id, async (id) => { await chooseGoal(goals.find((g) => g.id === id)); again(); }, { 'aria-label': 'Goal in use' })
        : h('span', {}, `Goal: ${goalName(goal).toLowerCase()}`),
      h('a', { href: '#goals' }, 'Goals')))))
    : h('div.hero', {}, header, ball(), h('div.hero-in', {}, h('div.hero-text', {}, tabs,
      h('h1', {}, `Show your coach the ${base.rep} you want`),
      h('p', {}, `Add a video of a ${base.rep} you want to copy: a favorite player, a teammate, or your own best one.`),
      h('div.stack', {},
        h('a.button.main', { href: '#goal' }, icon('film'), 'Add my goal video'),
        h('a.button.plain', { href: '#live' }, icon('camera'), 'Record me first')))));

  let el = h('div.home', {}, hero);

  if (reps.length) {
    const forGoal = goal ? reps.filter((r) => goalOf(r, goals, goal)?.id === goal.id) : [];
    const recent = forGoal.slice(0, 12);
    const top = recent.length < 3 ? [] : habits(recent.map((r) => judge(r, goal))).slice(0, 3);
    if (top.length) {
      el.append(h('section.band', {}, h('h2', {}, `What keeps coming up in your last ${plural(recent.length, move.rep, move.reps)}`),
        h('ul.habits', {}, top.map((x) => {
          const t = tell(x);
          return h('li', {}, h('div.habit-head', {}, h('h3', {}, t.title), h('span', {}, `${x.times} of ${x.of}`)),
            h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${(x.times / x.of) * 100}%` } })),
            h('p', {}, t.fix));
        }))));
    }
    const watchable = reps.filter((r) => !r.light);
    el.append(h('section.band', {}, h('div.band-head', {}, h('h2', {}, `Your ${base.reps}`), forGoal.length > 0 && h('a.button.plain', { href: '#progress' }, 'See your progress')), repList(watchable, goals, goal)));
  } else {
    el.append(h('section.band.how', {},
      h('div', {}, h('h2', {}, 'Where to put your phone'),
        h('p', {}, sport === 'hitting'
          ? 'Stand it across the plate, facing your chest, about waist high. Your whole body should be in the picture, feet included.'
          : 'Stand it on your throwing-arm side, level with you, about waist high. Leave room in front for your stride.'),
        h('p', {}, 'Film your goal video from the same side if you can. The closer the two angles are, the better the coaching.')),
      setupPicture(sport)));
  }

  const side = sport === 'hitting' ? 'bats' : 'throws', plain = who.name === 'Me';
  const since = p.backedUp ? `Last backup ${day(p.backedUp)}` : 'No backup yet';
  const due = (reps.length || goals.length) && Date.now() - (p.backedUp ?? 0) > 2 * WEEK;
  const settings = coachSettings(), changed = Object.values(settings?.checks ?? {}).filter((c) => c.off || c.strict || Object.keys({ ...c.low, ...c.high }).length).length;
  const row = (href, title, text, alert) => h('li', {}, h('a', { href }, h('div', {}, h('strong', {}, title), h('span', { class: alert ? 'alert' : '' }, text)), icon('go')));
  el.append(h('section.band.settings', {},
    choice('side', plain ? (sport === 'hitting' ? 'I bat' : 'I throw') : `${who.name} ${side}`, [['R', 'Right-handed'], ['L', 'Left-handed']], sideFor(sport, who), (v) => update(who.id, { [side]: v, auto: false })),
    h('ul.menu', {},
      row('#players', 'Players', everyone.length > 1 ? everyone.map((x) => x.name).join(', ') : 'Give each player their own goals and history'),
      row('#goals', 'Goals', goals.length ? goals.map(goalName).join(', ') : `Add the ${base.reps} you want to copy`),
      row('#coach', 'Coach’s settings', changed || settings?.strict ? [settings?.strict === 'loose' ? 'Relaxed' : settings?.strict === 'strict' ? 'Strict' : '', changed && `${plural(changed, 'check')} changed`].filter(Boolean).join(', ') || 'Standard' : 'Reword tips, or turn off what you don’t teach'),
      row('#backup', 'Backup and files', due ? `${since}. Save one so nothing gets lost` : since, due)),
    h('p.small', {}, saved
      ? 'Your videos stay on this device. They are never uploaded, and clearing this browser’s data deletes them.'
      : 'Your videos stay on this device. This browser is not letting the app save, so they are gone when you close the page.')));

  return { el, shown: () => { if (goal) stillOf(goal.id, picture); } };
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
      result?.score != null && h('b.score', { 'aria-label': `${result.score} percent match` }, `${result.score}%`)];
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
