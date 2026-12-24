import { day, h, menu, topBar, when } from './dom.js';
import { clips, goalFor, goalOf, judge, load, player, players } from '../store.js';
import { MOVES, moveOf } from '../analysis/moves.js';
import { changes } from '../analysis/practice.js';
import { tell } from '../analysis/compare.js';
import { ClipView, bounds, frameAt, matchTime, shaped } from './figure.js';
import { controls } from './play.js';

/** Older reps of the same move that still have their video, oldest first. */
export const earlier = async (clip, who) => (await clips('rep', clip.sport, who)).filter((r) => !r.light && r.created < clip.created && moveOf(r) === moveOf(clip)).reverse();

/** One rep next to an older one of the same player, and what changed. */
export async function then(ids) {
  const [id, other] = (ids ?? '').split('~');
  const clip = await load(id), who = clip && ((await players()).find((p) => p.id === clip.player) ?? await player());
  const older = clip ? await earlier(clip, who) : [];
  if (!older.length) return { el: h('section.page', {}, topBar('Then and now'), h('p', {}, 'There is no older video to look back at yet.'), h('a.button.main', { href: '#home' }, 'Back to start')) };
  const was = await load((older.find((r) => r.id === other) ?? older[0]).id);
  const w = MOVES[moveOf(clip)], [goals, active] = await Promise.all([clips('goal', clip.sport, who), goalFor(clip.sport, who)]);
  const goal = goalOf(clip, goals, active);

  const mine = new ClipView(clip, { box: shaped(bounds(clip), clip, 0.8) });
  const old = new ClipView(was, { box: shaped(bounds(was), was, 0.8), flip: was.analysis.dir !== clip.analysis.dir });
  for (const [v, name] of [[mine, `Your ${w.rep} now`], [old, `Your ${w.rep} then`]]) { v.canvas.setAttribute('role', 'img'); v.canvas.setAttribute('aria-label', name); }
  const play = controls(clip, (i, mark) => {
    mine.show(i, { mark });
    old.show(frameAt(was, matchTime(clip.analysis, was.analysis, clip.frames[i].t)), { mark });
  });

  const notes = h('div.notes');
  if (goal) {
    const a = judge(was, goal), b = judge(clip, goal), diff = changes(a, b);
    const numbers = (c, t) => h('dl.numbers.three', {}, [['Then', c.then], ['Now', c.mine], ['Goal', c.goal]].map(([label, v]) => { const [big, small] = t.say(v); return h('div', {}, h('dt', {}, label), h('dd', {}, h('b', {}, big), ` ${small}`)); }));
    const item = (c) => { const t = tell(c); return h('article', {}, h('h3', {}, t.title), numbers(c, t), h('button.plain', { type: 'button', onclick: () => { play.pause(); play.jump(t.phase, t.joints); el.querySelector('.views').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 'Show me')); };
    const group = (title, list) => list.length > 0 && h('section.group', {}, h('h2', {}, title), list.slice(0, 4).map(item));
    if (a.score != null && b.score != null) notes.append(h('section', {}, h('h2', {}, 'Match with your goal'), h('dl.numbers', {}, [['Then', a.score], ['Now', b.score]].map(([label, v]) => h('div', {}, h('dt', {}, label), h('dd', {}, h('b.big-number', {}, `${v}%`)))))));
    notes.append(...[group('You fixed this', diff.fixed), group('Still working on', diff.still), group('New since then', diff.fresh)].filter(Boolean));
    if (!diff.fixed.length && !diff.still.length && !diff.fresh.length) notes.append(h('p', {}, 'Nothing the coach watches has changed much between these two.'));
  } else notes.append(h('p', {}, 'Add a goal and the coach will also say what changed between these two.'));

  const el = h('section.page.review', {}, topBar('Then and now', `#rep-${id}`),
    h('div.film-room', {}, older.length > 1 && h('label.select', { for: 'then' }, h('span', {}, 'Look back at'), menu('then', older.map((r, i) => [r.id, `${when(r.created)}${i ? '' : ', your first'}${r.starred ? ', starred' : ''}`]), was.id, (v) => { location.replace(`#then-${id}~${v}`); })),
    h('div.views', {}, h('figure', {}, old.canvas, h('figcaption', {}, day(was.created) === day(clip.created) ? 'Then' : day(was.created))), h('figure', {}, mine.canvas, h('figcaption', {}, 'Now'))),
    play.el), notes, h('div.row', {}, h('a.button.plain', { href: '#progress' }, 'See your progress'), h('a.button.main', { href: '#live' }, 'Go again')));
  play.draw();
  mine.ready().catch(() => {}); old.ready().catch(() => {});
  return { el, leave: () => { play.leave(); mine.dispose(); old.dispose(); } };
}
