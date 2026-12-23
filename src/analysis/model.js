// A player made by arithmetic, with known body angles. The app draws its basic
// swing and pitch from it, and the tests put in one mistake at a time to check
// that the coach finds that one. Lengths are in metres, x runs toward the
// pitcher or catcher, y up, z away from the camera.
import { LM } from './landmarks.js';

const rad = (d) => (d * Math.PI) / 180;
export const ease = (u) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
export const mix = (a, b, u) => a + (b - a) * u;
export const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const size = (v) => Math.hypot(...v);

/** Middle joint of a two-part limb, bending toward the hint direction. */
function joint(a, b, upper, lower, hint) {
  const d = minus(b, a), n = Math.min(size(d), upper + lower - 1e-4) || 1e-6;
  const u = d.map((v) => v / size(d));
  const along = (upper ** 2 - lower ** 2 + n ** 2) / (2 * n);
  const off = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
  const dot = hint.reduce((s, v, i) => s + v * u[i], 0);
  let side = hint.map((v, i) => v - dot * u[i]);
  side = side.map((v) => v / (size(side) || 1));
  return add(add(a, u, along), side, off);
}

export function frame(t, body, { side, camera }) {
  const lead = side === 'R' ? 'L' : 'R', rear = side;
  const w3 = {};
  const { hips, shoulders, hands, feet, head, handR = hands, handL = hands } = body;
  const line = (c, yaw, tilt, half, name) => {
    const v = [Math.cos(rad(yaw)) * Math.cos(rad(tilt)), Math.sin(rad(tilt)), Math.sin(rad(yaw)) * Math.cos(rad(tilt))];
    w3[name + lead] = add(c, v, half); w3[name + rear] = add(c, v, -half);
  };
  line(shoulders.at, shoulders.yaw, shoulders.tilt, 0.19, 'shoulder');
  line(hips.at, hips.yaw, 0, 0.13, 'hip');
  const wrist = { [lead]: side === 'R' ? handL : handR, [rear]: side === 'R' ? handR : handL };
  for (const s of [lead, rear]) {
    w3['wrist' + s] = wrist[s];
    w3['elbow' + s] = joint(w3['shoulder' + s], wrist[s], 0.28, 0.27, [0, -1, -0.4]);
    const a = feet[s === lead ? 'lead' : 'rear'];
    w3['ankle' + s] = a;
    w3['knee' + s] = joint(w3['hip' + s], a, 0.43, 0.43, [0, 0, -1]);
    w3['heel' + s] = add(a, [0, -0.05, 0.05]);
    w3['toe' + s] = add(a, [0.02, -0.06, -0.15]);
  }
  w3.nose = add(head, [0, 0, -0.1]); w3.earL = head; w3.earR = head;
  const p = new Float32Array(33 * 4), w = new Float32Array(33 * 3);
  const k = camera.zoom, flip = camera.mirror ? -1 : 1, pan = camera.pan * t;
  for (let i = 0; i < 33; i++) p[i * 4 + 3] = 1;
  for (const [name, v] of Object.entries(w3)) {
    p.set([0.9 + flip * v[0] * k + pan, 0.95 - v[1] * k, v[2] * k, 1], LM[name] * 4);
    const c = minus(v, hips.at);
    w.set([flip * c[0], -c[1], c[2]], LM[name] * 3);
  }
  // The bat, for drawing only: its tip and whether it is nearer than the body.
  const tip = body.bat && add(hands, body.bat, 0.84);
  const bat = tip && { x: 0.9 + flip * tip[0] * k + pan, y: 0.95 - tip[1] * k, near: tip[2] < shoulders.at[2] };
  return { t, p, w, jpeg: null, ...(bat ? { bat } : {}) };
}

export const clip = (seconds, fps, make) => Array.from({ length: Math.round(seconds * fps) }, (_, i) => make(i / fps));
export const CAMERA = { zoom: 0.42, mirror: false, pan: 0 };

/** Which way the bat points through the swing: up, back, round to the plate, over. */
function batAt(t) {
  const keys = [[0, [-0.35, 0.92, 0.15]], [1.95, [-0.45, 0.85, 0.25]], [2.06, [-0.95, 0.1, -0.25]], [2.165, [0.3, -0.12, -0.95]], [2.27, [0.9, 0.1, -0.2]], [2.42, [0.1, 0.35, 0.9]], [2.6, [-0.6, 0.1, 0.8]]];
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i++;
  const [[t0, a], [t1, b]] = [keys[i - 1], keys[i]], u = ease((t - t0) / (t1 - t0));
  const v = a.map((x, k) => mix(x, b[k], u));
  return v.map((x) => x / size(v));
}

/** Swing with contact at 2.165 s. Every option left alone is a sound swing. */
export function batter({ side = 'R', fps = 30, slow = 1, camera, stance = 0.62, stride = 0.16, drop = 0, open = 0, cast = 0, lunge = 0, frontKnee = 0, handsLow = 0, lean = 0, run = 0, tall = 0, sink = 0, heel = 0, soft = 0 } = {}) {
  const cam = { ...CAMERA, ...camera };
  // A left-handed batter faces the camera with the pitcher on the other side.
  if (side === 'L') cam.mirror = !cam.mirror;
  return clip(3.2 * slow, fps, (time) => {
    const t = time / slow;
    const step = ease((t - 1.45) / 0.4), turnIn = ease((t - 1.95) / 0.3), swing = ease((t - 2.0) / 0.26), over = ease((t - 2.2) / 0.3);
    const early = ease((t - 1.6) / 0.3);
    const wide = stance + stride * step;
    // run: metres a slapper moves toward the pitcher, back foot crossing over.
    const go = run * ease((t - 1.5) / 0.9), cross = run ? ease((t - 1.5) / 0.35) * 0.75 : 0;
    const front = wide - stance / 2 + go * 0.6, back = -stance / 2 + cross + go * 0.6;
    const at = mix(0.42, 0.56, turnIn) + lunge * early;
    const hipX = run ? go + 0.05 : mix(back, front, at);
    const hipY = 0.86 + tall - (frontKnee + sink) * turnIn;
    const tip = mix(0, -6 + lean, turnIn);
    const c = [hipX + 0.5 * Math.sin(rad(tip)), hipY + 0.5 * Math.cos(rad(tip)), 0];
    const yaw = mix(mix(-12, -12 + open, early), 80, turnIn);
    const tilt = mix(0, 8 + drop, ease((t - 1.95) / 0.12));
    const from = [-0.27, 0.02 - handsLow, -0.12], to = [0.36, -0.3, -0.3].map((v) => v * (1 - soft)), end = [0.12, 0.22, 0.3];
    const bulge = Math.sin(Math.PI * Math.min(1, swing)) * (0.05 + cast);
    let h = from.map((v, i) => mix(v, to[i], swing));
    h = add(h, [0, 0, -1], bulge);
    h = h.map((v, i) => mix(v, end[i], over));
    return frame(time, {
      hips: { at: [hipX, hipY, 0], yaw: mix(0, 75, turnIn) },
      shoulders: { at: c, yaw, tilt },
      hands: add(c, h),
      feet: { lead: [front, 0.08 + 0.06 * Math.sin(Math.PI * step), 0], rear: [back + heel * 0.7 * turnIn, 0.08 + heel * turnIn, 0] },
      head: add(c, [0, 0.25, 0]),
      bat: batAt(t),
    }, { side, camera: cam });
  });
}

/** Windmill pitch with release at 2.0 s. */
export function pitcher({ side = 'R', fps = 30, slow = 1, camera, stride = 0.95, bend = 0, drop = 0, frontKnee = 0, bentArm = 0, firm = 0 } = {}) {
  const cam = { ...CAMERA, ...camera };
  if (side === 'L') cam.mirror = !cam.mirror;
  return clip(3 * slow, fps, (time) => {
    const t = time / slow;
    const go = ease((t - 1.3) / 0.52), done = ease((t - 1.8) / 0.18);
    // Arm: hanging, up in front, over the top at 1.78 s, down to the hip at 2.0 s.
    const turnAt = t < 1.4 ? 0 : t < 1.78 ? 180 * ((t - 1.4) / 0.38) ** 1.4 : Math.min(360 + 70 * ease((t - 2) / 0.2), 180 + 180 * ((t - 1.78) / 0.22));
    const front = 0.12 + stride * go;
    const hipX = 0.03 + front * 0.52 * go + 0.06 * done;
    const hipY = 0.86 - 0.08 * go + firm * done - frontKnee * done;
    const tip = mix(0, bend, done);
    const c = [hipX + 0.5 * Math.sin(rad(tip)), hipY + 0.5 * Math.cos(rad(tip)), 0];
    // The throwing shoulder is nearest the camera at the start (chest forward).
    const yaw = mix(mix(90, 5, go), 30, done);
    const tilt = mix(0, drop, done);
    const reach = 0.54 - bentArm;
    const sh = [c[0] - 0.19 * Math.cos(rad(yaw)) * Math.cos(rad(tilt)), c[1] - 0.19 * Math.sin(rad(tilt)), -0.19 * Math.sin(rad(yaw))];
    const arm = add(sh, [Math.sin(rad(turnAt)) * reach, -Math.cos(rad(turnAt)) * reach, -0.03]);
    const other = add(c, [0.25, -0.2, 0.1]);
    return frame(time, {
      hips: { at: [hipX, hipY, 0], yaw: mix(mix(90, 10, go), 35, done) },
      shoulders: { at: c, yaw, tilt },
      handR: side === 'R' ? arm : other, handL: side === 'R' ? other : arm,
      feet: { lead: [front, 0.08 + 0.12 * Math.sin(Math.PI * go), 0], rear: [0.12 * done, 0.08, 0] },
      head: add(c, [0, 0.25, 0]),
    }, { side, camera: cam });
  });
}

/**
 * A sound swing and pitch to start from before there is a goal video. The
 * numbers were set so that good players of different builds come out close.
 */
export const BASICS = {
  hitting: { name: 'Basic swing', make: (side, fps) => batter({ side, fps, stance: 0.54, stride: 0.14, tall: 0.03, sink: 0.03, heel: 0.04, drop: 4, open: -8, soft: 0.12 }) },
  pitching: { name: 'Basic pitch', make: (side, fps) => pitcher({ side, fps, firm: 0.085, stride: 0.82 }) },
};
