// The first thing the app asks: who it is coaching.
import { choice, h } from './dom.js';
import { scene } from './art.js';
import { setPrefs, update } from '../store.js';
import { clean } from '../welcome.js';

/** go: called once the player is set up, or has chosen not to say. */
export function setup(who, sport, go) {
  let { bats, throws } = who, start = sport;
  const name = h('input', { type: 'text', id: 'your-name', maxLength: 40, autocomplete: 'given-name', autocapitalize: 'words', enterKeyHint: 'done', placeholder: 'First name' });
  const done = async (e) => {
    e.preventDefault();
    const said = clean(name.value, 40);
    await update(who.id, { ...(said ? { name: said } : {}), bats, throws, auto: false });
    setPrefs({ sport: start, met: true });
    name.blur();
    go();
  };
  const hands = [['R', 'Right-handed'], ['L', 'Left-handed']];
  return { bare: true, el: h('div.home.hi.meet', {}, h('div.hero.scene-on', {}, scene(sport), h('div.hero-in', {}, h('div.hero-text', {},
    h('h1', {}, 'Who am I coaching?'), h('p', {}, 'Your coach uses your name, and it needs to know which side you bat and throw from.')))),
  h('div.sheet', {}, h('form.band.form', { onsubmit: done },
    h('label.field', { for: 'your-name' }, h('span', {}, 'Your name'), name),
    choice('start', 'Start with', [['hitting', 'Hitting'], ['pitching', 'Pitching']], start, (v) => { start = v; }),
    choice('bats', 'I bat', hands, bats, (v) => { bats = v; }), choice('throws', 'I throw', hands, throws, (v) => { throws = v; }),
    h('button.main', {}, 'Meet your coach'),
    h('button.link', { type: 'button', onclick: () => { setPrefs({ met: true }); go(); } }, 'Not now')))) };
}
