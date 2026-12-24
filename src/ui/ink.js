// Drawing on a video, the way coaches do. A drawing belongs to one frame and is
// kept as lines, each { tool, colour, pts }, with pts in picture heights.
import { h, icon, iconButton } from './dom.js';
import { ClipView } from './figure.js';
import { handOver } from './send.js';
import { toJpeg } from '../pose/extract.js';

export const INKS = [['Yellow', '#dff02a'], ['White', '#ffffff'], ['Red', '#ff3b30']];
const TOOLS = [['pen', 'Pen', 'pen'], ['line', 'Straight line', 'ruler'], ['ring', 'Circle', 'ring']];

/** px maps { x, y } in picture heights to canvas units; width is the pen's. */
export function drawInk(ctx, lines, px, width) {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { tool, colour, pts } of lines) {
    const at = [];
    for (let i = 0; i + 1 < pts.length; i += 2) at.push(px({ x: pts[i], y: pts[i + 1] }));
    if (!at.length) continue;
    const [[ax, ay]] = at, [bx, by] = at.at(-1);
    ctx.beginPath();
    if (tool === 'ring') ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.max(1, Math.abs(bx - ax) / 2), Math.max(1, Math.abs(by - ay) / 2), 0, 0, Math.PI * 2);
    else {
      ctx.moveTo(ax, ay);
      if (tool === 'line' || at.length < 3) ctx.lineTo(bx + 0.01, by);
      else {
        // Through the middle of each step, so that a quick stroke comes out round.
        for (let i = 1; i < at.length - 1; i++) ctx.quadraticCurveTo(at[i][0], at[i][1], (at[i][0] + at[i + 1][0]) / 2, (at[i][1] + at[i + 1][1]) / 2);
        ctx.lineTo(bx, by);
      }
    }
    for (const [w, c] of [[width * 1.7, 'rgba(6,26,21,.5)'], [width, INKS[colour]?.[1] ?? INKS[0][1]]]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); }
  }
  ctx.restore();
}

let tool = 'pen', colour = 0; // as they were left

/** Opens one frame to draw on. Resolves the lines to keep, or null when nothing changed. */
export function board({ clip, box, i, lines: before = [], name, title }) {
  return new Promise((resolve) => {
    let lines = [...before], now = null, pointer = null;
    const view = new ClipView(clip, { box }), { canvas } = view, top = h('canvas', { width: canvas.width, height: canvas.height, class: 'ink' }), ctx = top.getContext('2d');
    const H = clip.height, k = view.zoom, width = canvas.height / 95;
    const px = ({ x, y }) => [(x * H - box.x * clip.width) * k, (y * H - box.y * H) * k];
    const at = (e) => {
      const r = top.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * canvas.width, y = ((e.clientY - r.top) / r.height) * canvas.height;
      return [(x / k + box.x * clip.width) / H, (y / k + box.y * H) / H].map((v) => Math.round(v * 1e4) / 1e4);
    };
    const paint = () => {
      ctx.clearRect(0, 0, top.width, top.height);
      drawInk(ctx, now ? [...lines, now] : lines, px, width);
      undo.disabled = clear.disabled = !lines.length;
      hint.hidden = !!lines.length || !!now;
    };
    const down = (e) => {
      if (pointer !== null) return; // a second finger, or the side of the hand
      e.preventDefault();
      pointer = e.pointerId;
      top.setPointerCapture?.(pointer);
      now = { tool, colour, pts: at(e) };
      paint();
    };
    const move = (e) => {
      if (e.pointerId !== pointer) return;
      const p = at(e), { pts } = now;
      if (tool !== 'pen') now.pts = [...pts.slice(0, 2), ...p];
      else if (Math.hypot(p[0] - pts.at(-2), p[1] - pts.at(-1)) > 0.004 && pts.length < 1200) pts.push(...p);
      paint();
    };
    const up = (e) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      const { pts } = now, long = Math.hypot(pts.at(-2) - pts[0], pts.at(-1) - pts[1]);
      // A tap by mistake with the line or the circle leaves nothing behind.
      if (lines.length < 60 && (tool === 'pen' ? pts.length > 2 : long > 0.012)) lines.push(now);
      now = null;
      paint();
    };
    for (const [type, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]) top.addEventListener(type, f);

    const undo = iconButton('undo', 'Take the last one back', () => { lines.pop(); paint(); });
    const clear = iconButton('trash', 'Clear the drawing', () => { lines = []; paint(); });
    const hint = h('p.ink-hint', { 'aria-hidden': 'true' }, 'Draw with your finger');
    const group = (label, list) => h('div.ink-group', { role: 'group', 'aria-label': label }, list);
    const pick = (button, set) => { button.addEventListener('click', () => { set(); for (const b of button.parentNode.children) b.setAttribute('aria-pressed', String(b === button)); }); return button; };
    const tools = group('What to draw', TOOLS.map(([id, text, picture]) => pick(h('button.round', { type: 'button', title: text, 'aria-label': text, 'aria-pressed': String(id === tool) }, icon(picture)), () => { tool = id; })));
    const inks = group('Colour', INKS.map(([text, value], n) => pick(h('button.round.dot', { type: 'button', title: text, 'aria-label': text, 'aria-pressed': String(n === colour) }, h('i', { style: { background: value } })), () => { colour = n; })));
    const send = () => handOver({ title: 'Send this picture', name, text: 'It shows the video of the player, so only send it to people who may see it.', message: title,
      make: async () => { const out = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }), o = out.getContext('2d'); o.drawImage(canvas, 0, 0); o.drawImage(top, 0, 0); return { blob: await toJpeg(out, 0.9), ext: 'jpg', preview: 'image' }; } });

    const el = h('dialog.board', { 'aria-label': 'Draw on this frame', onclose: () => { el.remove(); view.dispose(); resolve(JSON.stringify(lines) === JSON.stringify(before) ? null : lines); } },
      h('div.board-top', {}, iconButton('share', 'Send this picture', send), h('strong', {}, 'Draw on it'), h('button.main', { type: 'button', onclick: () => el.close() }, 'Done')),
      h('div.board-view', {}, h('div.board-frame', { style: { aspectRatio: `${canvas.width} / ${canvas.height}` } }, canvas, top, hint)),
      h('div.board-tools', {}, tools, inks, h('div.ink-group', {}, undo, clear)));
    el.querySelector('.board-frame').style.setProperty('--shape', canvas.width / canvas.height);
    document.body.append(el);
    el.showModal();
    view.show(i, { body: false }).catch((e) => console.error(e));
    paint();
  });
}
