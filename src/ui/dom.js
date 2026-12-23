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
      h('form', { method: 'dialog' }, content, h('div.row', {}, buttons.map(([value, text, kind = 'plain']) => h(`button.${kind}`, { value, formNoValidate: value === '' }, text)))));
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

/** Asks for a few words; resolves them, or null when cancelled or left empty. */
export async function askText(title, label, value, yes) {
  const input = h('input', { type: 'text', id: 'ask-text', maxLength: 40, required: true, autocomplete: 'off', value });
  const answer = await box([h('h2', {}, title), h('label.field', { for: 'ask-text' }, h('span', {}, label), input)], [['', 'Cancel'], ['yes', yes, 'main']]);
  return answer === 'yes' ? input.value.trim() || null : null;
}

/** The bar at the top of an inner page. */
export const topBar = (title, back = '#home', ...more) => h('header.bar', {}, h('a.round', { href: back, 'aria-label': 'Back' }, icon('back')), h('h1', {}, title), ...more);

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
