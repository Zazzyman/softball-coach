import { ask, askText, choice, face, h, icon, plural, toast, topBar } from './dom.js';
import { addPlayer, clips, player, players as everyone, removePlayer, setPrefs, update } from '../store.js';

export async function players() {
  const el = h('section.page', {});
  async function draw() {
    const [all, now] = await Promise.all([everyone(), player()]);
    const [goals, reps] = await Promise.all([clips('goal', null, now), clips('rep', null, now)]);
    const add = async () => {
      const name = await askText('Add a player', 'Name', '', 'Add');
      if (!name) return;
      const next = await addPlayer({ name });
      setPrefs({ player: next.id });
      draw();
    };
    el.replaceChildren(topBar('Players', '#more'),
      h('p', {}, 'Each player has their own goals, swings and progress. Pick who is up now.'),
      h('ul.people', {}, all.map((p) => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(p.id === now.id), onclick: () => { setPrefs({ player: p.id }); draw(); } },
        face(p.name), h('span', {}, p.name), h('small', {}, `Bats ${p.bats === 'R' ? 'right' : 'left'}, throws ${p.throws === 'R' ? 'right' : 'left'}`))))),
      h('button.plain', { type: 'button', onclick: add }, icon('plus'), 'Add a player'),
      h('section.panel', {}, h('h2', {}, now.name),
        h('p.small', {}, `${plural(goals.length, 'goal')}, ${plural(reps.length, 'swing or pitch', 'swings and pitches')}`),
        h('div.options', {},
          choice('bats', 'Bats', [['R', 'Right'], ['L', 'Left']], now.bats, async (v) => { await update(now.id, { bats: v, auto: false }); draw(); }),
          choice('throws', 'Throws', [['R', 'Right'], ['L', 'Left']], now.throws, async (v) => { await update(now.id, { throws: v, auto: false }); draw(); })),
        h('div.row', {},
          h('button.plain', { type: 'button', onclick: async () => { const name = await askText('Change the name', 'Name', now.name, 'Save'); if (name) { await update(now.id, { name, auto: false }); draw(); } } }, 'Change the name'),
          all.length > 1 && h('button.plain', { type: 'button', onclick: async () => {
            if (!(await ask(`Remove ${now.name}?`, 'Their goals, videos and progress are deleted from this device. They cannot be brought back.', 'Remove'))) return;
            await removePlayer(now.id);
            toast(`${now.name} was removed.`);
            draw();
          } }, `Remove ${now.name}`))),
      h('a.button.main', { href: '#home' }, `Go on with ${now.name === 'Me' ? 'me' : now.name}`));
  }
  await draw();
  return { el };
}
