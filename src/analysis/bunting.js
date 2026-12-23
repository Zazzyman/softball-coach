import { LM, TORSO_OF_HEIGHT, other, sideOf } from './landmarks.js';
import { Track, angleAt, deg, dist, mid, median, sub } from './track.js';
import { facingForward, handSpeeds, openness, quietest, viewAngle } from './hitting.js';

const STILL = 1.8; // torso lengths per second, see hitting.js
export const HOLD = 0.35; // seconds the bat has to be held out to count

/** Finds a bunt, which is a position held rather than a swing, and measures it. */
export function analyzeBunting(frames, { side = 'R', contact, near } = {}) {
  const track = frames instanceof Track ? frames : new Track(frames);
  const fail = (reason) => ({ ok: false, sport: 'bunting', reason });
  if (track.ok.filter(Boolean).length < 8) return fail('no-player');
  const lead = sideOf(other(side)), rear = sideOf(side);
  const all = holds(track, side);
  const want = contact ?? near;
  const spell = want == null ? all[0]
    : all.map((s) => ({ s, far: Math.max(0, track.t[s.from] - want, want - track.t[s.to]) })).filter((x) => x.far < 0.4).sort((a, b) => a.far - b.far)[0]?.s;
  if (!spell) return fail('no-bunt');

  const scale = track.scale();
  const { from: square, to: finish, dir } = spell;
  const hold = contact != null ? Math.min(finish, Math.max(square, track.indexAt(contact))) : Math.round((square + finish) / 2);
  const start = track.indexAt(track.t[square] - 1.6), end = track.indexAt(track.t[square] - 0.25);
  const before = track.t[square] - track.t[0] > 0.3;
  const stance = before ? quietest(track, handSpeeds(track, scale), scale, start, Math.max(start, end), 1) : square;
  if (track.jumped(stance, finish)) return fail('lost-player');
  if (!track.clear([LM.wristL, LM.wristR], square, finish)) return fail('hidden');
  const facing = dir * (side === 'R' ? 1 : -1);
  const events = { stance, square, hold, finish };
  const found = {
    ok: true, sport: 'bunting', side, dir, facing, scale, slow: false, stretch: 1, topSpeed: 0, fps: 1 / track.dt, events,
    times: Object.fromEntries(Object.entries(events).map(([k, i]) => [k, track.t[i]])),
    // Once squared, the shoulders no longer show where the camera stands.
    view: before ? viewAngle(track, lead, rear, stance, dir, facing) : undefined,
  };
  return { ...found, metrics: measure(track, found) };
}

/** Every spell with the hands held out toward the pitcher, longest first. */
export function holds(track, side) {
  const lead = sideOf(other(side)), rear = sideOf(side);
  if (!track.n) return [];
  const scale = track.scale(), v = handSpeeds(track, scale);
  const dir = facingForward(track, lead, rear, 0, track.n - 1);
  const out = [];
  let from = -1, last = -1;
  const close = () => { if (from >= 0 && track.t[last] - track.t[from] >= HOLD) out.push({ from, to: last, dir }); from = -1; };
  for (let i = 0; i < track.n; i++) {
    if (!track.ok[i]) continue;
    const hands = track.hands(i), chest = track.shoulders(i);
    const out2 = dir * (hands.x - chest.x) > scale * 0.25 && hands.y < track.hips(i).y;
    if (out2 && v[i] < STILL) { if (from < 0) from = i; last = i; } else if (from >= 0 && track.t[i] - track.t[last] > 0.12) close();
  }
  close();
  const long = (s) => track.t[s.to] - track.t[s.from];
  return out.sort((a, b) => long(b) - long(a)).map((s) => ({ ...s, time: track.t[Math.round((s.from + s.to) / 2)] }));
}

function measure(track, s) {
  const { events: e, dir, facing, scale, side } = s;
  const lead = sideOf(other(side)), rear = sideOf(side);
  const held = [];
  for (let i = e.square; i <= e.finish; i++) if (track.ok[i]) held.push(i);
  // The middle of the hold, away from getting there and leaving again.
  const calm = held.filter((i) => Math.abs(track.t[i] - track.t[e.hold]) <= 0.2);
  const at = (fn) => median(calm.map(fn));
  const pct = (d) => (d / scale) * TORSO_OF_HEIGHT * 100;
  const out = {};
  const put = (id, value, points) => { if (Number.isFinite(value)) out[id] = { value, confidence: track.confidence(points, calm) }; };
  const knee = (i, l) => angleAt(track.W(i, l.hip), track.W(i, l.knee), track.W(i, l.ankle));
  const arms = [LM.wristL, LM.wristR], upper = [LM.shoulderL, LM.shoulderR, LM.hipL, LM.hipR];
  const chestW = (i) => mid(track.W(i, LM.shoulderL), track.W(i, LM.shoulderR)), hipsW = (i) => mid(track.W(i, LM.hipL), track.W(i, LM.hipR));
  const torsoW = at((i) => dist(chestW(i), hipsW(i)));

  put('buntHands', pct(at((i) => track.shoulders(i).y - track.hands(i).y)), arms);
  put('buntReach', (at((i) => dist(mid(track.W(i, LM.wristL), track.W(i, LM.wristR)), chestW(i))) / torsoW) * TORSO_OF_HEIGHT * 100, [...arms, LM.shoulderL, LM.shoulderR]);
  put('buntTurn', at((i) => openness(track, i, lead.shoulder, rear.shoulder, dir, facing)), upper);
  put('buntKnees', at((i) => 180 - (knee(i, lead) + knee(i, rear)) / 2), [lead.knee, rear.knee, lead.ankle, rear.ankle]);
  put('buntLean', at((i) => { const d = sub(track.shoulders(i), track.hips(i)); return deg(Math.atan2(dir * d.x, -d.y)); }), upper);
  const rel = calm.map((i) => sub(track.hands(i), track.hips(i)));
  const mean = { x: median(rel.map((r) => r.x)), y: median(rel.map((r) => r.y)) };
  put('buntStill', pct(Math.max(...rel.map((r) => dist(r, mean)))), arms);
  return out;
}
