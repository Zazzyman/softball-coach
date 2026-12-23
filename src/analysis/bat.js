// Works out the bat and the ball from boxes an object finder draws around them.
// Boxes are { kind: 'bat' | 'ball', x, y, w, h, s } in picture heights, with s
// the finder's certainty from 0 to 1.
import { TORSO_OF_HEIGHT, other, sideOf } from './landmarks.js';
import { deg, dist, median, mid } from './track.js';

/**
 * The barrel end of the bat in one frame, or null. The hands hold one end of
 * the bat, so the far corner of its box is the other end.
 */
export function barrel(hands, boxes, scale) {
  let best = null;
  for (const b of boxes ?? []) {
    if (b.kind !== 'bat' || b.s < 0.12) continue;
    const near = Math.hypot(Math.max(b.x - hands.x, 0, hands.x - b.x - b.w), Math.max(b.y - hands.y, 0, hands.y - b.y - b.h)) / scale;
    const ends = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => ({ x, y }));
    const tip = ends.reduce((a, c) => (dist(c, hands) > dist(a, hands) ? c : a));
    const long = dist(tip, hands) / scale;
    if (near > 0.45 || long < 0.45 || long > 2.4) continue;
    const score = b.s - near * 0.3;
    if (!best || score > best.score) best = { ...tip, score, b };
  }
  if (!best) return null;
  // The corner is the edge of the barrel; its middle lies half a barrel further in.
  const { b } = best, half = scale * 0.06, into = (v, from, size) => v + Math.sign(from + size / 2 - v) * Math.min(size / 2, half);
  return { x: into(best.x, b.x, b.w), y: into(best.y, b.y, b.h) };
}

/** Leaves out places the barrel could not have jumped to and back from. */
export function steady(tips, scale) {
  const seen = [...tips.keys()].filter((i) => tips[i]);
  return tips.map((t, i) => {
    if (!t) return null;
    const n = seen.indexOf(i), a = seen[n - 1], b = seen[n + 1];
    if (a == null || b == null || b - a > 6) return t;
    return dist(t, tips[a]) + dist(t, tips[b]) > dist(tips[a], tips[b]) * 2 + scale * 0.7 ? null : t;
  });
}

/** Whether the bat was seen through most of the way from launch to contact. */
export function clearPath(swing, tips, boxes) {
  const { launch, contact } = swing.events;
  let seen = 0, looked = 0;
  for (let i = launch; i <= contact; i++) if (boxes[i]) { looked++; if (tips[i]) seen++; }
  return looked >= 3 && seen / looked >= 0.65;
}

/** How far a point is from the line between two others. */
function fromLine(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, u = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return dist(p, { x: a.x + u * dx, y: a.y + u * dy });
}

/** Whether the bat gets to the ball around contact, as far as it was seen. */
export function batMeets(track, swing, tips, ball) {
  const at = track.t[swing.events.contact];
  let near = Infinity, was = null;
  for (let i = 0; i < tips.length; i++) {
    if (!tips[i] || Math.abs(track.t[i] - at) > 0.11 * swing.stretch) continue;
    near = Math.min(near, fromLine(ball, track.hands(i), tips[i]), was ? fromLine(ball, was, tips[i]) : Infinity);
    was = tips[i];
  }
  return near < swing.scale * 0.4;
}

/** A ball that lies still before the swing, on a tee: { x, y, size } or null. */
export function restingBall(track, swing, boxes) {
  const { scale, events: e, dir, side } = swing;
  const foot = track.P(e.contact, sideOf(other(side)).ankle);
  const from = track.indexAt(track.t[e.launch] - 0.4 * swing.stretch);
  const seen = [], looked = [];
  for (let i = from; i <= e.contact; i++) {
    if (!boxes[i]) continue;
    looked.push(i);
    for (const b of boxes[i]) {
      if (b.kind !== 'ball') continue;
      const c = { x: b.x + b.w / 2, y: b.y + b.h / 2, size: Math.max(b.w, b.h), s: b.s, i };
      const ahead = (dir * (c.x - foot.x)) / scale;
      if (c.size < scale * 0.04 || c.size > scale * 0.5 || ahead < -0.7 || ahead > 1.6 || dist(c, track.P(i, 0)) < scale * 0.5 || fromLine(c, track.shoulders(i), track.hips(i)) < scale * 0.5) continue;
      seen.push(c);
    }
  }
  let best = null;
  for (const c of seen) {
    const same = seen.filter((o) => dist(o, c) < scale * 0.09);
    const frames = new Set(same.map((o) => o.i)).size, sum = same.reduce((a, o) => a + o.s, 0);
    if (frames >= Math.max(3, looked.length * 0.3) && (!best || sum > best.sum)) best = { sum, same };
  }
  if (!best) return null;
  const pick = (k) => median(best.same.map((o) => o[k]));
  return { x: pick('x'), y: pick('y'), size: pick('size') };
}

/**
 * The last frame in which the ball still lies there. change[i] says how much the
 * picture at the ball's place differs from the usual one, or null if unread.
 */
export function ballLeaves(track, swing, change) {
  const { events: e, stretch } = swing;
  const calm = median(change.filter((v, i) => v != null && track.t[i] < track.t[e.launch] - 0.05 * stretch));
  if (!Number.isFinite(calm)) return null;
  const limit = Math.max(calm * 3, calm + 14);
  const lo = track.t[e.contact] - 0.12 * stretch, hi = track.t[e.contact] + 0.12 * stretch;
  for (let i = 1; i < change.length - 1; i++) {
    if (track.t[i] < lo || track.t[i] > hi || change[i] == null || change[i + 1] == null) continue;
    const after = change.slice(i + 1, i + 4).filter((v) => v != null);
    if (change[i] < limit && after.length >= 2 && after.every((v) => v > limit)) return i;
  }
  return null;
}

/** Bat and ball numbers, in the same form as the other measurements. */
export function measureBat(track, swing, { tips, ball, boxes }) {
  const clear = clearPath(swing, tips, boxes);
  const { scale, events: e, dir, side, stretch } = swing;
  const out = {};
  const pct = (d) => (d / scale) * TORSO_OF_HEIGHT * 100;
  const put = (id, value) => { if (Number.isFinite(value)) out[id] = { value, confidence: 1 }; };
  const within = (i, time, by) => tips[i] && Math.abs(track.t[i] - time) <= by * stretch;
  const all = [...tips.keys()];

  // 0 is flat and pointing at the catcher, 90 straight up.
  const ready = all.filter((i) => within(i, track.t[e.stance], 0.2)).map((i) => {
    const h = track.hands(i);
    return deg(Math.atan2(h.y - tips[i].y, -dir * (tips[i].x - h.x)));
  });
  if (ready.length >= 2) put('batAngle', median(ready));

  // The barrel's path around contact, as height over distance toward the pitcher.
  const hit = track.t[e.contact];
  const pts = all.filter((i) => within(i, hit, 0.1)).map((i) => ({ t: track.t[i], x: dir * tips[i].x, y: -tips[i].y, k: Math.exp(-(((track.t[i] - hit) / (0.05 * stretch)) ** 2) / 2) }));
  if (clear && pts.length >= 3 && pts[0].t <= hit && pts.at(-1).t > hit && pts.at(-1).x - pts[0].x > scale * 0.6) {
    const at = ball ? dir * ball.x : pts.reduce((a, b) => (Math.abs(b.t - hit) < Math.abs(a.t - hit) ? b : a)).x;
    const slope = slopeAt(pts, Math.min(pts.at(-1).x, Math.max(pts[0].x, at)));
    if (Math.abs(slope) < 1.2) put('swingPath', deg(Math.atan(slope)));
  }
  if (ball) {
    const lead = sideOf(other(side));
    const foot = mid(track.P(e.contact, lead.ankle), track.P(e.contact, lead.toe));
    put('contactPoint', pct(dir * (ball.x - foot.x)));
    const flying = [];
    for (let i = e.contact + 1; i < track.n && track.t[i] - hit < 0.12 * stretch; i++) {
      for (const b of boxes[i] ?? []) {
        const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, go = dir * (c.x - ball.x);
        const alike = Math.max(b.w, b.h) < ball.size * 3 && Math.max(b.w, b.h) > ball.size * 0.5;
        if (b.kind === 'ball' && b.s >= 0.2 && alike && go > scale * 0.4 && dist(c, track.hands(i)) > scale * 0.3 && dist(c, track.P(i, 0)) > scale * 0.5) flying.push(deg(Math.atan2(ball.y - c.y, go)));
      }
    }
    if (flying.length && Math.abs(flying[0]) < 60) put('ballAngle', flying[0]);
  }
  return out;
}

/** Slope at x of a smooth curve through points, those near contact counting most. */
function slopeAt(pts, x0) {
  const terms = pts.length >= 4 ? 3 : 2;
  const A = Array.from({ length: terms }, () => new Array(terms + 1).fill(0));
  for (const { x, y, k } of pts) {
    const row = [1, x - x0, (x - x0) ** 2].slice(0, terms);
    for (let r = 0; r < terms; r++) { for (let c = 0; c < terms; c++) A[r][c] += k * row[r] * row[c]; A[r][terms] += k * row[r] * y; }
  }
  for (let i = 0; i < terms; i++) {
    let p = i;
    for (let r = i + 1; r < terms; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    if (Math.abs(A[i][i]) < 1e-9) return NaN;
    for (let r = 0; r < terms; r++) if (r !== i) { const k = A[r][i] / A[i][i]; for (let c = i; c <= terms; c++) A[r][c] -= k * A[i][c]; }
  }
  return A[1][terms] / A[1][1];
}
