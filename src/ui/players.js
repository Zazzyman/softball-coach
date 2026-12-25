import { ask, askText, choice, face, fold, h, icon, row, toast, topBar } from './dom.js';
import { addPlayer, player, players as everyone, removePlayer, setPrefs, update } from '../store.js';

export async function players() {
  const el = h('section.page', {});
  let edit = null; // the part about one player, folded away unless it was in use
  async function draw() {
    const [all, now] = await Promise.all([everyone(), player()]);
    const add = async () => {
      const hands = { bats: 'R', throws: 'R' }, sides = [['R', 'Right'], ['L', 'Left']];
      const name = await askText('Add a player', 'Name', '', 'Add', choice('new-bats', 'Bats', sides, 'R', (v) => { hands.bats = v; }), choice('new-throws', 'Throws', sides, 'R', (v) => { hands.throws = v; }));
      if (!name) return;
      const next = await addPlayer({ name, ...hands });
      setPrefs({ player: next.id });
      draw();
    };
    const open = edit?.open ?? now.name === 'Me';
    edit = fold(now.name === 'Me' ? 'Your details' : `Edit ${now.name}`, null,
      h('div.options', {},
        choice('bats', 'Bats', [['R', 'Right'], ['L', 'Left']], now.bats, async (v) => { await update(now.id, { bats: v, auto: false }); draw(); }),
        choice('throws', 'Throws', [['R', 'Right'], ['L', 'Left']], now.throws, async (v) => { await update(now.id, { throws: v, auto: false }); draw(); })),
      h('div.row', {},
        h('button.plain', { type: 'button', onclick: async () => { const name = await askText('Change the name', 'Name', now.name === 'Me' ? '' : now.name, 'Save'); if (name) { await update(now.id, { name, auto: false }); draw(); } } }, now.name === 'Me' ? 'Add a name' : 'Change name'),
        all.length > 1 && h('button.plain', { type: 'button', onclick: async () => {
          if (!(await ask(`Remove ${now.name}?`, 'Their goals, videos and progress are deleted from this phone. They cannot be brought back.', 'Remove'))) return;
          await removePlayer(now.id);
          toast(`${now.name} was removed.`);
          edit = null;
          draw();
        } }, 'Remove')));
    edit.open = open;
    el.replaceChildren(...[topBar('Players', '#more'),
      all.length > 1 && h('p', {}, 'Who is up?'),
      h('ul.people', {}, all.map((p) => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(p.id === now.id), onclick: () => { setPrefs({ player: p.id }); draw(); } },
        face(p.name), h('span', {}, p.name), h('small', {}, `Bats ${p.bats === 'R' ? 'right' : 'left'}, throws ${p.throws === 'R' ? 'right' : 'left'}`))))),
      h('button.plain', { type: 'button', onclick: add }, icon('plus'), 'Add a player'),
      edit,
      all.length > 1 && h('ul.menu', {}, row('#team', 'How everyone is doing', '', { tile: 'chart' })),
      h('a.button.main', { href: '#home' }, 'Done')].filter(Boolean));
  }
  await draw();
  return { el };
}
