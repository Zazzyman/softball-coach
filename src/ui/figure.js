import { BONES, LM } from '../analysis/landmarks.js';
import { KEY_MOMENT } from '../analysis/checks.js';

export const COLOURS = { body: '#dff02a', goal: '#ffffff', fault: '#ff3b30', bat: '#5cc8ff' };
export const POINTS = [...new Set(BONES.flat())];

/**
 * Draws a body as lines. toPx maps a point { x, y } in picture heights to
 * canvas pixels. mark: names of joints to ring as the thing to fix.
 */
export function drawBody(ctx, p, toPx, { colour = COLOURS.body, width = 4, mark = [], dashed = false, alpha = 1 } = {}) {
  if (!p) return;
  const at = (k) => toPx({ x: p[k * 4], y: p[k * 4 + 1] });
  const seen = (k) => p[k * 4 + 3] > 0.3;
  const marked = new Set(mark.map((n) => LM[n]));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.setLineDash(dashed ? [width * 1.8, width * 1.8] : []);
  const line = (a, b, w, c) => {
    const [ax, ay] = at(a), [bx, by] = at(b);
    ctx.lineWidth = w; ctx.strokeStyle = c;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  };
  for (const [a, b] of BONES) if (seen(a) && seen(b)) line(a, b, width * 1.9, 'rgba(20,20,12,.55)');
  for (const [a, b] of BONES) if (seen(a) && seen(b)) line(a, b, width, marked.has(a) && marked.has(b) ? COLOURS.fault : colour);
  ctx.setLineDash([]);
  if (!dashed) {
    for (const k of POINTS) {
      if (!seen(k)) continue;
      const [x, y] = at(k);
      ctx.beginPath(); ctx.arc(x, y, width * 0.95, 0, 7);
      ctx.fillStyle = colour; ctx.fill();
    }
  }
  for (const k of marked) {
    const [x, y] = at(k);
    ctx.beginPath(); ctx.arc(x, y, width * 3, 0, 7);
    ctx.lineWidth = width; ctx.strokeStyle = COLOURS.fault; ctx.stroke();
  }
  ctx.restore();
}

/** The barrel's path so far as a line, with the rest of it faint, and the ball. */
function drawPath(ctx, { bat, from, to }, i, px, width) {
  const pts = [];
  if (bat.clear) bat.tips.forEach((t, k) => { if (t && k >= from && k <= to) pts.push([k, ...px({ x: t[0], y: t[1] })]); });
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  const line = (list, colour, w) => {
    ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.beginPath();
    list.forEach(([k, x, y], n) => (n && k - list[n - 1][0] <= 4 ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  };
  line(pts, 'rgba(92,200,255,.4)', width);
  const done = pts.filter(([k]) => k <= i);
  line(done, 'rgba(10,20,30,.55)', width * 2.2);
  line(done, COLOURS.bat, width * 1.3);
  if (done.length) { const [, x, y] = done.at(-1); ctx.fillStyle = COLOURS.bat; ctx.beginPath(); ctx.arc(x, y, width * 1.7, 0, 7); ctx.fill(); }
  if (bat.ball) {
    const [x, y] = px(bat.ball), r = Math.max(width * 2, px({ x: bat.ball.size, y: 0 })[0] * 0.65);
    ctx.lineWidth = width * 0.9; ctx.strokeStyle = COLOURS.bat; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

/** The goal's body moved, scaled and turned to stand where the player stands. */
export function fitBody(goalP, goalClip, mineP, mineClip) {
  if (!goalP || !mineP) return null;
  const mid = (p, a, b, c) => (p[a * 4 + c] + p[b * 4 + c]) / 2;
  const k = mineClip.analysis.scale / goalClip.analysis.scale;
  const flip = mineClip.analysis.dir === goalClip.analysis.dir ? 1 : -1;
  // Feet stay on the ground: line up under the hips, level with the lower foot.
  const low = (p) => Math.max(p[LM.ankleL * 4 + 1], p[LM.ankleR * 4 + 1]);
  const gx = mid(goalP, LM.hipL, LM.hipR, 0), mx = mid(mineP, LM.hipL, LM.hipR, 0);
  const gy = low(goalP), my = low(mineP);
  const out = goalP.slice();
  for (let i = 0; i < 33; i++) {
    out[i * 4] = mx + (goalP[i * 4] - gx) * k * flip;
    out[i * 4 + 1] = my + (goalP[i * 4 + 1] - gy) * k;
  }
  return out;
}

/** Shows single frames of a clip, or the part of them inside box, on a canvas. */
export class ClipView {
  constructor(clip, { flip = false, box = { x: 0, y: 0, w: 1, h: 1 } } = {}) {
    this.clip = clip;
    this.flip = flip;
    this.box = box;
    this.zoom = Math.max(1, 560 / (box.h * clip.height)); // keeps lines crisp when zoomed in
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(box.w * clip.width * this.zoom);
    this.canvas.height = Math.round(box.h * clip.height * this.zoom);
    this.ctx = this.canvas.getContext('2d');
    this.pictures = new Map();
    this.want = -1;
  }

  picture(i) {
    if (!this.pictures.has(i)) {
      const blob = this.clip.frames[i].jpeg;
      this.pictures.set(i, new Promise((resolve) => {
        const img = new Image(), url = URL.createObjectURL(blob);
        // One that did not open is asked for afresh the next time it is shown.
        img.onload = img.onerror = () => { URL.revokeObjectURL(url); if (!img.naturalWidth) this.pictures.delete(i); resolve(img); };
        img.src = url;
      }));
    }
    return this.pictures.get(i);
  }

  /** Loads every picture so that play and scrubbing are smooth. */
  async ready() { await Promise.all(this.clip.frames.map((_, i) => this.picture(i))); }

  /** path: { bat, from, to } draws where the barrel went, up to frame i; over(ctx, px, width) draws last. */
  async show(i, { mark = [], ghost = null, body = true, path = null, over = null } = {}) {
    this.want = i;
    const img = await this.picture(i);
    if (this.want !== i) return;
    const { ctx, canvas, clip, box, zoom } = this, H = clip.height, W = clip.width;
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (this.flip) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    ctx.scale(zoom, zoom);
    ctx.translate(-box.x * W, -box.y * H);
    if (img.naturalWidth) ctx.drawImage(img, 0, 0, W, H);
    const px = ({ x, y }) => [x * H, y * H];
    const width = Math.max(1.2, Math.min(6, (clip.analysis.scale * H) / 26));
    if (ghost) drawBody(ctx, ghost, px, { colour: COLOURS.goal, width, dashed: true, alpha: 0.95 });
    if (body) drawBody(ctx, clip.frames[i].p, px, { width, mark });
    if (path) drawPath(ctx, path, i, px, width);
    over?.(ctx, px, (box.h * H) / 95);
    ctx.restore();
  }

  dispose() { this.pictures.clear(); this.want = -2; }
}

/**
 * The part of the picture around the player over a whole clip, as shares of
 * its size, so views can zoom in on them.
 */
export function bounds(clip, pad = 0.18) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of clip.frames) {
    if (!f.p) continue;
    for (const k of [LM.nose, ...POINTS]) {
      if (f.p[k * 4 + 3] < 0.4) continue;
      x0 = Math.min(x0, f.p[k * 4]); x1 = Math.max(x1, f.p[k * 4]);
      y0 = Math.min(y0, f.p[k * 4 + 1]); y1 = Math.max(y1, f.p[k * 4 + 1]);
    }
  }
  if (!isFinite(x0)) return { x: 0, y: 0, w: 1, h: 1 };
  const aspect = clip.width / clip.height, m = (y1 - y0) * pad;
  const a = Math.max(0, (x0 - m) / aspect), b = Math.min(1, (x1 + m) / aspect);
  const c = Math.max(0, y0 - m * 1.4), d = Math.min(1, y1 + m);
  return { x: a, y: c, w: b - a, h: d - c };
}

/** Widens a box to a wanted shape (width over height in pixels) where it can. */
export function shaped(box, clip, shape) {
  let w = box.w * clip.width, h = box.h * clip.height;
  if (w / h < shape) w = Math.min(clip.width, h * shape); else h = Math.min(clip.height, w / shape);
  const mx = (box.x + box.w / 2) * clip.width, foot = (box.y + box.h) * clip.height;
  const x = Math.min(clip.width - w, Math.max(0, mx - w / 2)), y = Math.min(clip.height - h, Math.max(0, foot - h));
  return { x: x / clip.width, y: y / clip.height, w: w / clip.width, h: h / clip.height };
}

const LINE_UP = {
  hitting: ['stance', 'plant', 'contact', 'finish'], slapping: ['stance', 'launch', 'contact', 'finish'],
  bunting: ['stance', 'square', 'hold', 'finish'], pitching: ['set', 'top', 'release', 'finish'],
};

/** Lines up two clips: for a moment in `from`, the matching time in `to`. */
export function matchTime(from, to, time) {
  const keys = LINE_UP[from.sport];
  const pts = [];
  for (const k of keys) {
    const a = from.times[k], b = to.times[k], last = pts.at(-1);
    if (!last || (a > last[0] + 0.02 && b > last[1] + 0.02)) pts.push([a, b]);
    else if (k === KEY_MOMENT[from.sport]) pts[pts.length - 1] = [a, b];
  }
  const rate = (to.stretch ?? 1) / (from.stretch ?? 1);
  if (time <= pts[0][0]) return pts[0][1] + (time - pts[0][0]) * rate;
  for (let i = 1; i < pts.length; i++) {
    const [a0, b0] = pts[i - 1], [a1, b1] = pts[i];
    if (time <= a1) return b0 + ((time - a0) / (a1 - a0)) * (b1 - b0);
  }
  return pts.at(-1)[1] + (time - pts.at(-1)[0]) * rate;
}

export function frameAt(clip, time) {
  let best = 0;
  for (let i = 1; i < clip.frames.length; i++) if (Math.abs(clip.frames[i].t - time) < Math.abs(clip.frames[best].t - time)) best = i;
  return best;
}

/** The part of a clip in which the bat is worth drawing. */
export function batPath(clip) {
  if (!clip.bat || !(clip.bat.clear || clip.bat.ball)) return null;
  const { times: t, stretch } = clip.analysis;
  return { bat: clip.bat, from: frameAt(clip, t.launch - 0.1 * stretch), to: frameAt(clip, t.contact + 0.1 * stretch) };
}
