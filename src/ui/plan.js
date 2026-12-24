import { dial, h, row, topBar } from './dom.js';
import { clips, goalFor, goalOf, judge, list, player, prefs, setPrefs, update } from '../store.js';
import { MOVES, moveOf } from '../analysis/moves.js';
import { habits, lower, tell } from '../analysis/compare.js';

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
  const page = (...parts) => ({ el: h('section.page.plan', {}, topBar('Today’s practice', null), ...parts,
    h('ul.menu', {}, row('#drills', 'All drills', 'What the coach looks for, shown by a player', { tile: 'book' }), row('#speed', 'Speed and time', 'Time a pitch, or a run to first, from a video', { tile: 'clock' }))) });
  if (!goal) return page(h('p', {}, 'The plan is built from how you compare with a goal. Pick one first.'), h('a.button.main', { href: '#home' }, 'Back to start'));
  const move = moveOf(goal), w = MOVES[move], [goals, reps, rows] = await Promise.all([clips('goal', sport, who), clips('rep', sport, who), list()]);
  const mine = reps.filter((r) => goalOf(r, goals, goal)?.id === goal.id).slice(0, 12);
  const found = habits(mine.map((r) => judge(r, goal))), work = (found.some((f) => f.times > 1) ? found.filter((f) => f.times > 1) : found).slice(0, 2);
  const now = rows.filter((r) => r.kind === 'session' && r.player === who.id && r.move === move && new Date(r.created).toDateString() === today());

  const mark = `${today()} ${who.id} ${move}`, ticked = () => (prefs().plan?.mark === mark ? prefs().plan.done : []);
  const step = (id, title, text, { go, did = false } = {}) => {
    const box = h('input', { type: 'checkbox', id: `step-${id}`, checked: did || ticked().includes(id), onchange: () => {
      const done = ticked().filter((x) => x !== id);
      setPrefs({ plan: { mark, done: box.checked ? [...done, id] : done } });
      finished();
    } });
    return h('li', {}, h('label', { for: `step-${id}` }, box, h('strong', {}, title)), h('p', {}, text), go);
  };
  const coach = (text, only, count) => h('button.plain', { type: 'button', onclick: () => practiceOn(who, move, only, count) }, text);
  const steps = [step('warm', 'Warm up', WARM[sport])];
  if (!work.length) {
    steps.push(step('look', `Show the coach 10 ${w.reps}`, reps.length ? 'Nothing keeps going wrong. See if that holds for 10 in a row.' : 'The coach needs to see you first. After that, this plan is about what you need.', { go: coach('Start', null, 10), did: now.length > 0 }));
  } else {
    for (const f of work) {
      const t = tell(f);
      steps.push(step(`drill-${f.id}`, `Drill: ${lower(t.title)}`, `${t.fix} Do 10 slowly, then 10 at full speed.`, { go: h('a.button.plain', { href: `#drill-${f.id}` }, 'See how') }));
      steps.push(step(`coach-${f.id}`, `10 ${w.reps} on that one thing`, `The coach only watches this: ${lower(t.label)}.`, { go: coach('Start', f.id, 10), did: now.some((s) => s.only === f.id) }));
    }
    steps.push(step('all', `Finish with 5 ${w.reps}`, 'The coach watches everything again.', { go: coach('Start', null, 5), did: now.some((s) => !s.only && s.target === 5) }));
  }
  const all = h('p.proud', { role: 'status', hidden: true }, 'That’s the whole practice done. Nice work.');
  const ol = h('ol.plan-steps', {}, steps), ring = h('div');
  const finished = () => {
    const boxes = [...ol.querySelectorAll('input')], done = boxes.filter((b) => b.checked).length;
    all.hidden = done < boxes.length;
    ring.replaceChildren(dial((done / boxes.length) * 100, '', `${done}/${boxes.length}`));
  };
  finished();
  return page(h('div.plan-top', {}, h('p', {}, work.length ? `Built from your last ${mine.length === 1 ? w.rep : `${mine.length} ${w.reps}`}. Tick things off as you go. It starts fresh tomorrow.` : 'Tick things off as you go. It starts fresh tomorrow.'), ring), all, ol);
}
