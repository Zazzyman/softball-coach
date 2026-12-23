import { ask, askText, h, icon, toast, topBar } from './dom.js';
import { chooseGoal, clips, goalFor, player, prefs, remove, update } from '../store.js';
import { KINDS, MOVES, goalName, moveOf } from '../analysis/moves.js';
import { packGoal } from '../backup.js';
import { handOver } from './send.js';
import { thumb } from './home.js';
import { basicButton } from './basics.js';

export async function goals() {
  const { sport } = prefs(), who = await player(), el = h('section.page', {});
  async function draw() {
    const [all, now] = await Promise.all([clips('goal', sport, who), goalFor(sport, who)]);
    const kinds = KINDS[sport].map(([name]) => name);
    el.replaceChildren(topBar(sport === 'hitting' ? 'Hitting goals' : 'Pitching goals'),
      h('p', {}, sport === 'hitting'
        ? 'Keep one goal each for your full swing, slap and bunt. The coach compares you with the one in use.'
        : 'Keep one goal for each pitch you throw. The coach compares you with the one in use.'),
      h('ul.goals', {}, all.map((g) => h('li', {}, thumb(g),
        h('div', {}, h('h2', {}, goalName(g)),
          h('span', {}, [g.analysis.basic ? 'Drawn by the app, to start with' : kinds.includes(goalName(g)) ? '' : `Coached as a ${MOVES[moveOf(g)].rep}`, g.id === now.id ? 'In use' : ''].filter(Boolean).join('. ')),
          h('div.links', {},
            g.id !== now.id && h('button.link', { type: 'button', onclick: async () => { await chooseGoal(g); draw(); } }, 'Use this one'),
            h('button.link', { type: 'button', onclick: async () => { const name = await askText('Rename this goal', 'Name', goalName(g), 'Save'); if (name) { await update(g.id, { name }); draw(); } } }, 'Rename'),
            h('a', { href: `#goal-${g.id}` }, 'New video'),
            h('button.link', { type: 'button', onclick: () => handOver({
              title: 'Send this goal', text: 'Teammates open the file in their own Softball coach, under Backup and files, and it becomes their goal too. The video is in it, so only send it to people who may see it.',
              name: `${goalName(g)} goal`, make: async () => ({ blob: await packGoal(g), ext: 'zip' }),
            }) }, 'Send'),
            h('button.link', { type: 'button', onclick: async () => {
              if (!(await ask(`Delete the goal “${goalName(g)}”?`, `${MOVES[moveOf(g)].act}s you made for it stay, and are compared with another ${MOVES[moveOf(g)].rep} goal if you have one.`, 'Delete'))) return;
              await remove(g.id);
              toast('Goal deleted.');
              draw();
            } }, 'Delete')))))),
      h('a.button.main', { href: '#goal' }, icon('plus'), all.length ? 'Add another goal' : 'Add my goal video'),
      ...(all.some((g) => g.analysis.basic) ? [] : [basicButton(sport, who, draw)]));
  }
  await draw();
  return { el };
}
