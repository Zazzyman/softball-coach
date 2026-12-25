import { choice, fold, h, icon, iconButton, plural, select, toast } from './dom.js';
import { called, checksFor, clips, goalFor, judge, newId, player, players, prefs, put, save, setPrefs, sideFor, update } from '../store.js';
import { loadPose } from '../pose/landmarker.js';
import { PICTURE, quickJpeg } from '../pose/extract.js';
import { Watcher, framing } from '../live/watcher.js';
import { callOut, compare, tell } from '../analysis/compare.js';
import { KEY_MOMENT, checkById } from '../analysis/checks.js';
import { KINDS, MOVES, goalName, moveOf } from '../analysis/moves.js';
import { aimed, spoken, summarize } from '../analysis/practice.js';
import { ClipView, bounds, drawBody, shaped } from './figure.js';
import { OLD, packClip } from './add.js';
import { hush, speak, wake } from '../voice.js';
import { setupPicture } from './art.js';
import { fetchFilm } from './film.js';

const FRAMING = {
  none: ['Step into the picture', null],
  feet: ['Step back until your feet show', 'Step back so I can see your feet.'],
  head: ['Step back until your head shows', 'Step back so I can see your head.'],
  side: ['Move to the middle of the picture', 'Move to the middle.'],
  far: ['Move your phone closer', 'Move the phone a little closer.'],
};

export async function live() {
  let p = prefs();
  const { sport } = p, who = await player(), side = sideFor(sport, who);
  const goal = await goalFor(sport, who), team = await players(), seasoned = (await clips('rep', sport, who)).length > 0;
  let move = goal ? moveOf(goal) : sport, w = MOVES[move], checks = checksFor(move);
  let only = checks.some((c) => c.id === who.focus?.[move]) ? who.focus[move] : null;
  let stream = null, running = false, gone = false, lock = null;
  // One practice: everything recorded until this screen closes.
  const practice = { id: newId(), results: [], saving: [], count: 0, over: false };

  const video = h('video', { playsInline: true, muted: true, autoplay: true });
  video.setAttribute('playsinline', '');
  const over = h('canvas');
  const cue = h('p.cue', { role: 'status' }), detail = h('p.cue-detail');
  const chips = h('div.rep-chips', { 'aria-label': `This session’s ${w.reps}` });
  const tally = h('p.tally');
  const mark = h('b.big-score', { hidden: true });
  const panel = h('div.cue-panel', { hidden: true }, h('div.cue-head', {}, h('div', {}, cue, detail), mark), tally, chips);
  const again = h('div.replay', { hidden: true });
  const rate = h('span.rate');
  const setVoice = (on) => {
    p = setPrefs({ voice: on });
    voiceButton.replaceChildren(icon(on ? 'sound' : 'mute'));
    voiceButton.setAttribute('aria-label', on ? 'Turn the voice off' : 'Turn the voice on');
  };
  const voiceButton = iconButton(p.voice ? 'sound' : 'mute', p.voice ? 'Turn the voice off' : 'Turn the voice on', () => {
    setVoice(!p.voice);
    if (p.voice) wake('Voice on.'); else hush();
  });
  const flipButton = iconButton('flip', 'Use the other camera', async () => {
    p = setPrefs({ camera: p.camera === 'user' ? 'environment' : 'user' });
    if (running) await openCamera().catch(problem);
  });
  const intro = h('div.live-intro');
  const el = h('section.live', {}, h('div.live-view', {}, video, over, again),
    h('header.live-bar', {}, h('button.round', { type: 'button', 'aria-label': 'Finish', onclick: () => finish() }, icon('back')), h('strong', {}, goal ? goalName(goal) : sport === 'hitting' ? 'Hitting' : 'Pitching'), rate, voiceButton, flipButton),
    panel, intro);

  const say = (text) => { if (p.voice) speak(text); };

  function showIntro(message, blocked = false) {
    running = false;
    panel.hidden = true;
    intro.hidden = false;
    const start = h('button.main', { type: 'button', onclick: () => begin(start) }, icon('camera'), 'Turn on the camera');
    const tips = h('ul.tips', {},
      h('li', {}, sport === 'hitting' ? 'Across the plate, facing you' : 'On your throwing-arm side, level with you'),
      h('li', {}, 'Waist high, whole body showing'),
      h('li', {}, 'Only you in the picture'));
    const chosen = () => [only ? checkById[only].label : '', p.count ? `${p.count} ${w.reps}` : ''].filter(Boolean).join(', ');
    const options = fold('Options', chosen() || 'Your coach picks',
      goal && select('focus', 'What to work on', [[null, 'Let the coach pick'], ...checks.map((c) => [c.id, c.label])], only, (id) => { only = id; update(who.id, { focus: { ...who.focus, [move]: id ?? undefined } }); tellChosen(); }),
      choice('count', `How many ${w.reps}?`, [[0, 'Any'], [5, '5'], [10, '10'], [20, '20']], p.count, (n) => { p = setPrefs({ count: n }); tellChosen(); }),
      h('label.check', {}, h('input', { type: 'checkbox', id: 'replay', checked: p.replay, onchange: (e) => { p = setPrefs({ replay: e.target.checked }); } }), h('span', {}, `Show each ${w.rep} again in slow motion`)),
      choice('tracking', 'Camera slow or jumpy? Try fast tracking', [['auto', 'Auto'], ['full', 'Exact'], ['lite', 'Fast']], p.tracking, (v) => { p = setPrefs({ tracking: v, slowPhone: false }); }));
    const tellChosen = () => { options.querySelector('summary span').textContent = chosen() || 'Your coach picks'; };
    const sound = h('div.sound', {}, h('button.plain', { type: 'button', onclick: () => { setVoice(true); wake('This is your coach. Can you hear me from the plate?'); sound.lastElementChild.hidden = false; } }, icon('sound'), 'Test the voice'),
      h('p', { hidden: true }, 'Can’t hear it? Turn silent mode off and the volume up.'));
    intro.replaceChildren(...[
      h('h1', {}, 'Set up your phone'),
      message && h('p.problem', { role: 'alert' }, message, blocked && ' ', blocked && h('a', { href: '#help-camera' }, 'Show me how')),
      setupPicture(sport),
      // Someone who has done this before only needs the picture.
      !seasoned && tips,
      !goal && h('p.note', {}, `No goal video yet, so your ${w.reps} are recorded but not coached.`),
      !goal && sport === 'hitting' && select('kind', 'What are you practicing?', KINDS.hitting.map(([name, m]) => [m, name]), move, (m) => { move = m; w = MOVES[m]; checks = checksFor(m); showIntro(); }),
      // With one phone for several players, it matters whose reps these are.
      team.length > 1 && select('who', 'Who is up?', team.map((x) => [x.id, x.name]), who.id, (id) => { setPrefs({ player: id }); dispatchEvent(new HashChangeEvent('hashchange')); }),
      start, options, sound,
    ].filter(Boolean));
  }

  async function begin(button) {
    button.disabled = true;
    button.textContent = 'Starting…';
    if (p.voice) wake(called(who) ? `Okay, ${called(who)}.` : 'Okay.'); // speech has to start from a tap on phones
    try {
      const model = p.tracking === 'auto' ? (p.slowPhone ? 'lite' : 'full') : p.tracking;
      const ready = loadPose((u) => { if (u < 1) button.textContent = `Loading the coach (${Math.round(u * 100)}%)`; }, model);
      ready.catch(() => {});
      await openCamera();
      const pose = await ready;
      if (gone) return stopCamera();
      await pose.restart();
      intro.hidden = true;
      panel.hidden = false;
      run(pose);
    } catch (e) { problem(e); }
  }

  function problem(e) {
    console.error(e);
    stopCamera();
    if (gone) return;
    const hosted = !!globalThis.claude;
    showIntro(e.name === 'NotAllowedError'
      ? hosted ? 'The camera did not start. If you just chose Allow, try once more. The Claude app cannot use the camera, so there you need to open this page in Safari or Chrome.' : 'The camera is blocked. It has to be allowed before your coach can see you.'
      : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'No camera was found on this device. You can still check a video from the start page.'
        : e.name === 'NotReadableError' ? 'Another app is using the camera. Close it, then try again.'
          : e.old ? OLD : !navigator.mediaDevices ? 'This browser gives no access to the camera. Open the page over https in Safari or Chrome.'
            : e.name === 'CoachLoadError' ? 'The coach’s body tracking did not load. Check your connection and try again.'
              : 'The coach could not start. Try again.', e.name === 'NotAllowedError' && !hosted);
  }

  let opens = 0;
  async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera access');
    stopCamera();
    const mine = opens; // stopping, leaving or another switch makes this one out of date
    let next;
    try {
      next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        // 60 pictures a second where the camera can: less blur on fast hands.
        video: { facingMode: p.camera, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      });
    } catch (e) { if (mine !== opens) return; throw e; }
    if (mine !== opens) return next.getTracks().forEach((t) => t.stop());
    stream = next;
    video.srcObject = stream;
    const front = stream.getVideoTracks()[0].getSettings?.().facingMode === 'user' || p.camera === 'user';
    el.classList.toggle('mirror', front);
    stream.getVideoTracks()[0].addEventListener('ended', () => { if (running) showIntro('The camera stopped. Turn it on again to go on.'); });
    await video.play().catch((e) => { if (mine === opens) throw e; });
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
  }

  // Phones let the screen lock again once the page has been out of sight.
  const seen = async () => {
    if (document.visibilityState !== 'visible' || !running) return;
    if (stream?.getVideoTracks()[0]?.readyState !== 'live') return showIntro('The camera stopped while you were away. Turn it on again to go on.');
    video.play().catch(() => {});
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
  };
  document.addEventListener('visibilitychange', seen);

  /** Plays the last rep once, slowly, over the camera picture. */
  let replaying = 0;
  async function replay(result, frames, size, rings) {
    const mine = ++replaying;
    await Promise.all(frames.map((f) => f.picture));
    const { times } = result, from = times[KEY_MOMENT[result.sport]] - 0.7, to = times.finish + 0.15;
    const clip = { ...size, analysis: result, frames: frames.filter((f) => f.jpeg && f.t >= from && f.t <= to) };
    if (clip.frames.length < 4) return;
    const view = new ClipView(clip, { box: shaped(bounds(clip), clip, Math.max(0.6, el.clientWidth / Math.max(1, over.clientHeight))) });
    await view.ready();
    const stop = () => { if (mine === replaying) again.hidden = true; view.dispose(); };
    if (gone || !running || mine !== replaying) return stop();
    again.replaceChildren(view.canvas, h('span.tag', {}, 'Replay'));
    again.hidden = false;
    let i = 0, due = performance.now();
    const tick = (at) => {
      if (gone || !running || mine !== replaying) return stop();
      while (i < clip.frames.length - 1 && at >= due) { due += ((clip.frames[i + 1].t - clip.frames[i].t) * 1000) / 0.3; i++; }
      view.show(i, { mark: rings });
      if (i === clip.frames.length - 1 && at >= due + 500) return stop();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function stopCamera() {
    opens++;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    lock?.release?.().catch(() => {});
    lock = null;
  }

  /** Ends the practice: says how it went, after what it says to the last rep. */
  async function finish(last = '') {
    if (gone || practice.over) return;
    practice.over = true;
    running = false;
    const { results, count } = practice;
    if (!count) { location.hash = '#home'; return; }
    const names = { one: w.rep, many: w.reps };
    const one = only && aimed(results, only), about = only && checkById[only].label;
    say(`${last} ${!results.length ? `That's ${count} recorded.`
      : !only ? spoken(summarize(results), names)
        : `That's ${plural(count, w.rep, w.reps)}. ${one.seen ? `${about}: right in ${one.good} of ${one.seen}.` : `I could not see your ${about.toLowerCase()} well enough to judge it.`}`}`.trim());
    stopCamera();
    fetchFilm('hit'); // in case there is something to celebrate
    cue.textContent = 'Saving…';
    await Promise.allSettled(practice.saving);
    if (gone) return;
    practice.talking = true; // so that leaving does not cut the voice off
    location.hash = practice.saved ? `#session-${practice.id}` : '#home';
  }

  function run(engine) {
    let pose = engine;
    running = true;
    const watcher = new Watcher({ move, side });
    const stanceChecks = checks.filter((c) => c.phase === 'stance' && (!only || c.id === only));
    const shot = document.createElement('canvas'), ctx = shot.getContext('2d');
    let last = -1, focus = null, holdUntil = 0;
    let trouble = null, troubleSince = 0, troubleSaid = -99;
    let stanceState = 'wait', stanceFault = null, stanceHits = 0, stanceAt = 0, angleTold = false, praised = false;
    const pace = [], work = [];

    const show = (text, more = '', tone = '', score = null) => {
      if (cue.textContent !== text) cue.textContent = text;
      if (detail.textContent !== more) detail.textContent = more;
      panel.dataset.tone = tone;
      mark.hidden = score == null;
      if (score != null) mark.textContent = `${score}%`;
    };
    const idle = () => show(w.ready, !goal ? 'Recording only: no goal video yet' : only ? `Working on: ${checkById[only].label.toLowerCase()}` : '');
    const count = () => { tally.textContent = p.count ? `${practice.count} of ${p.count}` : ''; };
    idle();
    count();

    const next = () => {
      if (!running || gone) return;
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback((now, m) => frame((m.captureTime ?? m.presentationTime ?? now) / 1000));
      else requestAnimationFrame((now) => frame(now / 1000));
    };

    const frame = (t) => {
      if (!running || gone) return;
      if (video.videoWidth && t > last + 0.004 && !rebuilding) {
        try { look(t); } catch (e) {
          if (e.name !== 'CoachLostError' || rebuilt >= 3) return problem(e);
          rebuild();
        }
      }
      next();
    };

    /** The phone took the body tracking away: starts it again and goes on. */
    let rebuilding = false, rebuilt = 0;
    function rebuild() {
      rebuilding = true;
      rebuilt++;
      show('One moment', 'The body tracking is starting again.');
      loadPose(() => {}, pose.model).then(async (fresh) => {
        await fresh.restart();
        if (!running || gone) return;
        pose = fresh;
        watcher.frames.length = 0;
        rebuilding = false;
        idle();
      }).catch(problem);
    }

    /** Swaps in the faster tracking when this phone cannot keep up. */
    function lighten() {
      if (p.tracking !== 'auto' || pose.model === 'lite' || p.slowPhone) return;
      p = setPrefs({ slowPhone: true });
      loadPose(() => {}, 'lite').then(async (lite) => {
        await lite.restart();
        if (!running || gone) return;
        pose = lite;
        focus = null; // the two kinds of tracking judge differently
        watcher.frames.length = 0;
        pace.length = work.length = 0;
        toast('Switched to faster tracking for this phone.');
      }).catch((e) => console.error(e));
    }

    function look(t) {
      const k = Math.min(1, PICTURE / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.round(video.videoWidth * k), height = Math.round(video.videoHeight * k);
      if (shot.width !== width || shot.height !== height) {
        shot.width = width; shot.height = height; over.width = width; over.height = height;
        watcher.frames.length = 0;
      }
      const began = performance.now();
      ctx.drawImage(video, 0, 0, width, height);
      const { p: points, w: world } = pose.detect(shot, t);
      const f = { t, p: points, w: world, jpeg: null };
      f.picture = quickJpeg(shot).then((b) => { f.jpeg = b; });
      if (last > 0) { pace.push(t - last); if (pace.length > 40) pace.shift(); }
      last = t;

      const o = over.getContext('2d');
      o.drawImage(shot, 0, 0); // the very picture that was read, so lines and body line up
      drawBody(o, points, ({ x, y }) => [x * height, y * height], { width: Math.max(2, height / 160), mark: stanceState === 'fix' ? checkById[stanceFault.id].joints : [] });

      const rep = watcher.push(f);
      if (rep) onRep(rep, t);
      else if (t - stanceAt > 0.2) { stanceAt = t; check(points, t, width / height); }
      // Counts the time spent here, not the camera's own pace, which drops in the dark.
      work.push(performance.now() - began);
      if (work.length === 24) {
        const usual = work.sort((a, b) => a - b)[12];
        work.length = 0;
        if (usual > 40) lighten();
      }
      if (pace.length === 40) {
        const fps = Math.round(pace.length / pace.reduce((a, b) => a + b, 0));
        rate.textContent = fps < 15 ? `Too slow for fast ${w.reps}` : '';
        rate.classList.toggle('warn', fps < 15);
      }
    }

    function check(points, t, aspect) {
      if (t < holdUntil) return;
      const now = framing(points, aspect);
      if (now !== trouble) { trouble = now; troubleSince = t; }
      if (trouble) {
        if (t - troubleSince < 1) return;
        const [text, voice] = FRAMING[trouble];
        show(text, '', 'warn');
        if (voice && t - troubleSaid > 9) { troubleSaid = t; say(voice); }
        return;
      }
      if (panel.dataset.tone === 'warn') idle();
      if (!goal) return;
      const s = watcher.stance();
      if (!s) { stanceHits = 0; return; }
      if (++stanceHits < 3) return;
      const r = compare({ sport: move, lite: pose.model === 'lite', ...s }, goal.analysis, stanceChecks);
      if (r.viewOff && !angleTold) {
        angleTold = true;
        const basic = goal.analysis.basic;
        show(basic ? 'Your phone is not straight across from you' : 'Your phone is at a different angle than your goal video', basic ? 'Move it level with you, or some checks will be skipped.' : 'Turn it to match, or some checks will be skipped.', 'warn');
        say(basic ? 'Your phone is not straight across from you.' : 'Your phone is at a different angle than your goal video.');
        holdUntil = t + 4;
        return;
      }
      if (!stanceChecks.length) return;
      const act = w.act.toLowerCase();
      if (stanceState === 'fix' && !r.faults.some((f) => f.id === stanceFault.id && f.side === stanceFault.side)) {
        stanceState = 'done';
        show(`That’s it. Now ${act}`, '', 'good'); say(`That's it. Now ${act}.`);
      } else if (stanceState === 'wait') {
        const [top] = r.faults;
        if (top) {
          stanceState = 'fix'; stanceFault = top;
          show(tell(top).cue, tell(top).title); say(tell(top).cue);
        } else if (r.matches.length) {
          stanceState = 'done';
          show('Good stance', '', 'good');
          if (!praised) say(called(who) ? `Good stance, ${called(who)}.` : 'Good stance.');
          praised = true;
        }
      }
    }

    async function onRep({ rep, frames }, t) {
      const n = ++practice.count, result = pose.model === 'lite' ? { ...rep, lite: true } : rep;
      const end = p.count > 0 && n >= p.count;
      stanceState = 'wait'; stanceFault = null; stanceHits = 0;
      holdUntil = t + 5;
      let score = null, words = '', rings = [];
      if (goal) {
        const judged = judge({ analysis: result }, goal);
        const call = callOut(judged, focus, only);
        practice.results.push(judged);
        focus = call.focus;
        score = judged.score;
        if (call.fault) rings = tell(call.fault).joints;
        words = call.say;
        if (!end) say(words);
        show(call.say, call.fault ? tell(call.fault).title : '', call.tone === 'fix' ? '' : 'good', score);
      } else {
        if (!end) say('Got it.');
        show(`${w.act} ${n} recorded`, 'Open it to make it your goal.', 'good');
      }
      count();
      const chip = h('span.chip', {}, score == null ? `${n}` : `${score}%`);
      chips.prepend(chip);
      const size = { width: shot.width, height: shot.height };
      if (p.replay && !end) replay(result, frames, size, rings).catch((e) => console.error(e));
      const keep = keepRep(result, frames, size).then((id) => {
        chip.replaceWith(h('a.chip', { href: `#rep-${id}`, 'aria-label': `Review ${w.rep} ${n}` }, chip.textContent));
      }, (e) => { console.error(e); toast(`${w.act} ${n} could not be saved. This device may be out of space.`); });
      practice.saving.push(keep);
      if (end) { running = false; setTimeout(() => finish(words), 600); }
    }

    next();
  }

  async function keepRep(result, frames, size) {
    await Promise.all(frames.map((f) => f.picture));
    const good = frames.filter((f) => f.jpeg).map(({ t, p: a, w: b, jpeg }) => ({ t, p: a, w: b, jpeg }));
    if (!practice.saved) {
      practice.saved = true;
      await put({ id: practice.id, kind: 'session', player: who.id, sport, move, goal: goal?.id ?? null, target: p.count, ...(only ? { only } : {}), created: Date.now() });
    }
    const clip = await packClip({ kind: 'rep', side, source: 'live', clip: { ...size, frames: good }, result });
    await save({ ...clip, player: who.id, session: practice.id, ...(goal ? { goal: goal.id } : {}) });
    return clip.id;
  }

  showIntro();
  return { el, dark: true, leave: () => { gone = true; running = false; document.removeEventListener('visibilitychange', seen); stopCamera(); if (!practice.talking) hush(); } };
}
