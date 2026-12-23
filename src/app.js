import { home } from './ui/home.js';
import { add } from './ui/add.js';
import { live } from './ui/live.js';
import { review } from './ui/review.js';
import { players } from './ui/players.js';
import { goals } from './ui/goals.js';
import { coach } from './ui/coach.js';
import { progress } from './ui/progress.js';
import { session } from './ui/session.js';
import { keep } from './ui/keep.js';
import { plan } from './ui/plan.js';
import { speed } from './ui/speed.js';
import { then } from './ui/then.js';
import { gift, hi } from './ui/gift.js';
import { h } from './ui/dom.js';
import { list } from './store.js';

const root = document.getElementById('app');
let leave = null, turn = 0;

/** Screens by hash, such as #home or #rep-<id>. */
const screens = {
  goal: (id) => add('goal', id),
  check: () => add('rep'),
  live,
  rep: (id) => review(id),
  players,
  goals,
  coach,
  progress,
  session: (id) => session(id),
  backup: keep,
  plan,
  speed,
  then,
  gift,
  hi,
};

async function show() {
  const [name, id] = location.hash.slice(1).split(/-(.*)/);
  const mine = ++turn;
  leave?.();
  leave = null;
  let screen;
  try {
    await list(); // the coach's settings and the first player are ready after this
    screen = await (screens[name] ?? home)(id);
  } catch (e) {
    console.error(e);
    screen = { el: h('section.page', {}, h('h1', {}, 'Something went wrong'), h('p', {}, 'This screen could not open. Go back to the start and try again.'), h('a.button.main', { href: '#home' }, 'Back to start')) };
  }
  if (mine !== turn) { screen.leave?.(); return; }
  leave = screen.leave ?? null;
  root.replaceChildren(screen.el);
  document.body.classList.toggle('dark-room', !!screen.dark);
  scrollTo(0, 0);
  screen.shown?.();
}

addEventListener('hashchange', show);
show();

// Lets the app open at a field with no signal. Skipped inside another page.
if ('serviceWorker' in navigator && window.top === window && !globalThis.claude) {
  // On the first visit the files arrive before the worker can keep them, so ask for
  // them once more when it takes over. After that the app opens with no signal.
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
    for (const { name } of performance.getEntriesByType('resource')) if (name.startsWith(location.origin)) fetch(name).catch(() => {});
  }, { once: true });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
