// The coach's voice. The browser's own speech starts at once and works with no
// signal; where a page host offers a voice instead, that one fills in.
import { prefs } from './store.js';

let voice = null, hosted = null, works = null;

if (globalThis.claude?.use) globalThis.claude.use('tts').then((t) => { hosted = t; }, () => {});

// Phones also come with joke voices and very mechanical ones.
const ODD = /albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|eddy|flo\b|fred|good news|grandma|grandpa|hysterical|jester|junior|kathy|organ|princess|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox/i;
const FROM = { US: 'American', GB: 'British', AU: 'Australian', IE: 'Irish', IN: 'Indian', ZA: 'South African', CA: 'Canadian', NZ: 'New Zealand' };
const PACE = { slow: 0.92, normal: 1.08, fast: 1.24 };

function english() {
  const all = (globalThis.speechSynthesis?.getVoices() ?? []).filter((v) => /^en/i.test(v.lang)), plain = all.filter((v) => !ODD.test(v.name));
  return plain.length ? plain : all;
}
function pick() {
  const all = english(), wish = prefs().voiceId;
  voice = (wish && all.find((v) => v.voiceURI === wish))
    ?? all.find((v) => /samantha|\bava\b|allison|google us english|\baria\b|jenny/i.test(v.name))
    ?? all.find((v) => v.default) ?? all[0] ?? null;
}

/** The voices to choose from, [[id, name]], such as "Samantha, American". */
export function voices() {
  const seen = new Map(), now = voiceNow();
  return english().map((v) => {
    const from = FROM[v.lang.split(/[-_]/)[1]?.toUpperCase()];
    const name = v.name.replace(/^(microsoft|google)\s+/i, '').replace(/\s*(online)?\s*\([^)]*\)/gi, '').replace(/\s+-\s+.*$/, '').trim();
    const full = from && !/english/i.test(name) ? `${name}, ${from}` : name, n = (seen.get(full) ?? 0) + 1;
    seen.set(full, n);
    return [v.voiceURI, n > 1 ? `${full} ${n}` : full];
  }).filter(([id], i) => i < 24 || id === now); // some computers have a hundred
}
/** The one in use, and a way to hear when the browser has its list ready. */
export const voiceNow = () => { pick(); return voice?.voiceURI ?? null; };
export function onVoices(f) {
  const synth = globalThis.speechSynthesis;
  synth?.addEventListener?.('voiceschanged', f);
  return () => synth?.removeEventListener?.('voiceschanged', f);
}
globalThis.speechSynthesis?.addEventListener?.('voiceschanged', pick);

/** Phones only allow speech after a tap, so call this from the start button. */
export function wake(text) { pick(); speak(text); }

export function speak(text) {
  const synth = globalThis.speechSynthesis;
  const useHost = () => hosted?.speak(text, { rate: PACE[prefs().talk] ?? 1.1, language: 'en' }).catch(() => {});
  if (!synth || works === false) return void useHost();
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? 'en-US';
  u.rate = PACE[prefs().talk] ?? PACE.normal;
  let started = false;
  u.onstart = () => { started = works = true; };
  synth.speak(u);
  if (works === null) setTimeout(() => { if (!started && !synth.speaking) { works = false; synth.cancel(); useHost(); } }, 900);
}

export function hush() { globalThis.speechSynthesis?.cancel(); hosted?.stop?.(); }
