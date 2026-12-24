// The controls under a clip: key moments, play, single frames and speed.
import { h, icon, iconButton } from './dom.js';
import { prefs, setPrefs } from '../store.js';
import { KEY_MOMENT, PHASES } from '../analysis/checks.js';
import { moveOf } from '../analysis/moves.js';
import { frameAt } from './figure.js';

const SPEEDS = [[0.25, '¼ speed'], [0.5, '½ speed'], [1, 'Full speed']];

/** paint(i, mark) draws frame i of clip, with the joints to ring. */
export function controls(clip, paint) {
  const move = moveOf(clip), key = KEY_MOMENT[move], first = clip.frames[0].t, last = clip.frames.at(-1).t;
  let now = clip.analysis.times[key], mark = [], playing = false, raf = 0;
  let pace = SPEEDS.find(([v]) => v === prefs().pace) ?? SPEEDS[0];
  const scrub = h('input.seam', { type: 'range', id: 'scrub', min: '0', max: String(clip.frames.length - 1), step: '1', 'aria-label': 'Move through it frame by frame', oninput: () => { pause(); now = clip.frames[+scrub.value].t; draw(); } });
  const playButton = h('button.round.play', { type: 'button', 'aria-label': 'Play', onclick: () => (playing ? pause() : play()) }, icon('play'));
  const paceButton = h('button.link.pace', { type: 'button', 'aria-label': `Speed: ${pace[1]}. Change it`, onclick: () => {
    pace = SPEEDS[(SPEEDS.indexOf(pace) + 1) % SPEEDS.length];
    setPrefs({ pace: pace[0] });
    paceButton.textContent = pace[1];
    paceButton.setAttribute('aria-label', `Speed: ${pace[1]}. Change it`);
  } }, pace[1]);
  const moments = PHASES[move].map(([k, name]) => [k, h('button', { type: 'button', onclick: () => { pause(); jump(k); } }, name)]);

  function draw() {
    const i = frameAt(clip, now);
    scrub.value = String(i);
    paint(i, mark);
    for (const [k, b] of moments) b.setAttribute('aria-pressed', String(Math.abs(clip.analysis.times[k] - clip.frames[i].t) < 0.017));
  }
  function jump(phase, joints = mark) {
    mark = joints;
    now = clip.analysis.times[phase] ?? clip.analysis.times[key];
    draw();
  }
  /** Goes to a moment of its own, with nothing ringed. */
  function to(t) { pause(); mark = []; now = t; draw(); }
  function pause() { playing = false; cancelAnimationFrame(raf); playButton.replaceChildren(icon('play')); playButton.setAttribute('aria-label', 'Play'); }
  function play() {
    playing = true;
    playButton.replaceChildren(icon('pause')); playButton.setAttribute('aria-label', 'Pause');
    if (now >= last - 0.02) now = first;
    let was = performance.now();
    const tick = (at) => {
      if (!playing) return;
      now += ((at - was) / 1000) * pace[0] * clip.analysis.stretch;
      was = at;
      if (now > last) now = first;
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  const step = (by) => { pause(); now = clip.frames[Math.min(clip.frames.length - 1, Math.max(0, +scrub.value + by))].t; draw(); };
  const keys = (e) => {
    if (e.target.matches?.('input, button, select, textarea') || document.querySelector('dialog')) return;
    if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === ' ') { e.preventDefault(); if (playing) pause(); else play(); }
  };
  addEventListener('keydown', keys);
  return {
    el: [h('div.phases', { role: 'group', 'aria-label': 'Key moments' }, moments.map(([, b]) => b)),
      h('div.transport', {}, iconButton('prev', 'One frame back', () => step(-1)), playButton, iconButton('next', 'One frame on', () => step(1)), scrub, paceButton)],
    draw, jump, to, pause,
    get now() { return now; },
    get playing() { return playing; },
    leave() { pause(); removeEventListener('keydown', keys); },
  };
}
