// Two small charts, drawn to the width they get. Values are percentages unless
// a chart is told otherwise.
import { h } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, props, ...children) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (v != null) el.setAttribute(k, v);
  el.append(...children);
  return el;
};

/** Sets up an empty chart with a tooltip. Marks call tip(point, x, y) or tip(). */
function frame(into, height, label, unit = '%') {
  const width = Math.max(200, into.clientWidth), box = h('div.tip', { hidden: true, role: 'status' });
  const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': label });
  const tip = (p, x, y) => {
    box.hidden = !p;
    if (!p) return;
    box.replaceChildren(h('b', {}, `${Math.round(p.value)}${unit}`), h('span', {}, p.full), h('span', {}, p.note));
    const w = box.offsetWidth;
    Object.assign(box.style, { left: `${Math.min(width - w, Math.max(0, x - w / 2))}px`, top: `${y}px` });
  };
  svg.addEventListener('pointerleave', () => tip());
  into.replaceChildren(svg, box);
  return { svg, width, tip };
}

/** A place to point at, wider than the mark itself, that keys can reach too. */
function target(svg, tip, p, x, y, w, height, on = () => {}, unit = '%') {
  const show = () => { tip(p, x, y); on(true); };
  const hit = s('rect', { x: x - w / 2, y: 0, width: w, height, fill: 'transparent', tabindex: 0, role: 'img', 'aria-label': `${p.full}: ${Math.round(p.value)}${unit}, ${p.note}` });
  for (const e of ['pointerenter', 'pointerdown', 'focus']) hit.addEventListener(e, show);
  for (const e of ['pointerleave', 'blur']) hit.addEventListener(e, () => { on(false); if (e === 'blur') tip(); });
  svg.append(hit);
}

/** Labels under the marks, leaving out the ones that would run into each other. */
function dates(svg, points, at, y) {
  let edge = Infinity;
  for (let i = points.length - 1; i >= 0; i--) {
    const x = at(i), half = points[i].label.length * 4;
    if (x + half > edge - 10) continue;
    const width = +svg.getAttribute('width'), anchor = x + half > width ? 'end' : x - half < 0 ? 'start' : 'middle';
    svg.append(s('text', { x, y, 'text-anchor': anchor }, points[i].label));
    edge = anchor === 'end' ? x - half * 2 : anchor === 'start' ? x : x - half;
  }
}

/** Change over time: points [{ label, full, value, note }], oldest first. */
export function line(into, points, label, { unit = '%', top: most = 100 } = {}) {
  const H = 210, top = 26, base = H - 30, left = 40, right = 26;
  const { svg, width, tip } = frame(into, H, label, unit);
  const x = (i) => left + (i * (width - left - right)) / (points.length - 1), y = (v) => base - (v / most) * (base - top);
  for (const v of [0, most / 2, most]) {
    svg.append(s('line', { x1: left, x2: width, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis' }), s('text', { x: left - 8, y: y(v) + 5, 'text-anchor': 'end' }, `${v}${unit}`));
  }
  const at = points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
  svg.append(s('polygon', { points: `${x(0)},${base} ${at} ${x(points.length - 1)},${base}`, class: 'area' }), s('polyline', { points: at, class: 'line', pathLength: 1 }));
  dates(svg, points, x, H - 8);
  const dots = points.map((p, i) => s('circle', { cx: x(i), cy: y(p.value), r: 5.5, class: 'dot' }));
  svg.append(...dots, s('text', { x: x(points.length - 1), y: y(points.at(-1).value) - 14, 'text-anchor': 'end', dx: 12, class: 'value' }, `${Math.round(points.at(-1).value)}${unit}`));
  const step = (width - left - right) / (points.length - 1);
  points.forEach((p, i) => target(svg, tip, p, x(i), y(p.value) + 14 > base - 40 ? 0 : y(p.value) + 14, Math.max(24, step), H, (on) => dots[i].setAttribute('r', on ? 8 : 5.5), unit));
}

/** Amounts side by side: the same kind of points as bars from a base line. */
export function columns(into, points, label) {
  const H = 128, top = 22, base = H - 26;
  const { svg, width, tip } = frame(into, H, label);
  const slot = Math.min(96, width / points.length), bar = Math.min(24, slot - 2), x = (i) => slot * i + slot / 2;
  svg.append(s('line', { x1: 0, x2: width, y1: top, y2: top, class: 'grid' }), s('text', { x: width, y: top - 6, 'text-anchor': 'end' }, 'every time'),
    s('line', { x1: 0, x2: width, y1: base, y2: base, class: 'axis' }));
  const bars = points.map((p, i) => {
    const h0 = Math.max(p.value > 0 ? 3 : 0, (p.value / 100) * (base - top)), r = Math.min(4, h0), a = x(i) - bar / 2, b = x(i) + bar / 2, t = base - h0;
    return s('path', { class: 'column', d: h0 ? `M${a} ${base}V${t + r}Q${a} ${t} ${a + r} ${t}H${b - r}Q${b} ${t} ${b} ${t + r}V${base}Z` : '' });
  });
  svg.append(...bars);
  dates(svg, points, x, H - 6);
  points.forEach((p, i) => target(svg, tip, p, x(i), 0, slot, H, (on) => bars[i].classList.toggle('on', on)));
}
