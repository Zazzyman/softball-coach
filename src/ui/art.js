// The pictures: a ballpark in the evening, made for this app, and the drawing
// that shows where the phone goes.
import { h } from './dom.js';

const SCENES = { hitting: 'art/hit.webp', pitching: 'art/pitch.webp' }, WIDE = { hitting: 'art/hit-wide.webp', pitching: 'art/pitch-wide.webp' };

/** The ballpark behind a first screen. from: the scene it fades over from. */
export function scene(sport, from = null) {
  // A wide screen has a wide picture of its own.
  const img = (s, extra = {}) => h('picture', extra, h('source', { media: '(min-width: 760px)', srcset: WIDE[s] }), h('img', { src: SCENES[s], alt: '', decoding: 'sync' }));
  const el = from && from !== sport
    ? h('div.scene', {}, img(from), img(sport, { class: 'over' }))
    : h('div.scene.still', {}, img(sport));
  const watch = new ResizeObserver(() => frame(el));
  watch.observe(el);
  return el;
}

// Where the ball lies in the pictures and at the end of the film, as shares of
// their size, and their shape. The ball is a third of a phone's width across.
export const BALL = { x: 0.49, y: 0.48 }, SHAPE = 840 / 1820;
/** Lays the picture so that the ball lies in the space above the words, whatever the phone. */
function frame(el) {
  const hero = el.parentElement, words = hero?.querySelector('.hero-text');
  if (!words || innerWidth >= 760) { el.classList.remove('framed'); return; }
  const low = (e) => (e ? e.offsetTop + e.offsetHeight : 0), tabs = hero.querySelector('.tabs'), top = tabs ? low(tabs) : Math.max(24, low(hero.querySelector('.top')) - 22);
  const wide = hero.offsetWidth, middle = top + (words.offsetTop - top) * 0.5;
  const height = Math.max(wide / SHAPE, middle / BALL.y), width = height * SHAPE;
  const set = (k, v) => el.style.setProperty(k, `${v.toFixed(1)}px`);
  set('--w', width); set('--h', height); set('--x', (wide - width) * BALL.x); set('--y', middle - height * BALL.y); set('--words', words.offsetTop);
  el.classList.add('framed');
}
export const kitPicture = () => h('img', { src: 'art/kit.webp', alt: '', decoding: 'async' });

/** A ball that spins while something is on its way. */
export const spinner = () => h('i.spinner', { 'aria-hidden': 'true' });

/** Where the phone goes, in a sentence. */
export const WHERE = {
  hitting: 'Across the plate, facing you, waist high. Your whole body should show.',
  pitching: 'On your throwing-arm side, waist high. Leave room in front for your stride.',
};

/** A screen with nothing on it yet: what it is for, and the way to begin. */
export const empty = (title, text, href, go) => h('section.empty.card', {}, h('img', { src: 'art/ball.webp', alt: '', width: 104, height: 104 }), h('h2', {}, title), h('p', {}, text), h('a.button.main', { href }, go));

/** Where to stand the phone, seen from above, on a chalk board. */
export function setupPicture(sport) {
  const wrap = h('div.setup-picture'), hit = sport === 'hitting';
  // People seen from above: shoulders, cap and brim, and the bat or arm.
  const person = (extra) => `${extra}<rect x="-25" y="-10" width="50" height="20" rx="10" fill="#f4f7f1"/><path d="M-8 5a10.500 10.500 0 0 1 16 0l1 10.500H-9z" fill="#c8102e"/><circle r="10.500" fill="#e0243f"/><circle r="2" fill="#fff" opacity=".7"/>`;
  const text = (x, y, words, anchor = 'start', more = '') => `<text x="${x}" y="${y}" text-anchor="${anchor}" ${more}>${words}</text>`;
  wrap.innerHTML = `<svg viewBox="0 0 360 236" role="img" aria-label="${hit ? 'Seen from above: the phone stands across the plate, facing the batter’s chest.' : 'Seen from above: the phone stands on the throwing-arm side, level with the pitcher.'}">
    <defs><radialGradient id="turf" cx=".42" cy=".25" r=".95"><stop offset="0" stop-color="#17533f"/><stop offset="1" stop-color="#08231c"/></radialGradient>
      <radialGradient id="clay" cx=".5" cy=".4" r=".62"><stop offset="0" stop-color="#b0633a"/><stop offset="1" stop-color="#8a4727"/></radialGradient>
      <linearGradient id="view" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#dff02a" stop-opacity=".5"/><stop offset="1" stop-color="#dff02a" stop-opacity="0"/></linearGradient></defs>
    <rect width="360" height="236" fill="url(#turf)"/>
    <ellipse cx="146" cy="96" rx="104" ry="78" fill="url(#clay)"/>
    <path d="M138 200 34 26h224L154 200z" fill="url(#view)"/>
    <path d="M262 88h66m-11-8 11 8-11 8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${text(297, 72, hit ? 'to the pitcher' : 'to the catcher', 'middle')}
    ${hit
    ? `<rect x="106" y="50" width="80" height="60" rx="1" fill="none" stroke="#f4f7f1" stroke-width="2.5" opacity=".9"/>
       <path d="M162 122h-22l-11 11 11 11h22z" fill="#f4f7f1"/>
       <g transform="translate(146 80)">${person('<path d="M-20 5-50-15" stroke-width="6" stroke="#d9e0d8" stroke-linecap="round"/><path d="M-24 0-17 12M22 2-15 13" stroke-width="5.500" stroke="#c98f66" stroke-linecap="round"/>')}</g>`
    : `<rect x="118" y="78" width="7" height="34" rx="1.500" fill="#f4f7f1"/>
       <g transform="translate(148 95) rotate(-90)">${person('<path d="M-22 2-30 23" stroke-width="6" stroke="#c98f66" stroke-linecap="round"/><circle cx="-31" cy="28" r="7" fill="#dff02a"/>')}</g>`}
    <rect x="126" y="197" width="40" height="13" rx="4" fill="#04100d" stroke="#dff02a" stroke-width="1.500"/><circle cx="146" cy="201.500" r="2" fill="#dff02a"/>
    ${text(178, 208, 'your phone, 10 to 15 ft')}
  </svg>`;
  return wrap;
}
