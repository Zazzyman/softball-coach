/** Builds an element: h('button.main', { onclick }, 'Start'). Text is never markup. */
export function h(tag, props, ...children) {
  if (props === null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { children.unshift(props); props = {}; }
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(3).filter((c) => c != null && c !== false));
  return el;
}

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  flip: 'M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4',
  sound: 'M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11',
  mute: 'M4 10v4h3l5 4V6L7 10zM16 9.500l5 5M21 9.500l-5 5',
  play: 'M8 5.500v13l10.500-6.500z',
  pause: 'M8 5.500v13M16 5.500v13',
  prev: 'M14.500 6l-6 6 6 6',
  next: 'M9.500 6l6 6-6 6',
  star: 'M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8z',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
  camera: 'M4 8h4l1.500-2h5L16 8h4v11H4zM12 16.500a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400z',
  share: 'M12 15V4M8 7.500L12 3.500l4 4M6 11H5v9h14v-9h-1',
  person: 'M12 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM5 20c.6-4 3.200-6 7-6s6.400 2 7 6',
  plus: 'M12 5v14M5 12h14',
  go: 'M9 5l7 7-7 7',
  film: 'M4 6h16v12H4zM8 6v12M16 6v12M4 10h4M4 14h4M16 10h4M16 14h4',
  home: 'M4 11l8-7 8 7v8.500a.5.5 0 0 1-.5.5H15v-6H9v6H4.500a.5.5 0 0 1-.5-.5z',
  list: 'M4 6.500l1.500 1.500L8.500 5M4 16.500l1.500 1.500 3-3M12 7h8M12 17h8',
  chart: 'M4 19h16M6.500 15.500l4-5 3.500 3 5-7.500',
  more: 'M4.500 7h9M17.500 7h2M4.500 17h2M10.500 17h9M15.500 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM12 12h.01',
  clock: 'M12 21a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15zM12 10v3.500l2.300 1.500M9.500 3h5',
  whistle: 'M3.500 9h11l5-2v5h-3.200a5.500 5.500 0 1 1-10.300 1.500H3.500zM11.500 16a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  signal: 'M12 4v10M8 10.500l4 4 4-4M5 19h14',
  phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  pen: 'M4 20l1-4.500L15.500 5a2.100 2.100 0 0 1 3 0l.5.5a2.100 2.100 0 0 1 0 3L8.500 19zM13.500 7l3.500 3.500',
  undo: 'M9 14L4.500 9.500 9 5M5 9.500h9a5.500 5.500 0 0 1 0 11h-3',
  ruler: 'M5 19L19 5M4.500 19a.7.7 0 1 0 1.400 0 .7.7 0 0 0-1.400 0zM18.100 5a.7.7 0 1 0 1.400 0 .7.7 0 0 0-1.400 0z',
  ring: 'M12 19.500a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15z',
  medal: 'M12 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM9 9.800L5.500 3.500h4L12 8l2.500-4.500h4L15 9.800M12 13v4',
  book: 'M12 6.500C10 5 7.500 4.500 4 4.500v13.500c3.500 0 6 .5 8 2 2-1.500 4.500-2 8-2V4.500c-3.500 0-6 .5-8 2zM12 6.500V20',
  down: 'M6 9.500l6 6 6-6',
  help: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM9.500 9.800a2.500 2.500 0 1 1 3.700 2.200c-.8.4-1.200.9-1.200 1.700M12 16.500h.01',
  gift: 'M4 9h16v4H4zM5.500 13v7h13v-7M12 9v11M12 9C9.500 9 7.500 8 7.500 6.300 7.500 4 10.500 3.500 12 9zM12 9c2.500 0 4.500-1 4.500-2.700C16.500 4 13.500 3.500 12 9z',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

export const iconButton = (name, label, onclick, extra = {}) =>
  h('button.round', { type: 'button', 'aria-label': label, title: label, onclick, ...extra }, icon(name));

const NS = 'http://www.w3.org/2000/svg';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Counts a number up to its value, once it is on the page. */
export function countUp(el, to, ms = 1000) {
  el.textContent = String(to);
  if (calm() || to < 2 || document.hidden) return el;
  let from = 0;
  const tick = (at) => {
    from ||= at;
    const u = Math.min(1, (at - from) / ms);
    el.textContent = String(Math.round(to * (1 - (1 - u) ** 3)));
    if (u < 1 && el.isConnected) requestAnimationFrame(tick); else el.textContent = String(to);
  };
  requestAnimationFrame(tick);
  return el;
}
/** A score as a ring that fills up. kind: 'mini' for lists; text in place of the percentage. */
export function dial(value, kind = '', text = null) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  for (const run of value > 0 ? ['', 'run'] : ['']) {
    const ring = document.createElementNS(NS, 'circle');
    for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 45, pathLength: 1, class: run, ...(run ? { 'stroke-dasharray': `${value / 100} 1` } : {}) })) if (v !== '') ring.setAttribute(k, v);
    svg.append(ring);
  }
  const number = h('span', {}, String(value));
  if (!kind && text == null) countUp(number, value);
  return h('div.dial', { class: `dial ${kind}`.trim(), role: 'img', 'aria-label': text ?? `${value} percent match` }, svg, h('b', { 'aria-hidden': 'true' }, text ?? [number, h('small', {}, '%')]));
}
/** A player's mark: the first letter of the name, or a figure where there is none yet. */
export const face = (name) => h('i.face', { 'aria-hidden': 'true' }, name === 'Me' ? icon('person') : [...name.trim()][0]?.toUpperCase() ?? '');
/** One line of a menu, with a picture tile where it has an icon. */
export const row = (href, title, text, { tile, alert, onclick } = {}) => h('li', {}, h(onclick ? 'button' : 'a', { href, onclick, ...(onclick ? { type: 'button' } : {}) },
  tile && h('span.tile', {}, icon(tile)), h('div', {}, h('strong', {}, title), text && h('span', { class: alert ? 'alert' : '' }, text)), icon('go')));

/** Something kept folded away until it is wanted. note: a few words at the end of the line. */
export const fold = (title, note, ...content) => h('details.fold', {}, h('summary', {}, h('strong', {}, title), note && h('span', {}, note)), h('div.inside', {}, ...content));

/** Hitting or pitching, on every screen that is about one of them. */
export const sports = (sport, change) => h('div.tabs', { role: 'group', 'aria-label': 'Hitting or pitching' }, ['hitting', 'pitching'].map((s) =>
  h('button', { type: 'button', 'aria-pressed': String(s === sport), onclick: () => { if (s !== sport) change(s); } }, s === 'hitting' ? 'Hitting' : 'Pitching')));

/** Numbers side by side, such as yours and the goal's. say(v) gives [number, what it is]. */
export function numbers(say, pairs, kind = '') {
  const said = pairs.map(([label, v]) => [label, ...say(v)]), same = said.every(([, , small]) => small === said[0][2]);
  return h('div.compare', {}, h('dl.numbers', { class: `numbers ${kind}`.trim() }, said.map(([label, big, small]) => h('div', {}, h('dt', {}, label), h('dd', {}, h('b', {}, big), !same && ` ${small}`)))),
    same && said[0][2] && h('p.small', {}, `${said[0][2][0].toUpperCase()}${said[0][2].slice(1)}`));
}

/** Two or three choices in one row; calls back with the chosen value. */
export function choice(id, label, options, value, onchange) {
  return h('fieldset.choice', { id }, h('legend', {}, label),
    h('div', {}, options.map(([v, text]) => h('label', {},
      h('input', { type: 'radio', name: id, id: `${id}-${v}`, value: String(v), checked: v === value, onchange: () => onchange(v) }), h('span', {}, text)))));
}

/** One choice out of many. options: [[value, text]]. */
export const select = (id, label, options, value, onchange) => h('label.select', { for: id }, h('span', {}, label), menu(id, options, value, onchange));
export const menu = (id, options, value, onchange, extra = {}) => h('select', { id, onchange: (e) => onchange(options[e.target.selectedIndex][0]), ...extra },
  options.map(([v, text]) => h('option', { value: String(v ?? ''), selected: v === value }, text)));

/** A box over the page; resolves the value of the button pressed, or ''. */
function box(content, buttons, form = () => {}) {
  return new Promise((resolve) => {
    const el = h('dialog.ask', { onclose: () => { el.remove(); resolve(el.returnValue); } },
      h('form', { method: 'dialog' }, content, h('div.row', {}, buttons.map(([value, text, kind = 'plain']) => h(`button.${kind}`, value ? { value } : { type: 'button', onclick: () => el.close('') }, text))))); // the Return key presses the first one that is not Cancel
    document.body.append(el);
    form(el);
    el.showModal();
  });
}

/** A question inside the page; resolves true when confirmed. */
export const ask = async (title, text, yes, no = 'Cancel') =>
  (await box([h('h2', {}, title), h('p', {}, text)], [['', no], ['yes', yes, 'main']])) === 'yes';

/** A question with its own answers, [[value, text, 'main'?]]; resolves the value, or ''. */
export const askWhich = (title, text, answers) => box([h('h2', {}, title), h('p', {}, text)], answers);

/** A short list to pick from, [[value, text]]; resolves the value, or ''. */
export const pick = (title, rows, no = 'Close') => box([h('h2', {}, title), h('ul.menu', {}, rows.map(([value, text]) => h('li', {}, h('button', { value }, h('div', {}, h('strong', {}, text)), icon('go')))))], [['', no]]);

/** Asks for a few words; resolves them, or null when cancelled or left empty. more: other things to ask in the same box. */
export async function askText(title, label, value, yes, ...more) {
  const input = h('input', { type: 'text', id: 'ask-text', maxLength: 40, required: true, autocomplete: 'off', value });
  const answer = await box([h('h2', {}, title), h('label.field', { for: 'ask-text' }, h('span', {}, label), input), ...more], [['', 'Cancel'], ['yes', yes, 'main']]);
  return answer === 'yes' ? input.value.trim() || null : null;
}

/** The head of an inner page. Without back it is one of the screens in the bar below. */
export const topBar = (title, back = '#home', ...more) => h(back ? 'header.bar' : 'header.bar.root', {}, back && h('a.round', { href: back, 'aria-label': 'Back' }, icon('back')), h('h1', {}, title), ...more);

let toastTimer;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = h('div.toast', { role: 'status' }, text);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 4000);
}

export const day = (ms) => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function when(ms) {
  const d = new Date(ms), today = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return time;
  return `${day(ms)}, ${time}`;
}
