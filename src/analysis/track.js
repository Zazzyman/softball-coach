import { LM } from './landmarks.js';

const N = 33;
const MAX_GAP = 0.25; // seconds of lost tracking that may be bridged

/**
 * A clip's body positions over time, cleaned for measuring: short gaps are
 * bridged and jitter is smoothed without shifting anything in time.
 *
 * frames: [{ t, p, w }] with t in seconds, p = 33 x [x, y, z, visibility] in
 * units of picture height (y down), w = 33 x [x, y, z] in metres around the
 * hips. p and w are null where nobody was found.
 */
export class Track {
  constructor(frames, { smooth = 0.02 } = {}) {
    this.n = frames.length;
    this.t = Float64Array.from(frames, (f) => f.t);
    this.seen = frames.map((f) => !!f.p);
    this.p = channels(frames, 'p', 4);
    this.w = channels(frames, 'w', 3);
    unswapLegs(this.seen, this.p, this.w);
    this.ok = bridge(this.t, this.seen, this.p, this.w);
    this.jumps = jumps(this.t, this.seen, this.p);
    const steps = [];
    for (let i = 1; i < this.n; i++) steps.push(this.t[i] - this.t[i - 1]);
    this.dt = steps.length ? median(steps) : 1 / 30;
    if (smooth > 0) {
      const sigma = Math.max(smooth, this.dt * 0.55);
      this.p = gauss(this.t, this.ok, this.p, 4, sigma, 3);
      this.w = gauss(this.t, this.ok, this.w, 3, sigma, 3);
    }
  }

  /** Picture position of body point k at frame i. */
  P(i, k) { const a = this.p[i], j = k * 4; return { x: a[j], y: a[j + 1] }; }
  /** Position in metres of body point k at frame i. */
  W(i, k) { const a = this.w[i], j = k * 3; return { x: a[j], y: a[j + 1], z: a[j + 2] }; }
  vis(i, k) { return this.p[i][k * 4 + 3]; }

  midP(i, a, b) { return mid(this.P(i, a), this.P(i, b)); }
  hips(i) { return this.midP(i, LM.hipL, LM.hipR); }
  shoulders(i) { return this.midP(i, LM.shoulderL, LM.shoulderR); }
  torso(i) { return dist(this.shoulders(i), this.hips(i)); }

  /** Both hands together, leaning on whichever wrist is seen better. */
  hands(i) {
    const l = this.P(i, LM.wristL), r = this.P(i, LM.wristR);
    const vl = this.vis(i, LM.wristL) + 0.05, vr = this.vis(i, LM.wristR) + 0.05;
    const s = vl + vr;
    return { x: (l.x * vl + r.x * vr) / s, y: (l.y * vl + r.y * vr) / s };
  }

  /** Typical torso length in the picture, the ruler for everything else. */
  scale(a = 0, b = this.n - 1) {
    const v = [];
    for (let i = a; i <= b; i++) if (this.ok[i]) v.push(this.torso(i));
    return v.length ? quantile(v, 0.6) : NaN;
  }

  /** True where tracking hopped from one person to another between two frames. */
  jumped(a, b) { return this.jumps.some((i) => i > a && i <= b); }

  /** Whether some points were in sight for most of a stretch of the clip. */
  clear(points, a, b) {
    const all = [];
    for (let i = a; i <= b; i++) all.push(i);
    const seen = all.filter((i) => this.seen[i]).length / all.length;
    return seen > 0.55 && this.confidence(points, all) > 0.3;
  }

  indexAt(time) {
    let best = 0;
    for (let i = 1; i < this.n; i++) if (Math.abs(this.t[i] - time) < Math.abs(this.t[best] - time)) best = i;
    return best;
  }

  /** Mean visibility of some points over some frames, 0 to 1. */
  confidence(points, indexes) {
    let s = 0, c = 0;
    for (const i of indexes) {
      if (!this.ok[i]) { c += points.length; continue; }
      for (const k of points) { s += this.vis(i, k) * (this.seen[i] ? 1 : 0.5); c++; }
    }
    return c ? s / c : 0;
  }
}

function channels(frames, key, width) {
  return frames.map((f) => (f[key] ? Float64Array.from(f[key]) : new Float64Array(N * width)));
}

/** Frames where the body is suddenly somewhere else: that is another person. */
function jumps(t, seen, p) {
  const out = [];
  let last = -1;
  const at = (i, a, b) => ({ x: (p[i][a * 4] + p[i][b * 4]) / 2, y: (p[i][a * 4 + 1] + p[i][b * 4 + 1]) / 2 });
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    if (last >= 0 && t[i] - t[last] <= MAX_GAP) {
      const hips = at(i, LM.hipL, LM.hipR), torso = dist(hips, at(i, LM.shoulderL, LM.shoulderR));
      const was = at(last, LM.hipL, LM.hipR), torsoWas = dist(was, at(last, LM.shoulderL, LM.shoulderR));
      const far = dist(hips, was) > Math.max(torso, torsoWas) * (0.9 + (t[i] - t[last]) * 4);
      const resized = Math.max(torso, torsoWas) > Math.min(torso, torsoWas) * 1.7;
      if (far || resized) out.push(i);
    }
    last = i;
  }
  return out;
}

const LEGS = [[LM.hipL, LM.hipR], [LM.kneeL, LM.kneeR], [LM.ankleL, LM.ankleR], [LM.heelL, LM.heelR], [LM.toeL, LM.toeR]];

/**
 * Mid-turn the model can mistake the left leg for the right one. Feet do not
 * trade places from one frame to the next, so where the labels do, undo it.
 */
function unswapLegs(seen, p, w) {
  const at = (i, k) => ({ x: p[i][k * 4], y: p[i][k * 4 + 1] });
  let last = -1, flips = 0, count = 0;
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    count++;
    if (last >= 0) {
      let same = 0, cross = 0;
      for (const [l, r] of [LEGS[1], LEGS[2]]) {
        same += dist(at(i, l), at(last, l)) + dist(at(i, r), at(last, r));
        cross += dist(at(i, l), at(last, r)) + dist(at(i, r), at(last, l));
      }
      const body = Math.abs(at(i, LM.shoulderL).y + at(i, LM.shoulderR).y - at(i, LM.hipL).y - at(i, LM.hipR).y) / 2;
      const apart = Math.min(dist(at(i, LM.ankleL), at(i, LM.ankleR)), dist(at(last, LM.ankleL), at(last, LM.ankleR)));
      if (apart > body * 0.45 && cross < same * 0.5) { flip(i); flips++; }
    }
    last = i;
  }
  // If most frames were turned over, the first one was the mistake.
  if (flips > count / 2) for (let i = 0; i < seen.length; i++) if (seen[i]) flip(i);

  function flip(i) {
    for (const [l, r] of LEGS) {
      for (const [a, n] of [[p[i], 4], [w[i], 3]]) {
        for (let c = 0; c < n; c++) [a[l * n + c], a[r * n + c]] = [a[r * n + c], a[l * n + c]];
      }
    }
  }
}

function bridge(t, seen, ...sets) {
  const ok = seen.slice();
  let last = -1;
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    if (last >= 0 && i - last > 1 && t[i] - t[last] <= MAX_GAP) {
      for (let j = last + 1; j < i; j++) {
        const u = (t[j] - t[last]) / (t[i] - t[last]);
        for (const set of sets) for (let c = 0; c < set[j].length; c++) set[j][c] = set[last][c] * (1 - u) + set[i][c] * u;
        ok[j] = true;
      }
    }
    last = i;
  }
  return ok;
}

function gauss(t, ok, set, width, sigma, keepEvery) {
  const out = set.map((a) => a.slice());
  for (let i = 0; i < set.length; i++) {
    if (!ok[i]) continue;
    const near = [];
    for (let d = -1; d <= 1; d += 2) {
      for (let j = i + d; j >= 0 && j < set.length && Math.abs(t[j] - t[i]) <= 3 * sigma; j += d) {
        if (!ok[j]) break;
        near.push([j, Math.exp(-((t[j] - t[i]) ** 2) / (2 * sigma * sigma))]);
      }
    }
    // Uneven neighbours (one side only) would drag the point along its path.
    const left = near.some(([j]) => j < i), right = near.some(([j]) => j > i);
    if (!left || !right) continue;
    for (let c = 0; c < out[i].length; c++) {
      if (width === 4 && c % 4 === keepEvery) continue; // visibility stays as reported
      let s = set[i][c], m = 1;
      for (const [j, k] of near) { s += set[j][c] * k; m += k; }
      out[i][c] = s / m;
    }
  }
  return out;
}

// --- small maths -----------------------------------------------------------

export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) });
export const len = (v) => Math.hypot(v.x, v.y, v.z ?? 0);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
export const deg = (r) => (r * 180) / Math.PI;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Angle at b, in degrees: 180 is a straight limb. */
export function angleAt(a, b, c) {
  const u = sub(a, b), v = sub(c, b);
  const d = len(u) * len(v);
  return d ? deg(Math.acos(clamp((u.x * v.x + u.y * v.y + u.z * v.z) / d, -1, 1))) : 180;
}

export function quantile(values, q) {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const k = (s.length - 1) * q, lo = Math.floor(k), hi = Math.ceil(k);
  return s[lo] + (s[hi] - s[lo]) * (k - lo);
}
export const median = (values) => quantile(values, 0.5);

/** Difference between two angles in degrees, from -180 to 180. */
export const turn = (a, b) => ((a - b + 540) % 360) - 180;
