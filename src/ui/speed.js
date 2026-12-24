// Times a pitch, or a run to first, from an ordinary video: she marks where it
// starts and where it ends, and the app does the arithmetic.
import { ask, choice, day, h, icon, iconButton, menu, toast, topBar } from './dom.js';
import { list, newId, player, prefs, put, remove, setPrefs } from '../store.js';
import { draw, openVideo, pictureSize, seek } from '../pose/extract.js';
import { mph } from '../analysis/speed.js';
import { sourceRate } from './add.js';
import { kitPicture } from './art.js';
import { line } from './chart.js';

const KIND = {
  pitch: { tab: 'Pitch', first: ['Where does the ball leave the hand?', 'Go to the first picture where the ball is out of the hand.'], last: ['Where does it reach the glove?', 'Go to the picture where the ball hits the catcher’s glove.'], tips: ['Film from the side, far enough back to see the pitcher and the catcher', 'Normal video, not slow motion, or the time comes out wrong', 'Set your camera to 60 pictures a second if it can. It makes the speed more exact'] },
  run: { tab: 'Home to first', first: ['Where does the bat meet the ball?', 'Go to the picture of contact.'], last: ['Where does the foot touch first base?', 'Go to the picture where the foot comes down on the base.'], tips: ['Film from the first-base side, with home and first in the picture, or follow the runner', 'Normal video, not slow motion, or the time comes out wrong'] },
};
export const result = (s) => (s.what === 'run' ? [s.seconds.toFixed(2), 'seconds to first'] : [String(Math.round(mph(s).value)), 'mph']);

export async function speed() {
  const who = await player(), el = h('section.page.speed', {}), body = h('div.add-body');
  let what = prefs().timing ?? (prefs().sport === 'pitching' ? 'pitch' : 'run'), feet = prefs().pitchFeet ?? 43, video = null, gone = false, redraw = () => {};

  async function start(problem) {
    video?.close(); video = null;
    const k = KIND[what], past = (await list()).filter((r) => r.kind === 'speed' && r.player === who.id && r.what === what);
    const input = h('input', { type: 'file', accept: 'video/*', id: 'file', class: 'hidden-file', onchange: async () => {
      const [file] = input.files;
      if (!file) return;
      body.setAttribute('aria-busy', 'true');
      try {
        video = await openVideo(file);
        if (gone) return video.close();
        const fps = await sourceRate(video);
        if (!gone) markStep(fps, null);
      } catch { start('This video could not be opened. If it was sent to you, save it to your photos first, then choose it from there.'); } finally { body.removeAttribute('aria-busy'); }
    } });
    const best = past.length && past.reduce((a, b) => ((what === 'run' ? b.seconds < a.seconds : mph(b).value > mph(a).value) ? b : a));
    const chart = h('div.chart');
    body.replaceChildren(...[
      choice('timing', 'What are you timing?', [['pitch', 'A pitch'], ['run', 'Home to first']], what, (v) => { what = v; setPrefs({ timing: v }); start(); }),
      problem && h('p.problem', { role: 'alert' }, problem),
      what === 'pitch' && h('label.select', { for: 'feet' }, h('span', {}, 'Pitching distance'), menu('feet', [[35, '35 feet'], [40, '40 feet'], [43, '43 feet']], feet, (v) => { feet = v; setPrefs({ pitchFeet: v }); })),
      h('label.drop', { for: 'file' }, kitPicture(), icon('film'), h('strong', {}, 'Choose a video'), h('span', {}, 'From your photos, or film one now')), input,
      h('ul.tips', {}, k.tips.map((t) => h('li', {}, t))),
      best && h('section.panel', {}, h('h2', {}, what === 'run' ? 'Your times' : 'Your speeds'), h('p', {}, h('b.big-number', {}, result(best)[0]), ` ${result(best)[1]}, your best, on ${day(best.created)}`), what === 'pitch' && past.length > 1 && chart,
        h('ul.menu', {}, past.slice(0, 15).map((s) => h('li', {}, h('div.menu-row', {}, h('div', {}, h('strong', {}, result(s).join(' ')), h('span', {}, day(s.created))),
          iconButton('trash', `Delete ${result(s).join(' ')} from ${day(s.created)}`, async () => { if (await ask('Delete this one?', 'It cannot be brought back.', 'Delete')) { await remove(s.id); start(); } })))))),
    ].filter(Boolean));
    redraw = () => { if (chart.isConnected) line(chart, [...past].reverse().slice(-12).map((s) => ({ label: day(s.created), full: day(s.created), value: Math.round(mph(s).value), note: 'mph' })), 'Pitch speed', { unit: '', top: Math.ceil(Math.max(...past.map((s) => mph(s).value)) / 10) * 10 + 10 }); };
    redraw();
  }

  /** Finds one of the two moments. from: the time of the first, once it is known. */
  function markStep(fps, from) {
    const [title, text] = KIND[what][from == null ? 'first' : 'last'], size = pictureSize(video, undefined, 960);
    const canvas = h('canvas', { width: size.width, height: size.height, role: 'img', 'aria-label': 'The picture at this moment' }), ctx = canvas.getContext('2d');
    const stage = h('div.stage', { style: { aspectRatio: `${size.width} / ${size.height}`, maxWidth: `calc(56vh * ${size.width / size.height})` } }, canvas);
    let now = from == null ? 0 : Math.min(video.duration, from + (what === 'run' ? 2.8 : 0.4)), busy = false, want = null;
    const label = h('p.big-label', {}, ''), slide = h('input', { type: 'range', id: 'moment', min: '0', max: String(video.duration), step: '0.01', 'aria-label': 'Look through the video', oninput: () => go(+slide.value) });
    async function go(t) {
      now = Math.min(video.duration - 0.001, Math.max(0, t));
      slide.value = String(now); label.textContent = `${now.toFixed(2)} s`;
      want = now;
      if (busy) return;
      busy = true;
      while (want !== null && !gone && video) { const next = want; want = null; await seek(video, next); if (video) draw(ctx, video); }
      busy = false;
    }
    const by = (n) => () => go((Math.floor(now * fps + 1e-6) + n + 0.5) / fps);
    body.replaceChildren(h('h2.question', {}, title), h('p', {}, text), stage, slide,
      h('div.stepper', {}, h('button.plain', { type: 'button', 'aria-label': 'Ten frames back', onclick: by(-10) }, '−10'), iconButton('prev', 'One frame back', by(-1)), label, iconButton('next', 'One frame on', by(1)), h('button.plain', { type: 'button', 'aria-label': 'Ten frames on', onclick: by(10) }, '+10')),
      h('div.row', {}, h('button.plain', { type: 'button', onclick: () => (from == null ? start() : markStep(fps, null)) }, 'Back'),
        h('button.main', { type: 'button', onclick: () => { if (from == null) markStep(fps, now); else if (now - from < 0.12) toast('That is too close to the first moment.'); else done(fps, now - from); } }, 'This is it')));
    go(now);
  }

  function done(fps, seconds) {
    const s = { id: newId(), kind: 'speed', player: who.id, what, seconds, feet: what === 'run' ? 60 : feet, fps, created: Date.now() }, m = mph(s), [big, small] = result(s);
    const odd = what === 'pitch' ? m.value > 80 || m.value < 18 : seconds < 2.2 || seconds > 8;
    body.replaceChildren(h('div.verdict.card', {}, h('b', {}, big), h('div', {}, h('p', {}, small))),
      what === 'pitch' ? h('p', {}, `Between ${Math.round(m.low)} and ${Math.round(m.high)}, going by one picture either way. This is the average on the way to the plate. A radar gun reads the ball as it leaves the hand, so it shows a little more.`)
        : h('p', {}, `Good to about ${(1 / fps).toFixed(2)} seconds either way.`),
      ...(odd ? [h('p.problem', {}, 'That does not look right. Was the video in slow motion, or did one of the two moments slip?')] : []),
      h('div.row', {}, h('button.plain', { type: 'button', onclick: () => markStep(fps, null) }, 'Mark it again'), h('button.main', { type: 'button', onclick: async () => { await put(s); toast('Saved.'); start(); } }, 'Save it')));
  }

  el.append(topBar('Speed and time', '#plan'), body);
  await start();
  return { el, shown: () => redraw(), leave: () => { gone = true; video?.close(); video = null; } };
}
