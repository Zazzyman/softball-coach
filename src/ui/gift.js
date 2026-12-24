// A link that welcomes someone by name: making one, and opening one.
import { choice, h, icon, toast, topBar } from './dom.js';
import { scene } from './art.js';
import { installHelp, installed, isApple, isPhone } from './install.js';
import { player, setPrefs, update } from '../store.js';
import { clean, readWelcome, writeWelcome } from '../welcome.js';

/** Writing one. */
export async function gift() {
  const said = { to: '', from: '', note: '' }, out = h('div.panel', { hidden: true });
  const field = (id, label, max, extra = {}) => h('label.field', { for: id }, h('span', {}, label), h('input', { type: 'text', id, maxLength: max, autocomplete: 'off', oninput: (e) => { said[id] = e.target.value; out.hidden = true; }, ...extra }));
  const make = (e) => {
    e.preventDefault();
    const link = `${location.origin}${location.pathname}#hi-${writeWelcome(said)}`, name = clean(said.to, 40);
    const copy = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch { box.select(); toast('Press and hold the link to copy it.'); } };
    const box = h('input', { type: 'text', id: 'link', readOnly: true, value: link, 'aria-label': 'The link', onfocus: () => box.select() });
    out.replaceChildren(h('h2', {}, `${name}’s link is ready`), box, h('div.row', {},
      navigator.share && h('button.main', { type: 'button', onclick: () => navigator.share({ url: link }).catch((err) => { if (err.name !== 'AbortError') copy(); }) }, icon('share'), 'Send it'),
      h('button.plain', { type: 'button', onclick: copy }, 'Copy the link'), h('a.button.plain', { href: `#hi-${writeWelcome(said)}` }, 'See how it looks')),
    h('p.small', {}, 'The names and message are only in the link itself. Anyone you send it to can read them.'));
    out.hidden = false;
    out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  return { el: h('section.page', {}, topBar('Give this app to someone', '#more'),
    h('p', {}, 'Make a link that opens the app with a welcome in their name. They get their own empty app, and your videos stay with you.'),
    h('form.form', { onsubmit: make }, field('to', 'Their name', 40, { required: true }), field('from', 'From (if you like)', 40),
      h('label.field', { for: 'note' }, h('span', {}, 'A message (if you like)'), h('textarea', { id: 'note', rows: 3, maxLength: 200, oninput: (e) => { said.note = e.target.value; out.hidden = true; } })),
      h('button.main', {}, 'Make the link')), out) };
}

/** Opening one. */
export async function hi(code) {
  const said = readWelcome(code ?? ''), who = await player();
  const start = { bare: true, el: h('section.page', {}, topBar('Softball coach'), h('p', {}, 'That link did not come through whole, but the app is ready to use.'), h('a.button.main', { href: '#home' }, 'Start')) };
  if (!said) return start;
  // The Home Screen app opens at this link every time, so it greets only once.
  if (!who.auto && installed()) { location.replace('#home'); return start; }
  let { bats, throws } = who;
  const begin = async () => {
    // Someone who already uses the app keeps their own name.
    await update(who.id, who.auto ? { name: said.to, bats, throws, auto: false } : { bats, throws });
    setPrefs({ player: who.id, askedInstall: true });
    location.replace('#home');
  };
  const add = isPhone() && !installed(), manifest = document.querySelector('link[rel=manifest]');
  // Without the manifest an iPhone keeps this very link, so the welcome is there
  // in the Home Screen app too, which starts out empty.
  if (add && isApple()) manifest?.remove();
  const sides = [choice('bats', 'I bat', [['R', 'Right-handed'], ['L', 'Left-handed']], bats, (v) => { bats = v; }),
    choice('throws', 'I throw', [['R', 'Right-handed'], ['L', 'Left-handed']], throws, (v) => { throws = v; })];
  const ask = h('section.band.form'), questions = () => ask.replaceChildren(h('h2', {}, 'Two quick questions'), ...sides, h('button.main', { type: 'button', onclick: begin }, 'Start'));
  if (add) ask.append(h('p', {}, 'Rather not?'), h('button.plain', { type: 'button', onclick: questions }, 'Go on in the browser')); else questions();
  return {
    bare: true,
    el: h('div.home.hi', {}, h('div.hero.scene-on', {}, scene('hitting'), h('div.hero-in', {}, h('div.hero-text', {},
      h('h1', {}, `Hi ${said.to}!`),
      said.note && h('p.message', {}, said.note),
      said.from && h('p', {}, `From ${said.from}`),
      h('p', {}, 'This is your own softball coach. It watches your swing or pitch through your phone’s camera and tells you what to fix.')))),
    h('div.sheet', {}, add && h('section.band', {}, h('h2', {}, 'First, put it on your Home Screen'),
      h('p', {}, isApple() ? 'Do this before anything else. Videos you save in Safari don’t move over to the Home Screen app.' : 'Then it opens like any other app, even with no signal.'), installHelp()),
    ask)),
    leave: () => { if (manifest && !manifest.isConnected) document.head.append(manifest); },
  };
}
