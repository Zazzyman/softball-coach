// The coach's voice. The browser's own speech starts at once and works with no
// signal; where a page host offers a voice instead, that one fills in.
let voice = null, hosted = null, works = null;

if (globalThis.claude?.use) globalThis.claude.use('tts').then((t) => { hosted = t; }, () => {});

function pick() {
  const all = globalThis.speechSynthesis?.getVoices() ?? [];
  const english = all.filter((v) => /^en/i.test(v.lang));
  voice = english.find((v) => /samantha|ava|allison|google us english|aria|jenny/i.test(v.name))
    ?? english.find((v) => v.default) ?? english[0] ?? null;
}
globalThis.speechSynthesis?.addEventListener?.('voiceschanged', pick);

/** Phones only allow speech after a tap, so call this from the start button. */
export function wake(text) { pick(); speak(text); }

export function speak(text) {
  const synth = globalThis.speechSynthesis;
  const useHost = () => hosted?.speak(text, { rate: 1.1, language: 'en' }).catch(() => {});
  if (!synth || works === false) return void useHost();
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? 'en-US';
  u.rate = 1.08;
  let started = false;
  u.onstart = () => { started = works = true; };
  synth.speak(u);
  if (works === null) setTimeout(() => { if (!started && !synth.speaking) { works = false; synth.cancel(); useHost(); } }, 900);
}

export function hush() { globalThis.speechSynthesis?.cancel(); hosted?.stop?.(); }
