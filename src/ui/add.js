import { askText, askWhich, choice, fold, h, icon, iconButton, select, toast, topBar } from './dom.js';
import { FULL, draw, extract, openPicture, openVideo, pictureSize, seek, toJpeg } from '../pose/extract.js';
import { loadPose } from '../pose/landmarker.js';
import { KINDS, MOVES, freeName, goalName, moveOf } from '../analysis/moves.js';
import { Track } from '../analysis/track.js';
import { KEY_MOMENT } from '../analysis/checks.js';
import { plausible } from '../live/watcher.js';
import { clips, goalFor, newId, player, prefs, put, remove, save, sideFor } from '../store.js';
import { LM } from '../analysis/landmarks.js';
import { ClipView, POINTS, frameAt } from './figure.js';
import { basicButton } from './basics.js';
import { kitPicture } from './art.js';

const SPAN = 12; // seconds of a long video that are read for one rep
const PRACTICE = 180, MOST = 20; // seconds and reps of a whole practice that are read in one go

export const OLD = 'This phone’s software is too old for the body tracking. Update it, on an iPhone to iOS 16.4 or newer, then try again.';

export const PROBLEMS = {
  'no-player': 'No player was found. Zoom in on them, or pick a video where the whole body shows.',
  'no-swing': 'No swing was found. Slide to just before the swing, or zoom in on the batter.',
  'no-bunt': 'No bunt was found. The bat has to be held out toward the pitcher for a moment. Slide to just before that, or zoom in on the batter.',
  'no-pitch': 'No windmill pitch was found. Slide to just before the pitch, zoom in on the pitcher, and check the throwing hand.',
  'lost-player': 'Tracking jumped to another person during the move. Zoom in so that only your player is in the frame.',
  hidden: 'The hands were hidden for most of the move. Try a video filmed from the side, with nobody in the way.',
};

/**
 * Adding a video: kind 'goal' for the one to copy, 'rep' to check yourself.
 * over: the id of a goal that gets a new video.
 */
export async function add(kind, over) {
  const p = prefs(), { sport } = p, isGoal = kind === 'goal', who = await player();
  const [now, goals] = await Promise.all([goalFor(sport, who), clips('goal', sport, who)]);
  const old = goals.find((g) => g.id === over);
  // A new goal starts out as the first kind this player has no goal for yet.
  const start = old ?? (isGoal ? null : now);
  let [name, move] = start ? [goalName(start), moveOf(start)] : isGoal ? KINDS[sport].find(([n]) => !goals.some((g) => goalName(g) === n)) ?? KINDS[sport][0] : KINDS[sport][0];
  if (old?.analysis.basic) name = freeName(KINDS[sport][0][0], goals); // a real video takes its place
  let w = MOVES[move];
  let side = sideFor(sport, who), video = null, crop = { ...FULL }, stop = null, gone = false, slow, every = !isGoal;
  const body = h('div.add-body');
  const el = h('section.page.add', {}, topBar(old ? `New video: ${goalName(old).toLowerCase()}` : isGoal ? 'Your goal video' : `Check a ${w.rep}`, old ? '#goals' : '#home'), body);

  const leave = () => { gone = true; stop?.abort(); video?.close(); };

  /** Which kind of swing or pitch this is, where that is not settled yet. */
  function kindMenu() {
    if (old || (!isGoal && (now || sport === 'pitching'))) return null;
    const kinds = KINDS[sport], own = !kinds.some(([n]) => n === name);
    const options = [...kinds.map(([n]) => [n, n]), ...(own ? [[name, name]] : []), ...(isGoal ? [['', 'Something else…']] : [])];
    return select('kind', isGoal ? 'What is this a goal for?' : 'What are you checking?', options, name, async (v) => {
      const typed = v || await askText('Name this goal', sport === 'hitting' ? 'For example: two-strike swing' : 'For example: screwball', '', 'Use it');
      if (typed) { name = typed; move = kinds.find(([n]) => n === typed)?.[1] ?? sport; w = MOVES[move]; }
      pickStep();
    });
  }

  function pickStep(problem) {
    const input = h('input', { type: 'file', accept: 'video/*', id: 'file', class: 'hidden-file', onchange: async () => {
      const [file] = input.files;
      if (!file) return;
      body.setAttribute('aria-busy', 'true');
      try {
        video?.close();
        video = await openVideo(file);
        if (gone) return video.close();
        crop = { ...FULL };
        frameStep();
      } catch {
        pickStep('This video could not be opened in this browser. On an iPhone, use Safari. If it was sent to you, save it to your photos first, then choose it from there.');
      } finally { body.removeAttribute('aria-busy'); }
    } });
    body.replaceChildren(...[
      problem && h('p.problem', { role: 'alert' }, problem),
      kindMenu(),
      h('label.drop', { for: 'file' }, kitPicture(), icon('film'), h('strong', {}, 'Choose a video'), h('span', {}, 'From your photos or files')),
      input,
      h('ul.tips', {},
        h('li', {}, 'Filmed from the side, whole body showing'),
        h('li', {}, isGoal ? `One clear ${w.rep}. Slow motion is fine` : `One ${w.rep}, or a whole practice`),
        isGoal && h('li', {}, 'From the same side you will film yourself')),
      isGoal && h('details.more', {}, h('summary', {}, `Where do I find a good ${w.rep}?`),
        h('p', {}, `Film a teammate, or use your own best one. Saw a good ${w.rep} online? Play it full screen, record your screen, and choose that recording here.`)),
      isGoal && !over && !goals.some((g) => g.analysis.basic) && h('div.panel', {}, h('h2', {}, 'No video yet?'),
        h('p', {}, 'Start with the app’s own. You can change it any time.'), basicButton(sport, who, () => { location.hash = '#home'; })),
    ].filter(Boolean));
  }

  /** Choose the moment and zoom in on the player. */
  async function frameStep(problem) {
    const canvas = h('canvas', { 'aria-label': 'Preview. Tap the player to center on them.' });
    const box = h('div.crop-box');
    const stage = h('div.stage', {}, canvas, box);
    const long = video.duration > SPAN + 1;
    let zoom = 1 / Math.max(crop.w, crop.h), cx = crop.x + crop.w / 2, cy = crop.y + crop.h / 2;
    const size = pictureSize(video, FULL, 960);
    canvas.width = size.width; canvas.height = size.height;
    stage.style.aspectRatio = `${size.width} / ${size.height}`;
    stage.style.maxWidth = `calc(56vh * ${size.width / size.height})`;
    const ctx = canvas.getContext('2d');
    const place = () => {
      // The frame keeps a full-height shape, so a player always fits standing up.
      const W = video.videoWidth, H = video.videoHeight;
      const hh = 1 / zoom, ww = Math.min(1, zoom === 1 ? 1 : (hh * H * 1.15) / W);
      crop = { w: ww, h: hh, x: Math.min(1 - ww, Math.max(0, cx - ww / 2)), y: Math.min(1 - hh, Math.max(0, cy - hh / 2)) };
      Object.assign(box.style, { left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` });
      box.hidden = zoom === 1;
    };
    let busy = false, want = null;
    const goTo = async (t) => {
      want = t;
      if (busy) return;
      busy = true;
      while (want !== null && !gone) { const next = want; want = null; await seek(video, next); draw(ctx, video); }
      busy = false;
    };
    const drag = (e) => {
      if (e.type === 'pointermove' && !e.buttons) return;
      const r = stage.getBoundingClientRect();
      cx = (e.clientX - r.left) / r.width; cy = (e.clientY - r.top) / r.height;
      if (zoom === 1) { zoom = 2; zoomer.value = '2'; }
      place();
    };
    stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); drag(e); });
    stage.addEventListener('pointermove', drag);
    const mover = h('input', { type: 'range', id: 'moment', min: '0', max: String(video.duration), step: '0.03', value: '0', oninput: () => goTo(+mover.value) });
    const zoomer = h('input', { type: 'range', id: 'zoom', min: '1', max: '5', step: '0.1', value: String(zoom), oninput: () => { zoom = +zoomer.value; place(); } });
    const what = h('label', { for: 'moment' }), look = h('div.sliders', {}, what, mover), find = h('button.main', { type: 'button', onclick: () => {
      const all = long && every, start = !look.hidden && long ? +mover.value : 0;
      readStep(start, Math.min(video.duration, start + (all ? PRACTICE : SPAN)), all && {});
    } });
    // A long video is one rep somewhere in it, or a whole practice.
    const suit = () => {
      const all = long && every;
      look.hidden = all && video.duration <= PRACTICE;
      what.textContent = !long ? 'Look through the video' : all ? `Slide to where to start. ${PRACTICE / 60} minutes are read.` : `Slide to just before the ${w.rep}`;
      find.textContent = `Find ${all ? w.reps : `the ${w.rep}`}`;
    };
    suit();
    // Someone else's goal video may show a player of the other hand; your own is known.
    const hand = choice('who', isGoal ? (sport === 'hitting' ? 'This player bats' : 'This player throws') : sport === 'hitting' ? 'I bat' : 'I throw', [['R', 'Right'], ['L', 'Left']], side, (v) => { side = v; });
    // What most videos do without; it opens when one could not be read.
    const more = fold('Options', 'Zoom, slow motion', !long && look,
      h('div.sliders', {}, h('label', { for: 'zoom' }, 'Zoom in if the player looks small'), zoomer, h('p.small', {}, 'Leave room for the whole move.')),
      !isGoal && hand,
      choice('speed', 'Video speed', [['', 'Not sure'], ['no', 'Normal'], ['yes', 'Slow']], slow === undefined ? '' : slow ? 'yes' : 'no', (v) => { slow = v === '' ? undefined : v === 'yes'; }));
    more.open = !!problem || slow !== undefined || zoom > 1;
    body.replaceChildren(...[
      problem && h('p.problem', { role: 'alert' }, problem),
      stage,
      h('p.small', {}, 'More than one person? Tap the player.'),
      long && !isGoal && choice('every', 'Check', [['yes', `Every ${w.rep}`], ['no', 'Just one']], every ? 'yes' : 'no', (v) => { every = v === 'yes'; suit(); }),
      long && look, isGoal && hand,
      h('div.row', {}, h('button.plain', { type: 'button', onclick: () => pickStep() }, 'Different video'),
        find),
      more,
    ].filter(Boolean));
    place();
    goTo(0.01);
  }

  /**
   * Reads the video: a quick look for the move, then every frame around it.
   * practice: given when every rep in it is wanted; it fills up with what was saved.
   */
  async function readStep(start, end, practice, again = false) {
    stop = new AbortController();
    const { signal } = stop;
    // Reading takes a while without a touch, and a phone that locks its screen stops it.
    let lock = null;
    const stayAwake = async () => { if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null; };
    const status = h('p', { role: 'status' }, 'Getting ready…'), fill = h('i'), preview = h('canvas');
    body.replaceChildren(...[h('div.stage.reading', {}, preview), h('div.bar.big', {}, fill), status,
      practice && h('p.small', {}, 'Keep the app open. This can take a few minutes.'),
      h('div.row', {}, h('button.plain', { type: 'button', onclick: async () => { stop.abort(); await practice?.saving?.catch(() => {}); if (practice?.saved) finish(practice); else frameStep(); } }, 'Stop'))].filter(Boolean));
    const progress = (from, to) => (u) => { fill.style.width = `${(from + (to - from) * u) * 100}%`; };
    const watch = (u, canvas) => {
      if (preview.width !== canvas.width) { preview.width = canvas.width; preview.height = canvas.height; preview.parentNode.style.aspectRatio = `${canvas.width} / ${canvas.height}`; }
      preview.getContext('2d').drawImage(canvas, 0, 0);
    };
    try {
      const load = progress(0, 0.2);
      const pose = await loadPose((u) => { load(u); status.textContent = `Loading the coach, first time only (${Math.round(u * 100)}%)`; });
      signal.throwIfAborted();
      await stayAwake();
      status.textContent = `Looking for the ${practice ? w.reps : w.rep}…`;
      const seen = progress(0.2, 0.5);
      const quick = await extract(video, pose, { start, end, fps: Math.min(15, Math.max(10, 90 / (end - start))), crop, pictures: false, signal, onProgress: (u, c) => { seen(u); watch(u, c); } });
      const found = spots(quick.frames);
      const fps = await sourceRate(video);
      signal.throwIfAborted();
      const readAll = async ([from, to], most, read, more = {}) => {
        const clip = await extract(video, pose, { start: from, end: to, fps: Math.min(fps, Math.max(24, most / (to - from))), crop, signal, onProgress: (u, c) => { read(u); watch(u, c); } });
        return [clip, analyze(clip.frames, more)];
      };
      if (practice && (found.length !== 1 || practice.saved)) {
        // The surest comes first in what was found; a practice goes in order.
        const todo = found.filter((t) => t > (practice.last ?? -1) + 0.6).sort((a, b) => a - b).slice(0, MOST - (practice.saved ?? 0));
        for (const [n, t] of todo.entries()) {
          status.textContent = `Reading ${n + 1} of ${todo.length}…`;
          await stayAwake(); // again, as a phone lets go of it when another app was opened
          const [clip, result] = await readAll(around(t, start, end, slow ? 2.2 : 1), 130, progress(0.5 + (0.5 * n) / todo.length, 0.5 + (0.5 * (n + 1)) / todo.length), { near: t, slow: !!slow });
          const at = result.ok && result.times[KEY_MOMENT[move]];
          // Nobody is asked about each one, so it has to look like the real thing, as in front of the camera.
          if (!result.ok || (move !== 'bunting' && !plausible(new Track(clip.frames), result, result.stretch))) continue;
          // Two spots close together can turn out to be the same one.
          if (at < (practice.last ?? -1) + 0.6 * result.stretch) continue;
          practice.last = at;
          await (practice.saving = keep(clip, result, practice));
          signal.throwIfAborted();
        }
        if (practice.saved) return finish(practice);
        if (!found.length) return frameStep(PROBLEMS[analyze(quick.frames, {}).reason] ?? PROBLEMS[`no-${w.rep}`] ?? PROBLEMS['no-swing']);
        // None was clear enough to go by itself: the surest one is shown, to be put right by hand.
      }
      status.textContent = 'Reading it frame by frame…';
      const [clip, result] = await readAll(found.length ? around(found[0], start, end) : [start, end], 420, progress(0.5, 1));
      if (!result.ok) return frameStep(PROBLEMS[result.reason]);
      confirmStep(clip, result);
    } catch (e) {
      if (e.name === 'AbortError' || gone) return;
      if (e.name === 'CoachLostError' && !again) return readStep(start, end, practice, true);
      if (practice?.saved) { console.error(e); toast('It stopped early. This is what was read so far.'); return finish(practice); }
      console.error(e);
      frameStep(e.old ? OLD : e.name === 'CoachLoadError'
        ? 'Your video is fine, but the coach’s body tracking did not load. Check your connection and try again.'
        : 'The video could not be read all the way. Try again, or try a shorter one.');
    } finally { lock?.release?.().catch(() => {}); }
  }

  /** One rep of a whole practice, saved as soon as it has been read. */
  async function keep(clip, result, practice) {
    const packed = await packClip({ kind, side, source: 'upload', clip, result });
    if (!practice.saved) {
      practice.id = newId();
      await put({ id: practice.id, kind: 'session', player: who.id, sport, move, goal: now?.id ?? null, target: 0, created: Date.now() });
    }
    try { await save({ ...packed, player: who.id, session: practice.id, ...(now ? { goal: now.id } : {}) }); } catch (e) {
      if (!practice.saved) await remove(practice.id).catch(() => {}); // no practice without a single rep in it
      throw e;
    }
    practice.saved = (practice.saved ?? 0) + 1;
  }
  const finish = (practice) => { if (!gone) location.hash = `#session-${practice.id}`; };

  const analyze = (frames, more) => w.analyze(frames, { side, slow, ...more });
  const spots = (frames) => w.spots(new Track(frames), side);
  const around = (t, start, end, k = slow === false ? 1 : 2.2) => { // slow motion needs a wider look
    return end - start < 5 ? [start, end] : [Math.max(start, t - 2.2 * k), Math.min(end, t + 0.9 * k)];
  };

  /** Shows the moment the coach found; one tap either way puts it right. */
  function confirmStep(clip, first) {
    let result = first;
    const key = KEY_MOMENT[move];
    const raw = { ...clip, analysis: result };
    const view = new ClipView(raw);
    let i = result.events[key];
    const label = h('p.big-label', {}, '');
    const show = () => {
      view.show(i);
      label.textContent = `${clip.frames[i].t.toFixed(2)} s`;
    };
    const step = (by) => {
      i = Math.min(clip.frames.length - 1, Math.max(0, i + by));
      const next = analyze(clip.frames, { contact: clip.frames[i].t });
      if (next.ok) { result = { ...next, picked: true }; raw.analysis = result; }
      show();
    };
    const spotsHere = spots(clip.frames);
    const others = spotsHere.length > 1 && h('button.plain', { type: 'button', onclick: () => {
      const at = spotsHere.findIndex((t) => Math.abs(t - result.times[key]) < 0.3);
      const next = analyze(clip.frames, { near: spotsHere[(at + 1) % spotsHere.length] });
      if (next.ok) { result = next; raw.analysis = next; i = next.events[key]; show(); }
    } }, `Use another ${w.rep}`);
    const keep = h('button.main', { type: 'button', onclick: async () => {
      keep.disabled = true;
      try { await store(clip, result); } catch (e) { console.error(e); keep.disabled = false; toast('It could not be saved. Your browser may be out of space.'); }
    } }, isGoal ? 'Save as my goal' : 'See what to fix');
    const stage = h('div.stage', {}, view.canvas);
    stage.style.aspectRatio = `${clip.width} / ${clip.height}`;
    stage.style.maxWidth = `calc(56vh * ${clip.width / clip.height})`;
    body.replaceChildren(
      h('h2.question', {}, QUESTIONS[key][0]),
      h('p', {}, QUESTIONS[key][1]),
      stage,
      h('div.stepper', {}, iconButton('prev', 'One frame back', () => step(-1)), label, iconButton('next', 'One frame on', () => step(1))),
      h('p.small', {}, result.slow ? 'Read as slow motion, so timing is not compared.' : ''),
      h('div.row', {}, h('button.plain', { type: 'button', onclick: () => frameStep() }, 'Try again'), others || '', keep));
    show();
  }

  async function store(clip, result) {
    const again = () => { body.querySelector('button.main').disabled = false; };
    let id = newId(), called = name;
    if (old) id = old.id; // swings made for it stay with it
    else if (isGoal) {
      const same = goals.find((g) => goalName(g) === name);
      if (same) {
        const answer = await askWhich(`You already have a goal called ${name.toLowerCase()}`, `Replace it with this video, or keep both? ${w.act}s you made for the old one are compared with the new video if you replace it.`, [['', 'Cancel'], ['both', 'Keep both'], ['replace', 'Replace', 'main']]);
        if (!answer) return again();
        if (answer === 'replace') id = same.id;
        else called = freeName(name, goals);
      }
    }
    const saved = await packClip({ kind, side, source: 'upload', clip, result });
    await save({ ...saved, id, player: who.id, ...(isGoal ? { name: called } : now ? { goal: now.id } : {}) });
    location.hash = isGoal ? '#home' : `#rep-${id}`;
  }

  pickStep();
  return { el, leave };
}

const QUESTIONS = {
  contact: ['Is this contact?', 'If not, use the arrows to find where the bat meets the ball. With no ball, that is where the hands pass the front hip.'],
  hold: ['Is this the bunt?', 'If not, use the arrows to find where the bat is out and still, just before the ball arrives.'],
  release: ['Is this the release?', 'If not, use the arrows to find where the hand passes the hip and the ball comes out.'],
};

/** Trims a clip to the move and adds what the lists need. */
export async function packClip({ kind, side, source, clip, result }) {
  const from = Math.min(...Object.values(result.times)) - 0.25 * result.stretch;
  const to = result.times.finish + 0.35 * result.stretch;
  const frames = clip.frames.filter((f) => f.t >= from && f.t <= to);
  const { events, ...analysis } = result; // frame numbers no longer fit once trimmed
  const key = frames[frameAt({ frames }, result.times[KEY_MOMENT[result.sport]])];
  return { id: newId(), kind, sport: MOVES[result.sport].sport, side, source, created: Date.now(), width: clip.width, height: clip.height, analysis, thumb: await thumb(key.jpeg, key.p).catch((e) => { console.error(e); return null; }), frames };
}

async function thumb(blob, p) {
  const img = await openPicture(blob);
  const c = document.createElement('canvas');
  c.width = c.height = 144;
  // A square around the player.
  let cx = img.width / 2, cy = img.height / 2, s = Math.min(img.width, img.height);
  const seen = p ? [LM.nose, ...POINTS].filter((k) => p[k * 4 + 3] > 0.2) : [];
  if (seen.length) {
    const xs = seen.map((k) => p[k * 4] * img.height), ys = seen.map((k) => p[k * 4 + 1] * img.height);
    cx = (Math.min(...xs) + Math.max(...xs)) / 2; cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    s = Math.min(s, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.25);
  }
  const x = Math.min(img.width - s, Math.max(0, cx - s / 2)), y = Math.min(img.height - s, Math.max(0, cy - s / 2));
  c.getContext('2d').drawImage(img, x, y, s, s, 0, 0, 144, 144);
  img.close();
  return (await toJpeg(c, 0.8)).arrayBuffer();
}

/** Frames per second of a video, measured by playing a moment of it. */
export async function sourceRate(video) {
  if (!video.requestVideoFrameCallback) return 30;
  const times = [];
  await seek(video, Math.min(0.1, video.duration / 4));
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 1500);
    const next = (_, m) => { times.push(m.mediaTime); if (times.length > 16) { clearTimeout(timer); resolve(); } else video.requestVideoFrameCallback(next); };
    video.requestVideoFrameCallback(next);
    video.play().catch(() => { clearTimeout(timer); resolve(); });
  });
  video.pause();
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((d) => d > 0.001).sort((a, b) => a - b);
  if (gaps.length < 5) return 30;
  // The shortest usual gap; longer ones are frames the browser skipped.
  return Math.min(60, Math.max(20, Math.round(1 / gaps[Math.floor(gaps.length * 0.25)])));
}
