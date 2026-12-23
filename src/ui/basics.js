// The app's own swing and pitch, drawn frame by frame, for anyone who has no
// goal video yet. They are kept like any other goal.
import { BASICS } from '../analysis/model.js';
import { MOVES } from '../analysis/moves.js';
import { LM, sideOf } from '../analysis/landmarks.js';
import { toJpeg } from '../pose/extract.js';
import { packClip } from './add.js';
import { h, toast } from './dom.js';
import { save, sideFor } from '../store.js';

const W = 960, H = 600, FPS = 45;
const INK = '#1c1d12', SHIRT = '#c8102e', PANTS = '#f4f2e4', SKIN = '#c98f66', SOCK = '#1c1d12';

/** A button that adds the basic goal, then calls done. */
export function basicButton(sport, who, done, kind = 'plain') {
  const text = `Start with a basic ${MOVES[sport].rep}`;
  const button = h(`button.${kind}`, { type: 'button', onclick: async () => {
    button.disabled = true;
    button.textContent = 'Drawing it…';
    try { await addBasic(sport, sideFor(sport, who), who.id); done(); } catch (e) {
      console.error(e);
      button.disabled = false;
      button.textContent = text;
      toast('It could not be saved. Your browser may be out of space.');
    }
  } }, text);
  return button;
}

/** Makes the basic goal for a sport and saves it as the one in use. */
async function addBasic(sport, side, player) {
  const { name, make } = BASICS[sport], frames = make(side, FPS);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const result = MOVES[sport].analyze(frames, { side });
  if (!result.ok) throw new Error(result.reason);
  const { release } = result.times;
  let hand = null;
  for (const f of frames) {
    if (f.t < Math.min(...Object.values(result.times)) - 0.3 || f.t > result.times.finish + 0.4) continue;
    const s = sideOf(side), at = [f.p[s.wrist * 4] * H, f.p[s.wrist * 4 + 1] * H];
    if (!release || f.t <= release) hand = at;
    const gone = release ? Math.max(0, f.t - release) * 1500 * result.dir : 0;
    draw(ctx, f, side, release && [hand[0] + gone, hand[1] - Math.abs(gone) * 0.03 + 6]);
    f.jpeg = await toJpeg(canvas, 0.8);
  }
  const clip = await packClip({ kind: 'goal', side, source: 'upload', clip: { width: W, height: H, frames }, result: { ...result, basic: true } });
  clip.frames = clip.frames.filter((f) => f.jpeg).map(({ t, p, w, jpeg }) => ({ t, p, w, jpeg }));
  await save({ ...clip, name, player, bat: { v: 1, clear: false, metrics: {}, tips: [] } });
  return clip.id;
}

function draw(ctx, { p, bat }, side, ball) {
  const at = (k) => [p[k * 4] * H, p[k * 4 + 1] * H];
  const mid = (a, b, u = 0.5) => a.map((v, i) => v + (b[i] - v) * u);
  ctx.fillStyle = '#7fa94b'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2f5a35'; ctx.fillRect(0, 0, W, 230);
  ctx.fillStyle = '#e6f531'; ctx.fillRect(0, 0, W, 9);
  ctx.fillStyle = '#c9783f'; ctx.fillRect(0, 470, W, 130);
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
  if (ball && ball[0] > -20 && ball[0] < W + 20) disc(ball, 12, '#e6f531');
}
