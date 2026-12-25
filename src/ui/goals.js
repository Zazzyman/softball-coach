import { ask, askText, h, icon, iconButton, pick, toast, topBar } from './dom.js';
import { chooseGoal, clips, goalFor, player, prefs, remove, update } from '../store.js';
import { MOVES, goalName, moveOf } from '../analysis/moves.js';
import { packGoal } from '../backup.js';
import { handOver } from './send.js';
import { thumb } from './home.js';
import { basicButton } from './basics.js';

export async function goals() {
  const { sport } = prefs(), who = await player(), el = h('section.page', {});
  async function change(g) {
    const what = await pick(goalName(g), [['name', 'Rename'], ['video', 'Use a new video'], ['send', 'Send to someone'], ['drop', 'Delete']]);
    if (what === 'name') {
      const name = await askText('Rename this goal', 'Name', goalName(g), 'Save');
      if (name) { await update(g.id, { name }); draw(); }
    } else if (what === 'video') location.hash = `#goal-${g.id}`;
    else if (what === 'send') {
      handOver({
        title: 'Send this goal', text: 'They open the file in their own app, under Backup and files. Your video is in it.',
        name: `${goalName(g)} goal`, make: async () => ({ blob: await packGoal(g), ext: 'zip' }),
      });
    } else if (what === 'drop' && await ask(`Delete the goal “${goalName(g)}”?`, `Your ${MOVES[moveOf(g)].reps} stay.`, 'Delete')) {
      await remove(g.id);
      toast('Goal deleted.');
      draw();
    }
  }
  async function draw() {
    const [all, now] = await Promise.all([clips('goal', sport, who), player().then((p) => goalFor(sport, p))]);
    el.replaceChildren(...[topBar(sport === 'hitting' ? 'Hitting goals' : 'Pitching goals', '#more'),
      all.length > 0 && h('p', {}, 'Your coach compares you with the goal in use.'),
      h('ul.goals', {}, all.map((g) => h('li', {}, thumb(g),
        h('div', {}, h('h2', {}, goalName(g)), g.analysis.basic && h('span', {}, 'Made by the app'),
          g.id === now.id ? h('b.in-use', {}, 'In use') : h('button.plain', { type: 'button', onclick: async () => { await chooseGoal(g); draw(); } }, 'Use this one')),
        iconButton('pen', `Change ${goalName(g)}`, () => change(g))))),
      h('a.button.main', { href: '#goal' }, icon('plus'), all.length ? 'Add another goal' : 'Add my goal video'),
      !all.length && basicButton(sport, who, draw)].filter(Boolean));
  }
  await draw();
  return { el };
}
