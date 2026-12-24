// The short films: the opening, the ball that rolls in behind the first screen,
// and the moment after a personal best. A film never holds the app up: where it
// is slow to arrive, or the phone will not play it, the app just goes on.
import { BALL, SHAPE } from './art.js';
import { countUp, dial, h } from './dom.js';
import { MOVES } from '../analysis/moves.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const TYPES = [['mp4', 'video/mp4; codecs="avc1.640028"'], ['webm', 'video/webm; codecs="vp9"']];
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const got = new Map();

/** The kind of film this browser plays, or undefined. */
export const filmType = () => { const probe = document.createElement('video'); return TYPES.find(([, type]) => probe.canPlayType(type))?.[0]; };

/** A film as something a video can play, or null. Read whole, because Safari will not stream it from the copy kept for the field. */
export function fetchFilm(name) {
  if (!got.has(name)) {
    const ext = filmType();
    got.set(name, !ext ? Promise.resolve(null) : fetch(`art/${name}.${ext}`)
      .then(async (res) => { if (!res.ok) throw new Error(`${name} ${res.status}`); return URL.createObjectURL(await res.blob()); })
      .catch(() => { got.delete(name); return null; }));
  }
  return got.get(name);
}

/** A silent video that is ready to go, or null when it is not within patience. */
async function ready(name, patience) {
  const url = await Promise.race([fetchFilm(name), wait(patience)]);
  if (!url) return null;
  const video = h('video', { src: url, muted: true, playsInline: true, preload: 'auto', 'aria-hidden': 'true' });
  video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
  video.disableRemotePlayback = true;
  return video;
}
/** Starts it. False where the phone refuses, in Low Power Mode for one. */
const start = (video) => Promise.race([video.play().then(() => true, () => false), wait(1500).then(() => !video.paused && video.currentTime > 0)]);
const ended = (video) => new Promise((resolve) => {
  video.addEventListener('ended', resolve, { once: true });
  video.addEventListener('error', resolve, { once: true });
  // Should it stall halfway, do not leave anyone looking at a still picture.
  let at = -1;
  const watch = setInterval(() => { if (!video.isConnected || video.currentTime === at) { clearInterval(watch); resolve(); } at = video.currentTime; }, 1200);
});

/** The middle of the ball on the screen, and how large the picture is shown there. */
function ballIn(el) {
  const r = el.getBoundingClientRect(), [px, py] = getComputedStyle(el).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
  const height = Math.max(r.height, r.width / SHAPE), width = height * SHAPE;
  return { x: r.left + (r.width - width) * px + width * BALL.x, y: r.top + (r.height - height) * py + height * BALL.y, height, left: r.left, top: r.top };
}
/** Moves the film so that its last picture lands on the one behind the first screen. */
function land(video) {
  const still = document.querySelector('.scene img:last-of-type');
  if (!still || still.naturalWidth > still.naturalHeight) return;
  const a = ballIn(video), b = ballIn(still);
  video.style.transformOrigin = `${a.x - a.left}px ${a.y - a.top}px`;
  video.style.transform = `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${b.height / a.height})`;
}

/** A film over the whole screen. Resolves once it has made way; a tap skips it. */
function stage(video, ...more) {
  let leave;
  const over = new Promise((resolve) => { leave = resolve; });
  const el = h('div.film', { role: 'dialog', 'aria-label': 'A short film. Tap to skip it', onclick: () => leave() }, video, more);
  const key = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); leave(); } };
  addEventListener('keydown', key);
  document.body.append(el);
  const close = async (quick) => {
    removeEventListener('keydown', key);
    el.classList.add('over');
    await wait(quick ? 300 : 800);
    video?.pause();
    el.remove();
  };
  return { el, over, leave, close };
}

/** The opening. reveal: called as it makes way, or at once where there is no film. */
export async function opening(reveal = () => {}) {
  if (calm() || document.hidden) { reveal(); return; }
  // The screen goes dark at once, so that the app does not flash up before the film.
  const s = stage(null);
  const video = await Promise.race([ready('opening', 3500), s.over.then(() => null)]);
  if (video) { s.el.append(video); if (!(await start(video))) { video.remove(); reveal(); return s.close(true); } }
  else { reveal(); return s.close(true); }
  s.el.append(h('div.title', { 'aria-hidden': 'true' }, 'Softball coach'), h('button.plain.skip', { type: 'button' }, 'Skip'));
  const whole = await Promise.race([ended(video).then(() => true), s.over]);
  if (whole) land(video);
  reveal();
  return s.close();
}

let rolled = false;
/** The ball rolls into the picture behind the first screen, once each time the app opens. */
export async function rollIn(into) {
  if (rolled || calm() || document.hidden || innerWidth >= 760) return;
  rolled = true;
  // The ball should not lie there already when it is about to roll in.
  into.classList.add('waiting');
  const video = await ready('rest', 500);
  if (!video || !into.isConnected) { into.classList.remove('waiting'); return; }
  video.classList.add('roll');
  into.append(video);
  const plays = await start(video);
  into.classList.remove('waiting', 'still');
  if (!plays) { video.remove(); return; }
  await ended(video);
  video.classList.add('over');
  await wait(500);
  video.remove();
}
export const skipRoll = () => { rolled = true; };

/** Something to be proud of: the ball comes off the bat into the lens, and there it is. */
export async function celebrate({ score = null, count = null, move, title }) {
  if (calm() || document.hidden) return;
  const s = stage(null), video = await ready('hit', 1500);
  if (video) { s.el.append(video); if (await start(video)) await Promise.race([ended(video), s.over]); video.remove(); }
  s.el.classList.add('lit');
  const number = count && h('b.count', {}, String(count));
  s.el.append(h('div.reveal', {}, score != null ? dial(score) : number, h('strong', { role: 'status' }, score != null ? title : `${MOVES[move].reps} with your coach`), h('span', {}, 'Tap to see how it went')));
  if (number) countUp(number, count, 1200);
  await Promise.race([wait(4200), new Promise((resolve) => { s.el.onclick = resolve; })]);
  await s.close(true);
}
