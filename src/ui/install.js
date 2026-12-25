// Putting the app on the Home Screen, and getting it ready for a field with no signal.
import { h, icon, toast } from './dom.js';
import { file, loadPose } from '../pose/landmarker.js';
import { filmType } from './film.js';

let offer = null; // Chrome's own install box, where there is one
globalThis.addEventListener?.('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; });

export const hosted = () => !!globalThis.claude;
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isPhone = () => isApple() || /Android/.test(navigator.userAgent);

/** The steps for this kind of phone, as a list. */
function installSteps() {
  const step = (...words) => h('li', {}, h('div', {}, words)), b = (t) => h('strong', {}, t);
  if (isApple()) {
    // Pages opened inside another app, such as a chat, have no way to do this.
    const inside = !/Safari\//.test(navigator.userAgent);
    return h('ol.steps', {},
      inside && step('Open this page in ', b('Safari'), ' first.'),
      step('Tap ', b('Share'), ' ', icon('share'), '. If you don’t see it, tap the three dots first.'),
      step('Scroll down and tap ', b('Add to Home Screen'), '.'),
      step('Tap ', b('Add'), ', then open it from your Home Screen.'));
  }
  return h('ol.steps', {}, step('Open the browser’s menu, the three dots.'), step('Tap ', b('Add to Home screen'), ' or ', b('Install app'), '.'), step('Open it from your Home screen.'));
}

/** Steps, with a button that does it all where the browser allows that. */
export function installHelp() {
  const button = h('button.main', { type: 'button', hidden: !offer, onclick: () => { const now = offer; offer = null; button.hidden = true; now?.prompt(); } }, 'Add it now');
  // The browser's offer often comes a moment after the page.
  if (!offer) globalThis.addEventListener('beforeinstallprompt', () => { button.hidden = false; }, { once: true });
  return h('div.install', {}, button, installSteps());
}

const PARTS = ['vision_wasm_internal.wasm', 'vision_wasm_internal.js', 'pose_landmarker_full.task', 'pose_landmarker_lite.task', 'efficientdet_lite0.tflite'];
export const canKeep = () => !hosted() && !!navigator.serviceWorker?.controller && 'caches' in globalThis;
/** True when everything the coach needs is on the phone. */
export const kept = async () => canKeep() && (await Promise.all(PARTS.map((n) => caches.match(file(n))))).every(Boolean);

// Everything in art/. The small ones are wanted on any screen, the others now and then.
const SMALL = ['hit.webp', 'pitch.webp', 'kit.webp', 'ball.webp', 'spin.webp', 'medal-gold.webp', 'medal-silver.webp', 'medal-bronze.webp'], LARGE = ['hit-wide.webp', 'pitch-wide.webp', 'park.webp', 'swing.bin', 'pitch.bin', ...['opening', 'rest', 'hit'].map((n) => `${n}.${filmType()}`)];
// Parts of the app that only load when they are first needed. A test keeps this list complete.
export const LATER = ['pose/objects.js', 'analysis/bat.js'].map((f) => new URL(`../${f}`, import.meta.url).href);
/** Quietly puts the pictures on the phone, and the films too once the coach is there. */
export async function keepArt() {
  if (!canKeep()) return;
  for (const part of LATER) await fetch(part).catch(() => {});
  for (const name of [...SMALL, ...((await kept()) ? LARGE : [])]) {
    if (!(await caches.match(`art/${name}`))) await fetch(`art/${name}`).then((r) => r.arrayBuffer()).catch(() => {});
  }
}

/** A menu row that says whether the app works with no signal, and sees to it. */
export async function offlineRow() {
  if (!canKeep()) return null;
  const done = () => h('li', {}, h('div.menu-row', {}, h('span.tile', {}, icon('signal')), h('div', {}, h('strong', {}, 'Practice without signal'), h('span', {}, 'Ready'))));
  if (await kept()) return done();
  const text = h('span', {}, 'Tap to download, 31 MB');
  const button = h('button', { type: 'button', onclick: async () => {
    button.disabled = true;
    try {
      await loadPose((u) => { text.textContent = `Downloading… ${Math.round(u * 65)}%`; });
      for (const [i, name] of PARTS.entries()) {
        const res = await fetch(file(name));
        if (!res.ok) throw new Error(name);
        await res.arrayBuffer();
        text.textContent = `Downloading… ${Math.round(65 + ((i + 1) / PARTS.length) * 35)}%`;
      }
      for (const part of LATER) if (!(await fetch(part)).ok) throw new Error(part);
      keepArt();
      row.replaceWith(done());
    } catch (e) {
      console.error(e);
      button.disabled = false;
      text.textContent = 'That did not finish. Tap to try again';
      toast('Check your connection and try again.');
    }
  } }, h('span.tile', {}, icon('signal')), h('div', {}, h('strong', {}, 'Practice without signal'), text), icon('go'));
  const row = h('li', {}, button);
  return row;
}
