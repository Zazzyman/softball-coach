import { home } from './ui/home.js';
import { add } from './ui/add.js';
import { live } from './ui/live.js';
import { review } from './ui/review.js';
import { players } from './ui/players.js';
import { team } from './ui/team.js';
import { goals } from './ui/goals.js';
import { coach } from './ui/coach.js';
import { progress } from './ui/progress.js';
import { session } from './ui/session.js';
import { keep } from './ui/keep.js';
import { more } from './ui/more.js';
import { help } from './ui/help.js';
import { plan } from './ui/plan.js';
import { drill, drills } from './ui/drills.js';
import { medals } from './ui/medals.js';
import { speed } from './ui/speed.js';
import { then } from './ui/then.js';
import { gift, hi } from './ui/gift.js';
import { h, icon, toast } from './ui/dom.js';
import { opening, skipRoll } from './ui/film.js';
import { keepArt } from './ui/install.js';
import { list, prefs, setPrefs } from './store.js';

const root = document.getElementById('app');
let leave = null, turn = 0;

/** Screens by hash, such as #home or #rep-<id>. */
const screens = {
  goal: (id) => add('goal', id),
  check: () => add('rep'),
  live,
  rep: (id) => review(id),
  players,
  team,
  goals,
  coach,
  progress,
  session: (id) => session(id),
  backup: keep,
  more,
  help: (id) => help(id),
  plan,
  drills,
  drill: (id) => drill(id),
  medals,
  speed,
  then,
  gift,
  hi,
};

// The bar at the bottom, and which part of it each screen belongs to.
const TABS = [['home', 'Home', 'home'], ['plan', 'Practice', 'list'], ['live', 'Live'], ['progress', 'Progress', 'chart'], ['more', 'More', 'more']];
const PLACE = { home: 'home', plan: 'plan', drills: 'plan', drill: 'plan', speed: 'plan', progress: 'progress', medals: 'progress', session: 'progress', more: 'more', players: 'more', team: 'more', goals: 'more', coach: 'more', backup: 'more', help: 'more', gift: 'more', rep: '', then: '' };
const bar = h('nav.tabbar', { 'aria-label': 'Main', hidden: true }, TABS.map(([name, label, picture]) => (picture
  ? h('a', { href: `#${name}`, 'data-tab': name, onclick: again }, icon(picture), h('span', {}, label))
  : h('a.live-tab', { href: '#live', 'aria-label': 'Start live coaching' }, h('img', { src: 'art/ball.webp', alt: '', width: 76, height: 76 }), h('span', { 'aria-hidden': 'true' }, label)))));
document.body.append(bar);
/** A tap on the part that is already open goes back up. */
function again(e) { if (e.currentTarget.hash === (location.hash || '#home')) { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); } }

history.scrollRestoration = 'manual';
let now = null, before = null; // where the last two screens were, to come back to the same spot

async function show() {
  const hash = location.hash || '#home', [name, id] = hash.slice(1).split(/-(.*)/);
  const mine = ++turn, known = name in screens ? name : 'home';
  const y = scrollY;
  let screen;
  try {
    leave?.();
    leave = null;
    await list(); // the coach's settings and the first player are ready after this
    screen = await (screens[known] ?? home)(id);
  } catch (e) {
    console.error(e);
    screen = { el: h('section.page', {}, h('h1', {}, 'Something went wrong'), h('p', {}, 'This screen could not open. Go back to the start and try again.'), h('a.button.main', { href: '#home' }, 'Back to start')) };
  }
  if (mine !== turn) { screen.leave?.(); return; }
  leave = screen.leave ?? null;
  const same = now?.hash === hash, first = !now; // the same: something on it was changed
  const back = same ? y : before?.hash === hash ? before.y : 0;
  if (now?.hash !== hash) before = now && { ...now, y };
  // So that a screen reader goes on from the top of the new page, or from the same button after a change on it.
  const held = document.activeElement?.matches('#app button, #app a') ? document.activeElement : null;
  now = { hash };
  root.replaceChildren(screen.el);
  const spot = same ? held && [...root.querySelectorAll(held.tagName)].find((x) => x.textContent === held.textContent) : root.querySelector('h1');
  if (spot && !first) { if (!same) spot.tabIndex = -1; spot.focus({ preventScroll: true }); }
  if (!back) arrive(); // not when coming back to a spot further down
  const place = screen.bare ? undefined : PLACE[known];
  bar.hidden = place === undefined;
  for (const a of bar.children) if (a.dataset.tab === place) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  document.body.classList.toggle('has-tabs', !bar.hidden);
  document.body.classList.toggle('dark-room', !!screen.dark);
  scrollTo(0, back);
  screen.shown?.();
}

/** Things move in once; what is drawn later on the same screen just appears. */
let settled;
function arrive() {
  root.classList.remove('arrive');
  root.getBoundingClientRect();
  root.classList.add('arrive');
  clearTimeout(settled);
  settled = setTimeout(() => root.classList.remove('arrive'), 1000);
}

/** The film comes first the first time the app opens, with the start page made ready behind it. */
async function begin() {
  const first = !prefs().opened && /^#?(home|hi-.*)?$/.test(location.hash);
  if (first) {
    setPrefs({ opened: true });
    skipRoll();
    root.classList.add('behind');
    const ready = new Promise((resolve) => { opening(resolve); });
    await show();
    await ready;
    root.classList.remove('behind');
    arrive();
  } else await show();
}
addEventListener('hashchange', show);
addEventListener('softball-full', () => toast('Your phone is almost full, so the oldest videos were removed. Their numbers stay.'));
begin();

// Lets the app open at a field with no signal. Skipped inside another page.
if ('serviceWorker' in navigator && window.top === window && !globalThis.claude) {
  // On the first visit the files arrive before the worker can keep them, so ask for
  // them once more when it takes over. After that the app opens with no signal.
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
    for (const { name } of performance.getEntriesByType('resource')) if (name.startsWith(location.origin)) fetch(name).catch(() => {});
  }, { once: true });
  navigator.serviceWorker.register('sw.js').catch(() => {});
  setTimeout(keepArt, 6000);
}
