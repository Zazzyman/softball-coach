import { ask, askWhich, dial, fold, h, icon, iconButton, menu, numbers, plural, row, toast, topBar, when } from './dom.js';
import { batChecks, clips, goalFor, goalOf, goalsLike, judge, load, newId, player, players, prefs, remove, save, setPrefs, update } from '../store.js';
import { compare, tell } from '../analysis/compare.js';
import { BAT, KEY_MOMENT } from '../analysis/checks.js';
import { KINDS, MOVES, freeName, goalName, moveOf } from '../analysis/moves.js';
import { ClipView, bounds, fitBody, frameAt, matchTime, shaped } from './figure.js';
import { controls } from './play.js';
import { earlier } from './then.js';
import { shareRep } from './share.js';
import { empty } from './art.js';
import { board, drawInk } from './ink.js';

const SKIPPED = { hidden: 'part of the body was hidden', angle: 'the camera angles are too different' };

export async function review(id) {
  const clip = await load(id);
  if (!clip) return { el: h('section.page', {}, topBar('Video'), empty('This one is gone', 'It was deleted, or saved in another browser.', '#home', 'Back to start')) };
  const move = moveOf(clip), w = MOVES[move], key = KEY_MOMENT[move];
  const who = (await players()).find((p) => p.id === clip.player) ?? await player();
  const [all, active] = await Promise.all([clips('goal', clip.sport, who), goalFor(clip.sport, who)]);
  const options = goalsLike(clip, all), chosen = goalOf(clip, all, active);
  const goal = chosen && await load(chosen.id), older = await earlier(clip, who);
  const back = clip.session ? `#session-${clip.session}` : '#home';
  let ghost = prefs().ghost && !!goal, path = prefs().path, drawn = clip.drawn ?? [];

  const shape = 0.8;
  const mine = new ClipView(clip, { box: shaped(bounds(clip), clip, shape) });
  // The goal faces the same way as the player, even if one is left-handed.
  const theirs = goal && new ClipView(goal, { box: shaped(bounds(goal), goal, shape), flip: goal.analysis.dir !== clip.analysis.dir });
  mine.canvas.setAttribute('role', 'img'); mine.canvas.setAttribute('aria-label', `Your ${w.rep}`);
  theirs?.canvas.setAttribute('role', 'img'); theirs?.canvas.setAttribute('aria-label', 'Your goal');

  const play = controls(clip, (i, mark) => {
    let body = null;
    if (goal) {
      const j = frameAt(goal, matchTime(clip.analysis, goal.analysis, clip.frames[i].t));
      theirs.show(j, { mark, path: path ? batPath(goal) : null });
      if (ghost) body = fitBody(goal.frames[j].p, goal, clip.frames[i].p, clip);
    }
    const ink = drawn.find((d) => d.t === clip.frames[i].t);
    mine.show(i, { mark, ghost: body, path: path ? batPath(clip) : null, over: ink && ((ctx, px, width) => drawInk(ctx, ink.lines, px, width)) });
  });
  const { pause, jump, draw: paint } = play;

  const drawings = h('div.drawings'), choices = h('div.choices', { hidden: true });
  const more = h('button.plain', { type: 'button', 'aria-expanded': 'false', onclick: () => { choices.hidden = !choices.hidden; more.setAttribute('aria-expanded', String(!choices.hidden)); } }, icon('more'), 'Options');
  const showDrawings = () => drawings.replaceChildren(
    h('button.plain', { type: 'button', onclick: async () => {
      pause();
      const i = frameAt(clip, play.now), { t } = clip.frames[i], name = `${who.name === 'Me' ? 'My' : `${who.name}’s`} ${w.rep}, ${when(clip.created)}`;
      const lines = await board({ clip, box: mine.box, i, lines: drawn.find((d) => d.t === t)?.lines, name: name.replaceAll('’', ''), title: name });
      if (!lines) return;
      drawn = [...drawn.filter((d) => d.t !== t), ...(lines.length ? [{ t, lines }] : [])].sort((a, b) => a.t - b.t).slice(0, 12);
      clip.drawn = drawn;
      await update(id, { drawn: drawn.length ? drawn : undefined });
      showDrawings();
      play.to(t);
    } }, icon('pen'), 'Draw'), more,
    ...drawn.map((d, n) => h('button.link', { type: 'button', onclick: () => play.to(d.t) }, drawn.length > 1 ? `Drawing ${n + 1}` : 'Your drawing')));
  showDrawings();

  // --- what to fix -----------------------------------------------------------

  const showMe = (t) => h('button.plain', { type: 'button', onclick: () => { pause(); jump(t.phase, t.joints); el.querySelector('.views').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 'Show me');
  const about = (f, t) => [numbers(t.say, [['You', f.mine], ['Goal', f.goal]]), h('p', {}, t.why), h('p.drill', {}, h('strong', {}, 'Try this: '), t.fix), showMe(t)];
  // One thing at a time: the first stands open, the others wait folded below it.
  const first = (f) => { const t = tell(f); return h('article', {}, h('span.flag', {}, 'Fix this first'), h('h2', {}, t.title), about(f, t)); };
  const later = (f) => { const t = tell(f); return fold(t.title, null, about(f, t)); };
  const matched = (list) => h('ul.matched', {}, list.map((m) => h('li', {}, m.check.label)));

  const notes = h('div.notes'), scoreBox = h('div.verdict.card'), batBox = h('div.notes.bat-notes', { role: 'status' });
  let result = null;
  function refresh() {
    result = goal ? judge(clip, goal) : null;
    scoreBox.replaceChildren(...(result?.score != null ? [dial(result.score), h('div', {}, h('h2', {}, `Match with ${options.length > 1 ? 'this' : 'your'} goal`),
      h('p', {}, result.faults.length ? `${plural(result.faults.length, 'thing')} to fix` : 'Nothing to fix'))] : []));
    scoreBox.hidden = result?.score == null;
    if (!goal) {
      notes.replaceChildren(h('section', {}, h('h2', {}, `No ${w.rep} goal to compare with yet`), h('p', {}, `Add a video of a ${w.rep} you like, or make this one your goal.`),
        h('a.button.main', { href: '#goal' }, 'Add my goal video')));
      return;
    }
    const parts = [], { faults, matches, skipped } = result;
    if (result.viewOff) parts.push(h('p.problem', {}, 'This was filmed from a different angle than your goal, so some checks are left out.'));
    if (faults.length) parts.push(first(faults[0]), ...faults.slice(1, 5).map(later));
    else if (matches.length) parts.push(h('section', {}, h('h2', {}, 'This one matched your goal'), h('p', {}, 'Do it again just like that.')));
    else parts.push(h('section', {}, h('h2', {}, 'Nothing could be compared'), h('p', {}, 'Either too little of the body showed, or the checks are turned off in the coach’s settings.')));
    const rest = faults.slice(5), why = [...new Set(skipped.map((x) => x.reason))];
    if (rest.length) parts.push(fold('Also a little off', String(rest.length), h('p', {}, 'Leave these until the ones above feel right.'), matched(rest.map((f) => ({ check: { label: tell(f).title } })))));
    if (matches.length) parts.push(fold('What matched', String(matches.length), matched(matches)));
    if (skipped.length) parts.push(fold('Not judged this time', String(skipped.length), why.map((r) => h('p', {}, `${skipped.filter((x) => x.reason === r).map((x) => x.check.label).join(', ')}: ${SKIPPED[r]}.`))));
    if (clip.analysis.lite || goal.analysis.lite) parts.push(h('p.small', {}, 'Read with the fast tracking, so only clear mistakes are listed.'));
    else if (goal.analysis.basic) parts.push(h('p.small', {}, `Compared with the app’s basic ${w.rep}, so only clear differences are listed.`));
    notes.replaceChildren(...parts);
  }

  // --- bat and ball ----------------------------------------------------------

  function showBat(status) {
    // It keeps the state it is in, open or closed, while the reading goes on.
    const show = (note, ...content) => {
      const next = fold('Bat and ball', note, ...content);
      next.open = !!batBox.firstElementChild?.open;
      batBox.replaceChildren(next);
    };
    if (status) return show(status[0], h('p', {}, status[1]));
    const m = clip.bat?.metrics ?? {}, g = goal?.bat?.metrics ?? {}, checks = batChecks();
    const seen = checks.filter((c) => m[c.id]);
    if (!seen.length) return show('Not clear', h('p', {}, 'The bat did not show clearly enough. A plain background, good light and filming a little closer all help.'));
    const as = (c, metrics) => ({ sport: move, fps: c.analysis.fps, view: c.analysis.view, metrics });
    const r = goal ? compare(as(clip, m), as(goal, g), checks) : null, judged = new Set([...(r?.faults ?? []), ...(r?.matches ?? [])].map((x) => x.id));
    const alone = seen.filter((c) => !judged.has(c.id)), off = r?.faults ?? [];
    show(off.length ? `${off.length} to fix` : r?.matches.length ? 'Matched' : '',
      h('p.small', {}, `A rough guide. It does not count toward your match.${clip.bat.clear ? ' If the blue line is not on the bat, skip this part.' : ''}`),
      off.map((f) => { const t = tell(f); return h('article', {}, h('h3', {}, t.title), about(f, t)); }),
      r?.matches.length > 0 && [h('h3', {}, 'What matched'), matched(r.matches)],
      alone.length > 0 && [h('h3', {}, goal ? 'Not clear in your goal video' : 'What it saw'), h('dl.numbers', {}, alone.map((c) => { const [big, small] = c.say(m[c.id].value); return h('div', {}, h('dt', {}, c.label), h('dd', {}, h('b', {}, big), ` ${small}`)); }))]);
  }

  /** Reads the bat in whichever of the two clips it has not been read yet. A newer call takes over from one still going. */
  let reading = null;
  async function lookForBat() {
    reading?.abort();
    const { signal } = reading = new AbortController();
    if (!w.bat || BAT.every((c) => !batChecks().some((b) => b.id === c.id))) return;
    const todo = [clip, goal].filter((c) => c && c.bat?.v !== 1);
    if (todo.length) {
      showBat(['Looking…', 'Your coach is looking for the bat and ball.']);
      try {
        const { readBat } = await import('../pose/objects.js');
        for (const c of todo) {
          const { analysis, bat } = await readBat(c, { signal, onProgress: (u) => { if (c === clip && !signal.aborted) showBat([`Looking… ${Math.round(u * 100)}%`, 'Your coach is looking for the bat and ball.']); } });
          if (signal.aborted) return; // contact was moved meanwhile, or the page was left
          const moved = Math.abs(analysis.times[key] - c.analysis.times[key]) > 0.001;
          Object.assign(c, { analysis, bat });
          await update(c.id, { analysis, bat });
          if (moved) refresh();
        }
      } catch (e) {
        if (signal.aborted) return;
        console.error(e);
        return showBat(['Not read', 'That did not work this time. Open this again to retry.']);
      }
    }
    showBat();
    if (!play.playing) paint();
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

  const setMoment = async () => {
    pause();
    const next = w.analyze(clip.frames, { side: clip.side, contact: play.now, slow: clip.analysis.slow });
    if (!next.ok) return toast(`That frame does not fit the ${w.rep}. Move closer to ${w.step}.`);
    const { events, ...analysis } = { ...next, picked: true, ...(clip.analysis.lite ? { lite: true } : {}) };
    clip.analysis = analysis;
    clip.bat = null;
    await update(id, { analysis, bat: null });
    refresh(); paint(); lookForBat();
    toast(`${named[0].toUpperCase()}${named.slice(1)} moved to this frame.`);
  };
  let making = false;
  const makeGoal = async () => {
    if (making) return; // a second tap, while the first is being saved or the next page is on its way
    making = true;
    try { making = await copyGoal(); } catch (e) { console.error(e); making = false; toast('That could not be saved. This device may be out of space.'); }
  };
  const copyGoal = async () => {
    const name0 = chosen ? goalName(chosen) : KINDS[clip.sport].find(([, m]) => m === move)[0];
    const answer = chosen ? await askWhich(`Use this ${w.rep} as your goal?`, `Replace your “${name0}” goal, or keep both?`, [['', 'Cancel'], ['both', 'Keep both'], ['replace', 'Replace', 'main']]) : 'both';
    if (!answer) return false;
    const { starred: _, goal: __, session: ___, note: ____, drawn: _____, name, ...copy } = clip;
    await save({ ...copy, id: answer === 'replace' ? chosen.id : newId(), kind: 'goal', name: answer === 'replace' ? name0 : freeName(name0, all), created: Date.now() });
    location.hash = '#home';
    return true;
  };
  const drop = async () => {
    if (!(await ask(`Delete this ${w.rep}?`, 'It cannot be brought back.', 'Delete'))) return;
    await remove(id); location.hash = back;
  };
  choices.append(...[
    options.length > 1 && h('label.select', { for: 'against' }, h('span', {}, 'Compare with'), menu('against', options.map((g) => [g.id, goalName(g)]), chosen.id, async (g) => { await update(id, { goal: g }); dispatchEvent(new HashChangeEvent('hashchange')); })),
    goal && toggle('ghost', 'Goal outline on you', ghost, (v) => { ghost = v; }),
    w.bat && toggle('path', 'Bat path', path, (v) => { path = v; }),
    h('button.link', { type: 'button', onclick: setMoment }, `Set ${named} to this frame`)].filter(Boolean));

  const el = h('section.page.review', {},
    topBar(`${w.act}, ${when(clip.created)}`, back, iconButton('share', 'Send this to someone', () => { pause(); shareRep({ clip, goal, result, who, mine, theirs }); }), star),
    h('div.film-room', {},
      h('div.views', { class: goal ? 'views' : 'views one' },
        h('figure', {}, mine.canvas, h('figcaption', {}, 'You')),
        goal && h('figure', {}, theirs.canvas, h('figcaption', {}, 'Goal'))),
      play.el, drawings, choices),
    goal && scoreBox, notes, w.bat && batBox,
    h('div.notes', {}, fold('Your note', null, h('label.field.my-note', { for: 'note' }, h('span.away', {}, 'Your note'),
      h('textarea', { id: 'note', rows: 2, maxLength: 300, placeholder: `What did this ${w.rep} feel like?`, onchange: async (e) => { await update(id, { note: e.target.value.trim() || undefined }); toast('Note saved.'); } }, clip.note ?? '')))),
    h('a.button.main', { href: '#live' }, 'Go again'),
    h('ul.menu', {}, older.length > 0 && row(`#then-${id}`, 'See how you’ve changed'),
      row(null, 'Make this my goal', '', { onclick: makeGoal }),
      row(null, `Delete this ${w.rep}`, '', { onclick: drop })));
  if (clip.note) el.querySelector('#note').closest('details').open = true;

  refresh();
  paint();
  mine.ready().catch(() => {});
  theirs?.ready().catch(() => {});
  return {
    el, shown: () => lookForBat(),
    leave: () => { reading?.abort(); play.leave(); mine.dispose(); theirs?.dispose(); },
  };
}

/** The part of a clip in which the bat is worth drawing. */
export function batPath(clip) {
  if (!clip.bat || !(clip.bat.clear || clip.bat.ball)) return null;
  const { times: t, stretch } = clip.analysis;
  return { bat: clip.bat, from: frameAt(clip, t.launch - 0.1 * stretch), to: frameAt(clip, t.contact + 0.1 * stretch) };
}
