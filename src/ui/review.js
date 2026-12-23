import { ask, askWhich, h, icon, iconButton, menu, toast, topBar, when } from './dom.js';
import { batChecks, clips, goalFor, goalOf, goalsLike, judge, load, newId, player, players, prefs, remove, save, setPrefs, update } from '../store.js';
import { compare, tell } from '../analysis/compare.js';
import { BAT, KEY_MOMENT, PHASES, checkById } from '../analysis/checks.js';
import { KINDS, MOVES, freeName, goalName, moveOf } from '../analysis/moves.js';
import { ClipView, bounds, fitBody, frameAt, matchTime, shaped } from './figure.js';
import { shareRep } from './share.js';

const SKIPPED = { hidden: 'part of the body was hidden', angle: 'the camera angles are too different' };

export async function review(id) {
  const clip = await load(id);
  if (!clip) return { el: h('section.page', {}, topBar('This one is gone'), h('p', {}, 'It may have been deleted, or saved in another browser.'), h('a.button.main', { href: '#home' }, 'Back to start')) };
  const move = moveOf(clip), w = MOVES[move], key = KEY_MOMENT[move], phases = PHASES[move];
  const who = (await players()).find((p) => p.id === clip.player) ?? await player();
  const [all, active] = await Promise.all([clips('goal', clip.sport, who), goalFor(clip.sport, who)]);
  const options = goalsLike(clip, all), chosen = goalOf(clip, all, active);
  const goal = chosen && await load(chosen.id);
  const back = clip.session ? `#session-${clip.session}` : '#home', stop = new AbortController();
  let ghost = prefs().ghost && !!goal, path = prefs().path, playing = false, now = clip.analysis.times[key], mark = [], raf = 0;
  const speed = 0.25;

  const shape = 0.8;
  const mine = new ClipView(clip, { box: shaped(bounds(clip), clip, shape) });
  // The goal faces the same way as the player, even if one is left-handed.
  const theirs = goal && new ClipView(goal, { box: shaped(bounds(goal), goal, shape), flip: goal.analysis.dir !== clip.analysis.dir });
  mine.canvas.setAttribute('role', 'img'); mine.canvas.setAttribute('aria-label', `Your ${w.rep}`);
  theirs?.canvas.setAttribute('role', 'img'); theirs?.canvas.setAttribute('aria-label', 'Your goal');

  const first = clip.frames[0].t, last = clip.frames.at(-1).t;
  const scrub = h('input.seam', { type: 'range', id: 'scrub', min: '0', max: String(clip.frames.length - 1), step: '1', 'aria-label': 'Frame', oninput: () => { pause(); now = clip.frames[+scrub.value].t; paint(); } });
  const playButton = h('button.round.play', { type: 'button', 'aria-label': 'Play', onclick: () => (playing ? pause() : play()) }, icon('play'));
  const phaseButtons = phases.map(([k, name]) => h('button', { type: 'button', onclick: () => { pause(); jump(k); } }, name));

  function paint() {
    const i = frameAt(clip, now);
    scrub.value = String(i);
    let body = null;
    if (goal) {
      const j = frameAt(goal, matchTime(clip.analysis, goal.analysis, now));
      theirs.show(j, { mark, path: path ? batPath(goal) : null });
      if (ghost) body = fitBody(goal.frames[j].p, goal, clip.frames[i].p, clip);
    }
    mine.show(i, { mark, ghost: body, path: path ? batPath(clip) : null });
    const { times } = clip.analysis;
    phases.forEach(([k], n) => phaseButtons[n].setAttribute('aria-pressed', String(Math.abs(times[k] - clip.frames[i].t) < 0.017)));
  }
  function jump(phase, joints = mark) {
    mark = joints;
    now = clip.analysis.times[phase] ?? clip.analysis.times[key];
    paint();
  }
  function pause() { playing = false; cancelAnimationFrame(raf); playButton.replaceChildren(icon('play')); playButton.setAttribute('aria-label', 'Play'); }
  function play() {
    playing = true;
    playButton.replaceChildren(icon('pause')); playButton.setAttribute('aria-label', 'Pause');
    if (now >= last - 0.02) now = first;
    let was = performance.now();
    const tick = (at) => {
      if (!playing) return;
      now += ((at - was) / 1000) * speed * clip.analysis.stretch;
      was = at;
      if (now > last) now = first;
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  const step = (by) => { pause(); now = clip.frames[Math.min(clip.frames.length - 1, Math.max(0, +scrub.value + by))].t; paint(); };

  // --- what to fix -----------------------------------------------------------

  const showMe = (t) => h('button.plain', { type: 'button', onclick: () => { pause(); jump(t.phase, t.joints); el.querySelector('.views').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 'Show me');
  const figures = (t, pairs) => h('dl.numbers', {}, pairs.map(([label, v]) => { const [big, small] = t.say(v); return h('div', {}, h('dt', {}, label), h('dd', {}, h('b', {}, big), ` ${small}`)); }));
  const article = (f, flag) => {
    const t = tell(f);
    return h('article', {}, flag && h('span.flag', {}, 'Fix this first'), h('h2', {}, t.title), figures(t, [['You', f.mine], ['Goal', f.goal]]),
      h('p', {}, t.why), h('p.drill', {}, h('strong', {}, 'Try this: '), t.fix), showMe(t));
  };

  const notes = h('div.notes'), scoreBox = h('div.verdict'), batBox = h('div.notes.bat-notes');
  let result = null;
  function refresh() {
    result = goal ? judge(clip, goal) : null;
    scoreBox.replaceChildren(...(result?.score != null ? [h('b', {}, `${result.score}%`), h('span', {}, `match with ${options.length > 1 ? 'this' : 'your'} goal`)] : []));
    if (!goal) {
      notes.replaceChildren(h('section', {}, h('h2', {}, `No ${w.rep} goal to compare with yet`), h('p', {}, `If this is the ${w.rep} you want to repeat, make it your goal. Or add a video of someone else.`),
        h('a.button.plain', { href: '#goal' }, 'Add a goal video')));
      return;
    }
    const parts = [], { faults, matches, skipped } = result;
    if (result.viewOff) parts.push(h('p.problem', {}, `This was filmed from a different angle than your goal (about ${Math.round(result.viewGap)}° apart), so some checks are left out.`));
    if (faults.length) parts.push(...faults.slice(0, 5).map((f, n) => article(f, n === 0)));
    else if (matches.length) parts.push(h('section', {}, h('h2', {}, 'This one matched your goal'), h('p', {}, 'Nothing was far enough off to call out. Do it again.')));
    else parts.push(h('section', {}, h('h2', {}, 'Nothing could be compared'), h('p', {}, 'Either too little of the body showed, or the checks are turned off in the coach’s settings.')));
    const rest = faults.slice(5);
    if (rest.length) parts.push(h('section', {}, h('h3', {}, 'Also a little off'), h('p', {}, `${rest.map((f) => tell(f).title).join('. ')}. Leave these until the ones above feel right.`)));
    if (matches.length) parts.push(h('section', {}, h('h3', {}, 'What matched'), h('ul.matched', {}, matches.map((m) => h('li', {}, m.check.label)))));
    if (skipped.length) {
      const why = [...new Set(skipped.map((s) => s.reason))];
      parts.push(h('section', {}, h('h3', {}, 'Not judged this time'), ...why.map((r) => h('p', {}, `${skipped.filter((s) => s.reason === r).map((s) => s.check.label).join(', ')}: ${SKIPPED[r]}.`))));
    }
    if (clip.analysis.lite || goal.analysis.lite) parts.push(h('p.small', {}, 'This was read with the fast tracking, which is less exact, so only clear mistakes are listed.'));
    notes.replaceChildren(...parts);
  }

  // --- bat and ball ----------------------------------------------------------

  function showBat(status) {
    const wrap = (...content) => batBox.replaceChildren(h('section.bat-head', {}, h('h2', {}, 'Bat and ball'), ...content));
    if (status) return wrap(h('p', { role: 'status' }, status));
    const m = clip.bat?.metrics ?? {}, g = goal?.bat?.metrics ?? {}, checks = batChecks();
    const seen = checks.filter((c) => m[c.id]);
    if (!seen.length) return wrap(h('p', {}, clip.bat?.tips.filter(Boolean).length > 5
      ? 'The bat showed in parts of the swing, but not clearly enough around contact to judge it.'
      : 'The bat was not clear enough to follow. A plain background, good light and filming a little closer all help.'));
    const as = (c, metrics) => ({ sport: move, fps: c.analysis.fps, view: c.analysis.view, metrics });
    const r = goal ? compare(as(clip, m), as(goal, g), checks) : null, judged = new Set([...(r?.faults ?? []), ...(r?.matches ?? [])].map((x) => x.id));
    const alone = seen.filter((c) => !judged.has(c.id));
    batBox.replaceChildren(h('section.bat-head', {}, h('h2', {}, 'Bat and ball'),
      h('p.small', {}, `A rough guide, read from the picture. It does not count toward your match.${clip.bat.clear ? ' If the blue line is not on the bat, ignore this part.' : ' The bat was not clear all the way through this swing, so its path is left out.'}`)),
    ...(r?.faults ?? []).map((f) => article(f)),
    ...(r?.matches.length ? [h('section', {}, h('h3', {}, 'What matched'), h('ul.matched', {}, r.matches.map((x) => h('li', {}, x.check.label))))] : []),
    ...(alone.length ? [h('section', {}, h('h3', {}, goal ? 'Not clear in your goal video' : 'What it saw'), figures2(alone, m))] : []));
  }
  const figures2 = (checks, m) => h('dl.numbers', {}, checks.map((c) => { const [big, small] = c.say(m[c.id].value); return h('div', {}, h('dt', {}, c.label), h('dd', {}, h('b', {}, big), ` ${small}`)); }));

  /** Reads the bat in whichever of the two clips it has not been read yet. */
  async function lookForBat() {
    if (!w.bat || BAT.every((c) => !batChecks().some((b) => b.id === c.id))) return;
    const todo = [clip, goal].filter((c) => c && c.bat?.v !== 1);
    if (todo.length) {
      showBat('Looking for the bat and ball…');
      try {
        const { readBat } = await import('../pose/objects.js');
        for (const c of todo) {
          const { analysis, bat } = await readBat(c, { signal: stop.signal, onProgress: (u) => { if (c === clip) showBat(`Looking for the bat and ball… ${Math.round(u * 100)}%`); } });
          const moved = Math.abs(analysis.times[key] - c.analysis.times[key]) > 0.001;
          Object.assign(c, { analysis, bat });
          await update(c.id, { analysis, bat });
          if (moved) refresh();
        }
      } catch (e) {
        if (stop.signal.aborted) return;
        console.error(e);
        return showBat('The bat and ball could not be read this time. Open this again to retry.');
      }
    }
    showBat();
    if (!playing) paint();
  }

  // --- the page --------------------------------------------------------------

  const starred = { on: !!clip.starred };
  const star = iconButton('star', starred.on ? 'Remove star' : 'Star this one', async () => {
    starred.on = !starred.on;
    star.classList.toggle('on', starred.on);
    star.setAttribute('aria-label', starred.on ? 'Remove star' : 'Star this one');
    await update(id, { starred: starred.on });
  });
  star.classList.toggle('on', starred.on);
  const toggle = (name, label, on, set) => h('label', {}, h('input', { type: 'checkbox', id: name, checked: on, onchange: (e) => { set(e.target.checked); setPrefs({ [name]: e.target.checked }); paint(); } }), h('span', {}, label));
  const named = { contact: 'contact', hold: 'the bunt', release: 'release' }[key];

  const el = h('section.page.review', {},
    topBar(`${w.act}, ${when(clip.created)}`, back,
      iconButton('share', 'Send this to someone', () => { pause(); shareRep({ clip, goal, result, who, mine, theirs }); }), star,
      iconButton('trash', 'Delete', async () => {
        if (!(await ask(`Delete this ${w.rep}?`, 'It cannot be brought back.', 'Delete'))) return;
        await remove(id); location.hash = back;
      })),
    options.length > 1 && h('label.select', { for: 'against' }, h('span', {}, 'Compare with'), menu('against', options.map((g) => [g.id, goalName(g)]), chosen.id, async (g) => { await update(id, { goal: g }); dispatchEvent(new HashChangeEvent('hashchange')); })),
    h('div.views', { class: goal ? 'views' : 'views one' },
      h('figure', {}, mine.canvas, h('figcaption', {}, 'You')),
      goal && h('figure', {}, theirs.canvas, h('figcaption', {}, 'Goal'))),
    h('div.phases', { role: 'group', 'aria-label': 'Key moments' }, phaseButtons),
    h('div.transport', {}, iconButton('prev', 'One frame back', () => step(-1)), playButton, iconButton('next', 'One frame on', () => step(1)), scrub),
    h('div.toggles', {},
      goal && toggle('ghost', 'Goal outline on you', ghost, (v) => { ghost = v; }),
      w.bat && toggle('path', 'Bat path', path, (v) => { path = v; }),
      h('button.link', { type: 'button', onclick: async () => {
        pause();
        const next = w.analyze(clip.frames, { side: clip.side, contact: now, slow: clip.analysis.slow });
        if (!next.ok) return toast(`That frame does not fit the ${w.rep}. Move closer to ${w.step}.`);
        const { events, ...analysis } = { ...next, picked: true, ...(clip.analysis.lite ? { lite: true } : {}) };
        clip.analysis = analysis;
        clip.bat = null;
        await update(id, { analysis, bat: null });
        refresh(); paint(); lookForBat();
        toast(`${named[0].toUpperCase()}${named.slice(1)} moved to this frame.`);
      } }, `Set ${named} to this frame`)),
    goal && scoreBox, notes, w.bat && batBox,
    h('div.row', {}, h('button.plain', { type: 'button', onclick: async () => {
      const name0 = chosen ? goalName(chosen) : KINDS[clip.sport].find(([, m]) => m === move)[0];
      const answer = chosen ? await askWhich(`Use this ${w.rep} as your goal?`, `It can take the place of your “${name0}” goal, or be a goal of its own next to it.`, [['', 'Cancel'], ['both', 'Keep both'], ['replace', 'Replace', 'main']]) : 'both';
      if (!answer) return;
      const { starred: _, goal: __, session: ___, name, ...copy } = clip;
      await save({ ...copy, id: answer === 'replace' ? chosen.id : newId(), kind: 'goal', name: answer === 'replace' ? name0 : freeName(name0, all), created: Date.now() });
      location.hash = '#home';
    } }, 'Make this my goal'), h('a.button.main', { href: '#live' }, 'Go again')));

  const keys = (e) => {
    if (e.target.matches?.('input, button, select') || document.querySelector('dialog')) return;
    if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === ' ') { e.preventDefault(); if (playing) pause(); else play(); }
  };
  addEventListener('keydown', keys);
  refresh();
  paint();
  mine.ready().catch(() => {});
  theirs?.ready().catch(() => {});
  return {
    el, shown: () => lookForBat(),
    leave: () => { stop.abort(); pause(); removeEventListener('keydown', keys); mine.dispose(); theirs?.dispose(); },
  };
}

/** The part of a clip in which the bat is worth drawing. */
export function batPath(clip) {
  if (!clip.bat || !(clip.bat.clear || clip.bat.ball)) return null;
  const { times: t, stretch } = clip.analysis;
  return { bat: clip.bat, from: frameAt(clip, t.launch - 0.1 * stretch), to: frameAt(clip, t.contact + 0.1 * stretch) };
}
