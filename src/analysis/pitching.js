import { LM, TORSO_OF_HEIGHT, other, sideOf } from './landmarks.js';
import { Track, angleAt, clamp, deg, dist, len, median, sub, turn } from './track.js';
import { openness, quietest } from './hitting.js';

export const PITCH_SPEED = 6; // torso lengths per second, see hitting.js

/** Finds the windmill pitch in a clip and measures it. side: throwing arm. */
export function analyzePitching(frames, { side, contact, slow, near } = {}) {
  const track = frames instanceof Track ? frames : new Track(frames);
  const found = findPitch(track, { side, contact, slow, near });
  if (!found.ok) return found;
  return { ...found, metrics: measure(track, found) };
}

export function wristSpeeds(track, side, scale = track.scale()) {
  const { wrist, shoulder } = sideOf(side);
  const v = new Float64Array(track.n);
  const rel = (i) => sub(track.P(i, wrist), track.P(i, shoulder));
  for (let i = 1; i < track.n - 1; i++) {
    if (track.ok[i - 1] && track.ok[i + 1]) v[i] = dist(rel(i + 1), rel(i - 1)) / scale / (track.t[i + 1] - track.t[i - 1]);
  }
  return v;
}

/**
 * Where the arm points, as an unbroken angle in degrees in the picture: 0
 * hanging down, 90 to the picture's right, 180 straight up. Keeps counting past
 * 360, so full circles can be told from swings back and forth.
 */
export function armAngles(track, side) {
  const { wrist, shoulder } = sideOf(side);
  const a = new Float64Array(track.n);
  let prev = null;
  for (let i = 0; i < track.n; i++) {
    if (!track.ok[i]) { a[i] = i ? a[i - 1] : 0; continue; }
    const v = sub(track.P(i, wrist), track.P(i, shoulder));
    const raw = deg(Math.atan2(v.x, v.y));
    a[i] = prev == null ? raw : a[i - 1] + turn(raw, prev);
    prev = raw;
  }
  return a;
}

/**
 * Every release at the bottom of a full arm circle, fastest first. Warm-up
 * circles run on into one another, so the one with the fastest hand counts.
 */
export function releases(track, side) {
  const v = wristSpeeds(track, side), a = armAngles(track, side);
  const found = [];
  for (let i = 1; i < track.n; i++) {
    if (!track.ok[i] || !track.ok[i - 1]) continue;
    for (const way of [1, -1]) {
      const now = way * a[i], was = way * a[i - 1];
      const turnAt = Math.ceil(was / 360) * 360; // arm hanging straight down
      if (!(was < turnAt && now >= turnAt)) continue;
      // Straight up on the way: half a circle ago, and moving that way since.
      let j = i - 1;
      while (j > 0 && track.ok[j] && way * a[j] > turnAt - 180) j--;
      if (way * a[j] > turnAt - 180) continue;
      // An arm hanging still sways across the line; only the first time counts.
      let again = false;
      for (let k = j; k < i - 1; k++) if (way * a[k] >= turnAt) again = true;
      if (again) continue;
      let speed = 0;
      for (let k = j; k <= Math.min(track.n - 1, i + 1); k++) speed = Math.max(speed, v[k]);
      const index = now - turnAt < turnAt - was ? i : i - 1;
      found.push({ index, top: j, time: track.t[index], speed, way });
    }
  }
  return found.sort((x, y) => y.speed - x.speed);
}

export function findPitch(track, { side = 'R', contact, slow, near } = {}) {
  const fail = (reason) => ({ ok: false, sport: 'pitching', reason });
  if (track.ok.filter(Boolean).length < 8) return fail('no-player');
  const scale = track.scale();
  const v = wristSpeeds(track, side, scale), a = armAngles(track, side);
  const all = releases(track, side);
  const want = contact ?? near;
  let rel = all[0];
  if (want != null) rel = all.filter((r) => Math.abs(r.time - want) < 0.4).sort((x, y) => Math.abs(x.time - want) - Math.abs(y.time - want))[0];
  if (!rel) return fail('no-pitch');
  const release = contact != null ? track.indexAt(contact) : rel.index;
  const { way, top } = rel;
  if (top >= release) return fail('no-pitch');

  const half = track.t[release] - track.t[top];
  const isSlow = slow ?? half > 0.6; // the down-swing takes about 0.2 s
  const stretch = isSlow ? clamp(half / 0.2, 1.5, 12) : 1;

  // The circle starts when the arm begins to rise in front.
  let start = top;
  while (start > 0 && track.ok[start - 1] && way * a[start] > way * a[top] - 130 && track.t[top] - track.t[start] < 1.2 * stretch) start--;

  let finish = release;
  while (finish < track.n - 1 && track.ok[finish + 1] && track.t[finish] - track.t[release] < 0.28 * stretch) finish++;

  const stride = sideOf(other(side)), pivot = sideOf(side);
  const gap = (i) => track.P(i, stride.ankle).x - track.P(i, pivot.ankle).x;
  // The arm rises on the catcher's side, so its turning direction shows where
  // the catcher is, even while the feet are together.
  const dir = way;
  // Foot down: after the feet are furthest apart, the front toe comes level with
  // where it rests at release, measured against the back foot.
  const toe = (i) => track.P(i, stride.toe).y - track.P(i, pivot.toe).y;
  const lastPlant = track.indexAt(track.t[release] + 0.04 * stretch);
  let wide = start;
  for (let i = start; i <= release; i++) if (track.ok[i] && dir * gap(i) > dir * gap(wide)) wide = i;
  const rest = [];
  for (let i = Math.max(wide, release - 1); i <= Math.min(finish, release + 3); i++) if (track.ok[i]) rest.push(toe(i));
  let plant = wide;
  while (plant < lastPlant && toe(plant) < median(rest) - scale * 0.15) plant++;

  const from = track.indexAt(track.t[start] - 1.8 * stretch);
  const set = quietest(track, v, scale, from, Math.max(from, start), stretch);
  if (track.jumped(start, finish)) return fail('lost-player');
  if (!track.clear([pivot.wrist, pivot.shoulder], top, release)) return fail('hidden');
  const facing = dir * (side === 'R' ? 1 : -1);
  const events = { set, top, plant, release, finish };
  return {
    ok: true, sport: 'pitching', side, dir, facing, scale,
    slow: isSlow, stretch, topSpeed: rel.speed, fps: 1 / track.dt,
    events,
    times: Object.fromEntries(Object.entries(events).map(([k, i]) => [k, track.t[i]])),
    view: viewAngle(track, plant, dir, facing, stride, pivot),
  };
}

/** Camera's angle from square-on, judged by the line between the feet. */
function viewAngle(track, i, dir, facing, stride, pivot) {
  const f = sub(track.W(i, stride.ankle), track.W(i, pivot.ankle));
  return deg(Math.atan2(facing * f.z, Math.abs(f.x) < 0.05 ? 0.05 : dir * f.x));
}

function measure(track, s) {
  const { events: e, dir, facing, scale, side } = s;
  const arm = sideOf(side), glove = sideOf(other(side));
  const pct = (d) => (d / scale) * TORSO_OF_HEIGHT * 100;
  const near = (i, r = 1) => {
    const a = [];
    for (let j = Math.max(0, i - r); j <= Math.min(track.n - 1, i + r); j++) if (track.ok[j]) a.push(j);
    return a.length ? a : [i];
  };
  const at = (i, fn, r) => median(near(i, r).map(fn));
  const out = {};
  const put = (id, value, points, frames) => {
    if (Number.isFinite(value)) out[id] = { value, confidence: track.confidence(points, frames) };
  };
  const knee = (i, l) => angleAt(track.W(i, l.hip), track.W(i, l.knee), track.W(i, l.ankle));
  const elbow = (i) => angleAt(track.W(i, arm.shoulder), track.W(i, arm.elbow), track.W(i, arm.wrist));
  const lean = (i) => {
    const d = sub(track.shoulders(i), track.hips(i));
    return deg(Math.atan2(dir * d.x, -d.y));
  };
  const shoulderTilt = (i) => { // positive: throwing shoulder lower than the glove shoulder
    const v = sub(track.W(i, glove.shoulder), track.W(i, arm.shoulder));
    return deg(Math.asin(clamp(-v.y / (len(v) || 1), -1, 1)));
  };
  // 0 = chest to the catcher, 90 = fully open to the side.
  const open = (i, a, b) => 90 - openness(track, i, a, b, dir, facing);
  const openShoulders = (i) => 90 - Math.abs(turn(open(i, glove.shoulder, arm.shoulder), 90));
  const openHips = (i) => 90 - Math.abs(turn(open(i, glove.hip, arm.hip), 90));
  const armTurn = (i) => {
    const v = sub(track.P(i, arm.wrist), track.P(i, arm.shoulder));
    return (deg(Math.atan2(dir * v.x, v.y)) + 360) % 360;
  };
  const feet = (i) => dir * (track.P(i, glove.ankle).x - track.P(i, arm.ankle).x);
  const weight = (i) => {
    const w = feet(i);
    return w > scale * 0.35 ? (dir * (track.hips(i).x - track.P(i, arm.ankle).x) / w) * 100 : NaN;
  };
  const armPts = [arm.shoulder, arm.elbow, arm.wrist], legs = [arm.ankle, glove.ankle];
  const upper = [LM.shoulderL, LM.shoulderR, LM.hipL, LM.hipR];
  const r = near(e.release), top = near(e.top), pl = near(e.plant);

  put('setLean', at(e.set, lean, 3), upper, near(e.set, 3));
  put('armTop', at(e.top, elbow), armPts, top);
  put('openTop', at(e.top, openShoulders), upper, top);
  put('pitchStride', pct(at(e.plant, feet)), legs, pl);
  put('armAtPlant', at(e.plant, armTurn), armPts, pl);
  put('plantLean', at(e.plant, lean), upper, pl);

  const circle = [];
  for (let i = e.top; i <= e.release; i++) if (track.ok[i]) circle.push(i);
  put('armCircle', median(circle.map(elbow)), armPts, circle);

  put('releaseLean', at(e.release, lean), upper, r);
  put('releaseTilt', at(e.release, shoulderTilt), upper, r);
  put('releaseLeg', at(e.release, (i) => knee(i, glove)), [glove.hip, glove.knee, glove.ankle], r);
  put('releaseArm', at(e.release, elbow), armPts, r);
  put('releaseHips', at(e.release, openHips), upper, r);
  put('releaseWeight', at(e.release, weight), legs, r);

  const after = [];
  for (let i = e.release; i <= e.finish; i++) if (track.ok[i]) after.push(i);
  put('pitchFinish', pct(Math.max(...after.map((i) => track.shoulders(i).y - track.P(i, arm.wrist).y))), armPts, after);

  if (!s.slow && s.fps >= 20) put('downswing', (track.t[e.release] - track.t[e.top]) * 1000, armPts, circle);
  return out;
}
