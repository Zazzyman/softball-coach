// The app's own swing and pitch, for anyone who has no goal video yet. They are
// kept like any other goal. The player was rendered once from the same model the
// coach measures; without a connection a plain drawing takes its place.
import { BASICS } from '../analysis/model.js';
import { MOVES } from '../analysis/moves.js';
import { LM, sideOf } from '../analysis/landmarks.js';
import { toJpeg } from '../pose/extract.js';
import { packClip } from './add.js';
import { h, toast } from './dom.js';
import { goalFor, load, save, sideFor } from '../store.js';

const W = 960, H = 600, FPS = 45;
const LOOK = 2, ART = { hitting: 'swing', pitching: 'pitch' };
const INK = '#0a1f19', SHIRT = '#17694d', PANTS = '#eef2ea', SKIN = '#c08a66', SOCK = '#17694d';

/** A button that adds the basic goal, then calls done. */
export function basicButton(sport, who, done, kind = 'plain') {
  const text = `Start with a basic ${MOVES[sport].rep}`;
  const button = h(`button.${kind}`, { type: 'button', onclick: async () => {
    button.disabled = true;
    button.textContent = 'Getting it ready…';
    try { await addBasic(sport, sideFor(sport, who), who.id); done(); } catch (e) {
      console.error(e);
      button.disabled = false;
      button.textContent = text;
      toast('It could not be saved. Your browser may be out of space.');
    }
  } }, text);
  return button;
}

/** The pictures of the app's player for one move, or null when they cannot be had. */
async function figures(sport) {
  try {
    const [file, back] = await Promise.all([fetch(`art/${ART[sport]}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))), picture('art/park.webp')]);
    const size = new DataView(file).getUint32(0, true), { frames, width } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size))), from = 4 + size;
    const parts = new Map(frames.map(([i, x, y, w, h0, at, length]) => [i, { x, y, w, h: h0, blob: new Blob([new Uint8Array(file, from + at, length)], { type: 'image/webp' }) }]));
    return {
      async paint(ctx, t, mirror) {
        const part = parts.get(Math.round(t * FPS));
        if (!part) throw new Error(`no picture for ${t}`);
        const url = URL.createObjectURL(part.blob);
        try {
          const img = await picture(url);
          ctx.save();
          // A left-handed player is the same one seen in a mirror.
          if (mirror) { ctx.translate(width, 0); ctx.scale(-1, 1); }
          ctx.drawImage(back, 0, 0);
          ctx.drawImage(img, part.x, part.y, part.w, part.h);
          ctx.restore();
        } finally { URL.revokeObjectURL(url); }
      },
    };
  } catch (e) { console.warn('drawing the player instead', e); return null; }
}
const picture = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(src));
  img.src = src;
});

/**
 * The app's player going through a move, to show how it should look: like a
 * clip, but painted straight from its pictures. Null where they are not to be had.
 */
export async function demo(sport, side) {
  const shown = BASICS[sport] && await figures(sport);
  if (!shown) return null;
  const all = BASICS[sport].make(side, FPS), analysis = MOVES[sport].analyze(all, { side }), { times } = analysis;
  const frames = all.filter((f) => f.t >= Math.min(...Object.values(times)) - 0.3 && f.t <= times.finish + 0.4);
  return { width: 1024, height: 640, analysis, frames, paint: (ctx, i) => shown.paint(ctx, frames[i].t, side === 'L') };
}

/** Makes the basic goal for a sport and saves it as the one in use. */
async function addBasic(sport, side, player) {
  const { name, make } = BASICS[sport], result = MOVES[sport].analyze(make(side, FPS), { side });
  if (!result.ok) throw new Error(result.reason);
  const { size, frames, look } = await pictures(sport, side, result);
  const clip = await packClip({ kind: 'goal', side, source: 'upload', clip: { ...size, frames }, result: { ...result, basic: true } });
  clip.frames = clip.frames.filter((f) => f.jpeg).map(({ t, p, w, jpeg }) => ({ t, p, w, jpeg }));
  await save({ ...clip, name, player, look, bat: { v: 1, clear: false, metrics: {}, tips: [] } });
  return clip.id;
}

/** Every frame of the move with its picture: the app's player, or a plain drawing without a connection. */
async function pictures(sport, side, result) {
  const shown = await figures(sport);
  if (shown) { try { return await paintAll(sport, side, result, shown); } catch (e) { console.warn('drawing the player instead', e); } }
  return paintAll(sport, side, result, null);
}
async function paintAll(sport, side, result, shown) {
  const frames = BASICS[sport].make(side, FPS), { release } = result.times;
  const canvas = document.createElement('canvas'), size = shown ? { width: 1024, height: 640 } : { width: W, height: H };
  Object.assign(canvas, size);
  const ctx = canvas.getContext('2d');
  let hand = null;
  for (const f of frames) {
    if (f.t < Math.min(...Object.values(result.times)) - 0.3 || f.t > result.times.finish + 0.4) continue;
    if (shown) await shown.paint(ctx, f.t, side === 'L');
    else {
      const s = sideOf(side), at = [f.p[s.wrist * 4] * H, f.p[s.wrist * 4 + 1] * H];
      if (!release || f.t <= release) hand = at;
      const gone = release ? Math.max(0, f.t - release) * 1500 * result.dir : 0;
      draw(ctx, f, side, release && [hand[0] + gone, hand[1] - Math.abs(gone) * 0.03 + 6]);
    }
    f.jpeg = await toJpeg(canvas, 0.82);
  }
  return { size, frames, look: shown ? LOOK : 0 };
}

/**
 * Basic goals from before the app had its own player get the new pictures.
 * Everything measured stays as it was, and so does every rep compared with it.
 */
export async function renewBasic(goal) {
  if (!goal?.analysis.basic || goal.look === LOOK) return false;
  const clip = await load(goal.id), { size, frames, look } = await pictures(clip.sport, clip.side, clip.analysis);
  if (look !== LOOK) return false;
  const near = new Map(frames.filter((f) => f.jpeg).map((f) => [Math.round(f.t * FPS), f.jpeg]));
  if (!clip.frames.every((f) => near.has(Math.round(f.t * FPS)))) return false;
  const kept = clip.frames.map((f) => ({ ...f, jpeg: near.get(Math.round(f.t * FPS)) }));
  const { thumb } = await packClip({ kind: 'goal', side: clip.side, source: 'upload', clip: { ...size, frames: kept }, result: clip.analysis });
  // Saving a goal puts it in use, so leave it for later if another one was picked meanwhile.
  if ((await goalFor(clip.sport))?.id !== clip.id) return false;
  await save({ ...clip, ...size, frames: kept, thumb, look });
  return true;
}

function draw(ctx, { p, bat }, side, ball) {
  const at = (k) => [p[k * 4] * H, p[k * 4 + 1] * H];
  const mid = (a, b, u = 0.5) => a.map((v, i) => v + (b[i] - v) * u);
  ctx.fillStyle = '#0e3b2e'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#0a2a22'; ctx.fillRect(0, 0, W, 330);
  ctx.fillStyle = '#6e3a22'; ctx.fillRect(0, 400, W, 200);
  ctx.lineCap = ctx.lineJoin = 'round';
  const line = (pts, width, colour) => {
    for (const [w, c] of [[width + 7, INK], [width, colour]]) {
      ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  };
  const near = sideOf(side), far = sideOf(side === 'R' ? 'L' : 'R');
  const leg = (s) => {
    const hip = at(s.hip), knee = at(s.knee), ankle = at(s.ankle), calf = mid(knee, ankle, 0.55);
    line([knee, ankle], 21, SOCK);
    line([hip, knee, calf], 31, PANTS);
    line([mid(at(s.heel), ankle, 0.2), at(s.toe)], 17, INK);
  };
  const arm = (s) => {
    const shoulder = at(s.shoulder), elbow = at(s.elbow), wrist = at(s.wrist);
    line([shoulder, elbow, wrist], 16, SKIN);
    line([shoulder, mid(shoulder, elbow, 0.75)], 23, SHIRT);
  };
  const stick = () => {
    if (!bat) return;
    const hands = mid(at(LM.wristL), at(LM.wristR)), tip = [bat.x * H, bat.y * H];
    line([hands, tip], 8, '#f0d9a0');
    line([mid(hands, tip, 0.5), tip], 16, '#f0d9a0');
  };
  leg(far); leg(near);
  if (bat && !bat.near) stick();
  arm(far);
  // The shirt runs from the shoulders to the hips.
  const box = [at(LM.shoulderL), at(LM.shoulderR), at(LM.hipR), at(LM.hipL)];
  for (const [w, c] of [[45, INK], [38, SHIRT]]) {
    ctx.lineWidth = w; ctx.strokeStyle = ctx.fillStyle = c; ctx.beginPath();
    box.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath(); ctx.stroke(); ctx.fill();
  }
  line([at(LM.hipL), at(LM.hipR)], 27, PANTS);
  const neck = mid(at(LM.shoulderL), at(LM.shoulderR)), head = at(LM.earL);
  line([neck, head], 17, SKIN);
  const disc = ([x, y], r, colour) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = colour; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke(); };
  disc(head, 28, SKIN);
  ctx.beginPath(); ctx.arc(head[0], head[1] - 2, 30, Math.PI, 0); ctx.closePath(); ctx.fillStyle = SHIRT; ctx.fill(); ctx.stroke();
  arm(near);
  if (bat?.near) stick();
  if (ball && ball[0] > -20 && ball[0] < W + 20) disc(ball, 12, '#dff02a');
}
