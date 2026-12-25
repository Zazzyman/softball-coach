import { dial, h, row, sports, topBar } from './dom.js';
import { empty } from './art.js';
import { clips, goalFor, goalOf, judge, list, player, prefs, setPrefs, update } from '../store.js';
import { MOVES, moveOf } from '../analysis/moves.js';
import { habits, lower, tell } from '../analysis/compare.js';
import { practiceDays } from '../analysis/practice.js';

const WARM = {
  hitting: 'Jog a little, swing your arms in circles, then take 10 easy swings with no ball. Stop if anything hurts.',
  pitching: 'Jog a little, do slow arm circles both ways, then spin 10 easy throws from close up. Stop if anything hurts.',
};
const today = () => new Date().toDateString();

/** Sets up a practice with the coach on one check, or on everything. */
export async function practiceOn(who, move, only, count) {
  await update(who.id, { focus: { ...who.focus, [move]: only ?? undefined } });
  setPrefs({ sport: MOVES[move].sport, count });
  location.hash = '#live';
}

/** One practice from warm-up to finish, built from what keeps coming up. */
export async function plan() {
  const { sport } = prefs(), who = await player(), goal = await goalFor(sport, who);
  const page = (...parts) => ({ el: h('section.page.plan', {}, topBar('Practice', null, sports(sport, (s) => { setPrefs({ sport: s }); dispatchEvent(new HashChangeEvent('hashchange')); })), ...parts,
    h('ul.menu', {}, row('#drills', 'All drills', '', { tile: 'book' }), row('#speed', 'Time a pitch or a run', '', { tile: 'clock' }))) });
  if (!goal) return page(empty('Add a goal first', 'Then your coach can plan your practice.', '#goal', 'Add my goal video'));
  const move = moveOf(goal), w = MOVES[move], [goals, reps, rows] = await Promise.all([clips('goal', sport, who), clips('rep', sport, who), list()]);
  const mine = reps.filter((r) => goalOf(r, goals, goal)?.id === goal.id).slice(0, 12);
  const found = habits(mine.map((r) => judge(r, goal))), work = (found.some((f) => f.times > 1) ? found.filter((f) => f.times > 1) : found).slice(0, 2);
  const now = rows.filter((r) => r.kind === 'session' && r.player === who.id && r.move === move && new Date(r.created).toDateString() === today());

  const mark = `${today()} ${who.id} ${move}`, ticked = () => (prefs().plan?.mark === mark ? prefs().plan.done : []);
  // Only the step in hand shows what to do; the others open with a tap.
  const step = (id, title, text, { go, did = false } = {}) => {
    const box = h('input', { type: 'checkbox', id: `step-${id}`, 'aria-label': `Done: ${title}`, checked: did || ticked().includes(id), onchange: () => {
      const done = ticked().filter((x) => x !== id);
      setPrefs({ plan: { mark, done: box.checked ? [...done, id] : done } });
      finished();
    } });
    const li = h('li', {}, h('div.step-head', {}, box, h('button', { type: 'button', onclick: () => show(li.classList.contains('now') ? null : li) }, title)), h('div.step-body', {}, h('p', {}, text), go));
    return li;
  };
  const coach = (text, only, count) => h('button.main', { type: 'button', onclick: () => practiceOn(who, move, only, count) }, text);
  const steps = [step('warm', 'Warm up', WARM[sport])];
  if (!work.length) {
    steps.push(step('look', `Show the coach 10 ${w.reps}`, reps.length ? 'Nothing keeps going wrong. See if it holds for 10 in a row.' : 'Your coach watches first, then plans what you need.', { go: coach('Start', null, 10), did: now.length > 0 }));
  } else {
    for (const f of work) {
      const t = tell(f);
      steps.push(step(`fix-${f.id}`, `Fix ${lower(t.title)}`, `${t.fix} Then show your coach 10 ${w.reps}.`, { go: h('div.row', {}, h('a.button.plain', { href: `#drill-${f.id}` }, 'See how'), coach('Start', f.id, 10)), did: now.some((s) => s.only === f.id) }));
    }
    steps.push(step('all', `Finish with 5 ${w.reps}`, 'Your coach watches everything again.', { go: coach('Start', null, 5), did: now.some((s) => !s.only && s.target === 5) }));
  }
  const all = h('p.proud', { role: 'status', hidden: true }, 'That’s the whole practice done. Nice work.');
  const ol = h('ol.plan-steps', {}, steps), ring = h('div');
  const show = (li) => { for (const x of steps) { x.classList.toggle('now', x === li); x.querySelector('button').setAttribute('aria-expanded', String(x === li)); } };
  const finished = () => {
    const boxes = [...ol.querySelectorAll('input')], done = boxes.filter((b) => b.checked).length;
    all.hidden = done < boxes.length;
    show(steps.find((li) => !li.querySelector('input').checked));
    ring.replaceChildren(dial((done / boxes.length) * 100, '', `${done}/${boxes.length}`));
  };
  finished();
  const days = practiceDays(rows.filter((r) => r.kind === 'rep' && r.player === who.id && r.source === 'live').map((r) => r.created)).thisWeek;
  return page(h('div.plan-top', {}, h('div', {}, h('strong', {}, 'Today’s plan'), h('p', {}, who.weekly ? `${days} of ${who.weekly} practice days this week` : 'Tick off each step when it’s done.')), ring), all, ol);
}
