import { dial, face, h, icon, sports, when } from './dom.js';
import { WHERE, kitPicture, scene, setupPicture } from './art.js';
import { called, clips, goalFor, goalOf, judge, load, player, prefs, setPrefs } from '../store.js';
import { habits, lower, tell } from '../analysis/compare.js';
import { basicButton, renewBasic } from './basics.js';
import { hosted, installHelp, installed, isApple, isPhone } from './install.js';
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
  const reps = every.filter((r) => r.sport === sport);
  const move = goal ? MOVES[moveOf(goal)] : base;
  let el;
  // The start page proper, from its top: both of the pages before it are this same address.
  const begin = () => { scrollTo(0, 0); dispatchEvent(new HashChangeEvent('hashchange')); };
  const again = async () => { const next = await home(null, sport); el.replaceWith(next.el); el = next.el; next.shown?.(); };
  // Inside claude.ai this tag adds the page's own share and comment buttons.
  const header = (...more) => h(globalThis.claude ? 'claude-header' : 'header', { class: 'top' }, h('strong', {}, 'Softball coach'), ...more);
  const back = scene(sport, from);

  // On a phone the Home Screen comes first: an iPhone keeps what is saved in
  // Safari apart from the Home Screen app, so starting here would mean twice.
  if (isPhone() && !installed() && !hosted() && !goals.length && !every.length && !p.askedInstall) {
    el = h('div.home.first', {}, h('div.hero.scene-on', {}, back, header(), h('div.hero-in', {}, h('div.hero-text', {},
      h('h1', {}, 'First, put this on your Home Screen'),
      h('p', {}, isApple() ? 'Do this before you start. Videos saved in Safari don’t move over to it.' : 'Then it opens like any other app, even with no signal.'),
      installHelp(),
      h('button.link', { type: 'button', onclick: () => { setPrefs({ askedInstall: true }); begin(); } }, 'Not now, use it in the browser')))));
    return { el, bare: true };
  }

  // Whoever was welcomed by name, or has already begun, has been through this.
  if (who.auto && !goals.length && !every.length && !p.met) return setup(who, sport, begin);

  const tabs = sports(sport, (s) => { setPrefs({ sport: s }); again(); });

  const hero = h('div.hero.scene-on', { class: goal ? 'hero scene-on' : 'hero scene-on bare-hero' }, back,
    header(h('a.who', { href: '#players', 'aria-label': `Player: ${who.name}. Change player` }, face(who.name), h('span', {}, who.name))),
    h('div.hero-in', {}, tabs, h('div.hero-text', {}, goal
      ? [h('h1', {}, `${[READY[moveOf(goal)], called(who)].filter(Boolean).join(', ')}?`),
        h('p', {}, `Prop up your phone and go. After each ${move.rep}, your coach tells you one thing to fix.`),
        h('div.stack', {},
          h('a.button.main', { href: '#live' }, icon('camera'), 'Start live coaching'),
          h('a.button.plain', { href: '#check' }, icon('film'), 'Check a video of me'))]
      : [h('h1', {}, `Show your coach the ${base.rep} you want`),
        h('p', {}, `Pick a video of a ${base.rep} you like. Your coach compares yours to it.`),
        h('div.stack', {},
          h('a.button.main', { href: '#goal' }, icon('film'), 'Add my goal video'),
          basicButton(sport, who, again))])));

  const sheet = h('div.sheet'), picture = h('div.goal-still');
  const recent = goal ? reps.filter((r) => goalOf(r, goals, goal)?.id === goal.id).slice(0, 12).map((r) => judge(r, goal)) : [];
  const focus = recent.length < 3 ? null : habits(recent)[0];
  if (goal) {
    sheet.append(h('section.band.duo', {},
      h('a.today.card-link', { href: '#plan' }, kitPicture(), h('div', {}, h('strong', {}, 'Today’s practice'), h('span', {}, focus ? `Work on: ${lower(tell(focus).label)}` : `Warm up, then ten ${move.reps}`)), h('span.go-on', {}, icon('go'))),
      h('a.goal-card.card.card-link', { href: '#goals' }, picture, h('div', {}, h('span', {}, 'Your goal'), h('strong', {}, goalName(goal)), goal.analysis.basic && h('span', {}, 'Tap to use a real video')), icon('go'))));
  }
  const watchable = reps.filter((r) => !r.light);
  if (watchable.length) sheet.append(h('section.band', {}, h('h2', {}, `Your last ${base.reps}`), repList(watchable, goals, goal, 3)));
  else {
    sheet.append(h('section.band.how', {}, h('div', {}, h('h2', {}, 'Where to put your phone'), h('p', {}, WHERE[sport])), setupPicture(sport)));
  }

  el = h('div.home', {}, hero, sheet);
  return { el, shown: async () => {
    if (goal) stillOf(goal.id, picture).then(() => renewBasic(goal)).then((renewed) => { if (renewed) stillOf(goal.id, picture); }).catch((e) => console.error(e));
    if (sport === 'hitting' && !from) rollIn(back);
  } };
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

/** A list of reps, each with what stood out; the older ones behind a button. name: what to call them instead. */
export function repList(reps, goals, now, most = 12, name = null) {
  const item = (r) => {
    const goal = goalOf(r, goals, now), result = goal && judge(r, goal), top = result?.faults[0];
    const about = [when(r.created), goal && goal.id !== now?.id ? goalName(goal) : '', r.starred ? 'starred' : '', r.light ? 'no video' : ''].filter(Boolean).join(', ');
    const inside = [r.light ? h('i.no-video', { 'aria-hidden': 'true' }, icon('film')) : thumb(r),
      h('div', {}, h('strong', {}, name ? name(r) : !result ? 'Not compared yet' : top ? tell(top).title : 'Matched your goal'), h('span', {}, about)),
      result?.score != null && dial(result.score, 'mini')];
    return h('li', {}, r.light ? h('div.rep-row', {}, inside) : h('a.rep-row', { href: `#rep-${r.id}` }, inside));
  };
  const ul = h('ul.reps', {}, reps.slice(0, most).map(item));
  if (reps.length <= most) return ul;
  const more = h('button.plain', { type: 'button', onclick: () => { ul.append(...reps.slice(most).map(item)); more.remove(); } }, `See all ${reps.length}`);
  return h('div.rep-list', {}, ul, more);
}

export function thumb(clip) {
  const img = h('img', { alt: '', loading: 'lazy' });
  if (clip.thumb) { const url = URL.createObjectURL(new Blob([clip.thumb], { type: 'image/jpeg' })); img.onload = () => URL.revokeObjectURL(url); img.src = url; }
  return img;
}
