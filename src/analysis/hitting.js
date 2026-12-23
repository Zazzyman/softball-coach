import { CHECKS } from './checks.js';
import { LM, TORSO_OF_HEIGHT, other, sideOf } from './landmarks.js';
import { Track, angleAt, clamp, deg, dist, len, median, mid, sub } from './track.js';

// Speeds are in torso lengths per second, so distance from the camera and the
// player's size cancel out. A torso is roughly half a metre on an adult.
export const SWING_SPEED = 6;
const QUIET_SPEED = 1.6;

/**
 * Finds the swing in a clip and measures it.
 * side: 'R' for a right-handed batter. contact: a time the player picked by
 * hand, which then replaces the estimate. slow: true for slow-motion footage.
 */
export function analyzeHitting(frames, { side, contact, slow, near, strides } = {}) {
  const track = frames instanceof Track ? frames : new Track(frames);
  const found = findSwing(track, { side, contact, slow, near, strides });
  if (!found.ok) return found;
  return { ...found, metrics: measure(track, found) };
}

/** A slap: the same swing, hit on the run, so there is no stride to look for. */
export function analyzeSlapping(frames, options = {}) {
  const r = analyzeHitting(frames, { ...options, strides: false });
  if (!r.ok) return { ...r, sport: 'slapping' };
  const keep = new Set(CHECKS.slapping.map((c) => c.id));
  const only = (o, test) => Object.fromEntries(Object.entries(o).filter(([k]) => test(k)));
  return { ...r, sport: 'slapping', metrics: only(r.metrics, (k) => keep.has(k)) };
}

/** Speed of the hands against the hips, which cancels a moving camera. */
export function handSpeeds(track, scale = track.scale()) {
  const v = new Float64Array(track.n);
  const rel = (i) => sub(track.hands(i), track.hips(i));
  for (let i = 1; i < track.n - 1; i++) {
    if (track.ok[i - 1] && track.ok[i + 1]) v[i] = dist(rel(i + 1), rel(i - 1)) / scale / (track.t[i + 1] - track.t[i - 1]);
  }
  return v;
}

/** Every moment that looks like a swing, fastest first: [{ time, speed }]. */
export function swingPeaks(track) {
  const v = handSpeeds(track);
  return peaks(track, v, 0.9).filter(({ index }) => gripped(track, index));
}

export function peaks(track, v, apart) {
  const order = [...v.keys()].filter((i) => v[i] > 0 && v[i] >= (v[i - 1] ?? 0) && v[i] >= (v[i + 1] ?? 0));
  order.sort((a, b) => v[b] - v[a]);
  const out = [];
  for (const i of order) {
    if (v[i] < v[order[0]] * 0.45) break;
    if (out.every((o) => Math.abs(o.time - track.t[i]) > apart)) out.push({ index: i, time: track.t[i], speed: v[i] });
  }
  return out;
}

/** On a bat the hands stay together; a throw or a wave pulls them apart. */
function gripped(track, i) {
  const gaps = [];
  for (let j = Math.max(0, i - 4); j <= Math.min(track.n - 1, i + 2); j++) {
    if (track.ok[j]) gaps.push(dist(track.P(j, LM.wristL), track.P(j, LM.wristR)));
  }
  return gaps.length > 0 && median(gaps) < track.scale() * 0.62;
}

export function findSwing(track, { side = 'R', contact, slow, near, strides = true } = {}) {
  const fail = (reason) => ({ ok: false, sport: 'hitting', reason });
  if (track.ok.filter(Boolean).length < 8) return fail('no-player');
  const scale = track.scale();
  const v = handSpeeds(track, scale);
  let peak;
  if (contact != null || near != null) {
    const at = track.indexAt(contact ?? near), reach = contact != null ? 0.2 : 0.12;
    peak = at;
    for (let i = 0; i < track.n; i++) if (Math.abs(track.t[i] - track.t[at]) <= reach && v[i] > v[peak]) peak = i;
  } else {
    const best = swingPeaks(track)[0];
    if (!best) return fail('no-swing');
    peak = best.index;
  }
  const top = v[peak];
  if (!(top > 0)) return fail('no-swing');

  // Hands start forward: back from the fastest moment until they are slow.
  let launch = peak;
  while (launch > 0 && track.ok[launch - 1] && v[launch] > top * 0.22) launch--;
  const drive = track.t[peak] - track.t[launch];
  // A real swing takes well under a quarter of a second to reach top hand
  // speed, so a much longer one is slow-motion footage.
  const isSlow = slow ?? drive > 0.42;
  const stretch = isSlow ? clamp(drive / 0.13, 1.5, 12) : 1;

  // The bat itself is not tracked. The hands are fastest a little before the
  // barrel gets to the ball: about 0.045 s on filmed swings where it shows.
  let hit = track.indexAt(contact ?? track.t[peak] + 0.045 * stretch);
  while (hit > peak && !track.ok[hit]) hit--;
  if (hit <= launch) launch = Math.max(0, hit - 2);

  let finish = hit;
  const last = track.t[hit] + 0.45 * stretch;
  while (finish < track.n - 1 && track.ok[finish + 1] && track.t[finish] < last && (v[finish] > top * 0.25 || track.t[finish] - track.t[hit] < 0.12 * stretch)) finish++;

  const lead = sideOf(other(side)), rear = sideOf(side);
  const from = track.indexAt(track.t[launch] - 1.6 * stretch);
  const dir = facingForward(track, lead, rear, from, launch);

  // Stride: the lead foot against the back foot, so a panning camera cancels.
  const foot = (i) => sub(mid(track.P(i, lead.ankle), track.P(i, lead.toe)), mid(track.P(i, rear.ankle), track.P(i, rear.toe)));
  const footSpeed = (i) => (i > 0 && i < track.n - 1 && track.ok[i - 1] && track.ok[i + 1]
    ? dist(foot(i + 1), foot(i - 1)) / scale / (track.t[i + 1] - track.t[i - 1]) * stretch : 0);
  const strideFrom = track.indexAt(track.t[launch] - 0.8 * stretch);
  let plant = launch, wide = 0, fast = 0;
  const foot0 = foot(strideFrom);
  for (let i = strideFrom; i <= launch; i++) {
    if (!track.ok[i]) continue;
    wide = Math.max(wide, dist(foot(i), foot0) / scale);
    fast = Math.max(fast, footSpeed(i));
  }
  let strideStart = launch;
  // Without a real step (a no-stride swing, a tee drill) the swing itself is the
  // only clear moment. Otherwise the foot is down once it stops moving, which is
  // never later than the hands starting forward.
  if (strides && wide > 0.15) {
    while (plant > strideFrom && footSpeed(plant) < fast * 0.4) plant--;
    strideStart = plant;
    while (strideStart > strideFrom && footSpeed(strideStart) > fast * 0.15) strideStart--;
    plant = Math.min(plant + 1, launch);
  }

  if (!strides) strideStart = track.indexAt(track.t[launch] - 0.5 * stretch); // already on the move

  const stance = quietest(track, v, scale, from, Math.max(from, Math.min(strideStart, launch - Math.round((0.1 * stretch) / track.dt))), stretch);

  if (track.jumped(stance, finish)) return fail('lost-player');
  if (!track.clear([LM.wristL, LM.wristR], launch, hit)) return fail('hidden');

  // Load: hands furthest back between the stance and the swing.
  let load = launch;
  const back = (i) => dir * (track.hands(i).x - track.hips(i).x);
  for (let i = stance; i <= launch; i++) if (track.ok[i] && back(i) < back(load)) load = i;

  const facing = dir * (side === 'R' ? 1 : -1);
  return {
    ok: true, sport: 'hitting', side, dir, facing, scale,
    slow: isSlow, stretch, topSpeed: top, fps: 1 / track.dt,
    events: { stance, load, plant, launch, contact: hit, finish },
    times: Object.fromEntries(Object.entries({ stance, load, plant, launch, contact: hit, finish }).map(([k, i]) => [k, track.t[i]])),
    view: viewAngle(track, lead, rear, stance, dir, facing),
  };
}

/** +1 when the pitcher is to the right of the picture, -1 to the left. */
export function facingForward(track, lead, rear, a, b) {
  const gaps = [];
  for (let i = a; i <= b; i++) {
    if (!track.ok[i]) continue;
    const g = (l, r) => track.P(i, l).x - track.P(i, r).x;
    gaps.push(g(lead.ankle, rear.ankle) + g(lead.hip, rear.hip) + g(lead.shoulder, rear.shoulder));
  }
  return median(gaps) >= 0 ? 1 : -1;
}

/** The stillest short spell in a stretch of the clip. */
export function quietest(track, v, scale, from, to, stretch) {
  let best = from, low = Infinity;
  const half = Math.max(1, Math.round((0.08 * stretch) / track.dt));
  for (let i = from; i <= to; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(from, i - half); j <= Math.min(to, i + half); j++) {
      if (!track.ok[j] || j === 0) continue;
      s += v[j] + 2 * dist(track.hips(j), track.hips(Math.max(0, j - 1))) / scale / track.dt; c++;
    }
    // Between equally quiet spells, the later one is the real ready position.
    const score = c ? (s / c) * stretch + QUIET_SPEED * 0.25 * (track.t[to] - track.t[i]) / stretch : Infinity;
    if (score < low) { low = score; best = i; }
  }
  return best;
}

/** How far the camera is from square-on to the batter, in degrees. */
export function viewAngle(track, lead, rear, i, dir, facing) {
  const line = (a, b) => sub(track.W(i, a), track.W(i, b));
  const s = line(lead.shoulder, rear.shoulder), h = line(lead.hip, rear.hip);
  return deg(Math.atan2(facing * (s.z + h.z), dir * (s.x + h.x)));
}

/** Rotation of the shoulder or hip line toward the pitcher, in degrees. */
export function openness(track, i, a, b, dir, facing) {
  const v = sub(track.W(i, a), track.W(i, b));
  return deg(Math.atan2(facing * v.z, dir * v.x));
}

function measure(track, s) {
  const { events: e, dir, facing, scale, side } = s;
  const lead = sideOf(other(side)), rear = sideOf(side);
  const pct = (d) => (d / scale) * TORSO_OF_HEIGHT * 100; // share of body height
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
  const fwd = (a, b) => dir * (a.x - b.x);
  const feetX = (i) => ({ l: dir * mid(track.P(i, lead.ankle), track.P(i, lead.toe)).x, r: dir * mid(track.P(i, rear.ankle), track.P(i, rear.toe)).x });
  // 0 = hips over the back foot, 100 = over the front foot.
  const weight = (i) => {
    const f = feetX(i), w = f.l - f.r;
    return w > scale * 0.45 ? ((dir * track.hips(i).x - f.r) / w) * 100 : NaN;
  };
  const knee = (i, l) => angleAt(track.W(i, l.hip), track.W(i, l.knee), track.W(i, l.ankle));
  const elbow = (i, l) => angleAt(track.W(i, l.shoulder), track.W(i, l.elbow), track.W(i, l.wrist));
  // Up is positive; compares the two shoulders in space, not in the picture.
  const shoulderTilt = (i) => {
    const v = sub(track.W(i, lead.shoulder), track.W(i, rear.shoulder));
    return deg(Math.asin(clamp(-v.y / (len(v) || 1), -1, 1)));
  };
  const lean = (i) => {
    const d = sub(track.shoulders(i), track.hips(i));
    return deg(Math.atan2(dir * d.x, -d.y));
  };
  const torsoW = median(near(e.stance, 3).map((i) => dist(
    mid(track.W(i, LM.shoulderL), track.W(i, LM.shoulderR)), mid(track.W(i, LM.hipL), track.W(i, LM.hipR)))));
  const reach = (i) => {
    const h = mid(track.W(i, LM.wristL), track.W(i, LM.wristR));
    const c = mid(track.W(i, LM.shoulderL), track.W(i, LM.shoulderR));
    return (dist(h, c) / torsoW) * TORSO_OF_HEIGHT * 100;
  };
  const legs = [lead.ankle, rear.ankle, lead.knee, rear.knee], arms = [LM.wristL, LM.wristR];
  const upper = [LM.shoulderL, LM.shoulderR, LM.hipL, LM.hipR];
  const still = near(e.stance, 3);

  put('stanceWidth', pct(at(e.stance, (i) => Math.abs(track.P(i, lead.ankle).x - track.P(i, rear.ankle).x), 3)), legs, still);
  put('stanceKnees', at(e.stance, (i) => 180 - (knee(i, lead) + knee(i, rear)) / 2, 3), legs, still);
  put('stanceHands', pct(at(e.stance, (i) => track.shoulders(i).y - track.hands(i).y, 3)), arms, still);
  put('stanceWeight', at(e.stance, weight, 3), legs, still);

  const width = (i) => { const f = feetX(i); return f.l - f.r; };
  put('stride', pct(at(e.plant, width) - at(e.stance, width, 3)), legs, near(e.plant));
  put('plantWeight', at(e.plant, weight), [...legs, LM.hipL, LM.hipR], near(e.plant));
  put('handsBack', pct(at(e.plant, (i) => -fwd(track.hands(i), track.shoulders(i)))), arms, near(e.plant));
  const open = (i, a, b) => openness(track, i, a, b, dir, facing);
  const opened = (i) => open(i, lead.shoulder, rear.shoulder) - at(e.stance, (j) => open(j, lead.shoulder, rear.shoulder), 3);
  put('shoulderOpenEarly', at(e.plant, opened), upper, near(e.plant));

  const mids = [];
  for (let i = e.launch; i <= e.contact; i++) if (track.ok[i]) mids.push(i);
  const cut = track.t[e.launch] + (track.t[e.contact] - track.t[e.launch]) * 0.6;
  const early = mids.filter((i) => track.t[i] <= cut + 1e-6);
  put('shoulderDrop', median(mids.map(shoulderTilt)), upper, mids);
  put('casting', Math.max(...early.map(reach)), [...arms, LM.shoulderL, LM.shoulderR], early);
  put('handDrop', pct(Math.max(...early.map((i) => track.hands(i).y - track.shoulders(i).y))), arms, early);

  const c = near(e.contact);
  const base = (i) => mid(mid(track.P(i, lead.ankle), track.P(i, lead.toe)), mid(track.P(i, rear.ankle), track.P(i, rear.heel)));
  const head = (i) => sub(mid(track.P(i, LM.earL), track.P(i, LM.earR)), base(i));
  const h0 = head(e.plant), h1 = head(e.contact);
  put('headDrift', pct(dir * (h1.x - h0.x)), [LM.nose, ...legs], [e.plant, e.contact]);
  put('contactLean', at(e.contact, lean), upper, c);
  put('contactWeight', at(e.contact, weight), legs, c);
  put('frontLeg', at(e.contact, (i) => knee(i, lead)), [lead.hip, lead.knee, lead.ankle], c);
  put('backLeg', at(e.contact, (i) => knee(i, rear)), [rear.hip, rear.knee, rear.ankle], c);
  put('extension', at(e.contact, (i) => elbow(i, lead)), [lead.shoulder, lead.elbow, lead.wrist], c);

  const after = [];
  for (let i = e.contact; i <= e.finish; i++) if (track.ok[i]) after.push(i);
  put('finishHigh', pct(Math.max(...after.map((i) => track.shoulders(i).y - track.hands(i).y))), arms, after);

  if (!s.slow && s.fps >= 20) {
    put('swingTime', (track.t[e.contact] - track.t[e.launch]) * 1000, arms, mids);
    put('plantToContact', (track.t[e.contact] - track.t[e.plant]) * 1000, legs, [e.plant, e.contact]);
  }
  return out;
}

/** Stance numbers from live frames, before there is any swing to find. */
export function measureStance(track, side) {
  const i = track.n - 1;
  const lead = sideOf(other(side)), rear = sideOf(side);
  const dir = facingForward(track, lead, rear, 0, i);
  const facing = dir * (side === 'R' ? 1 : -1);
  const events = { stance: Math.max(0, i - 3), load: i, plant: i, launch: i, contact: i, finish: i };
  const s = { events, dir, facing, scale: track.scale(), side, slow: true, stretch: 1, fps: 1 / track.dt };
  const all = measure(track, s);
  const pick = ['stanceWidth', 'stanceKnees', 'stanceHands', 'stanceWeight'];
  return {
    dir, facing, view: viewAngle(track, lead, rear, events.stance, dir, facing),
    metrics: Object.fromEntries(pick.filter((k) => all[k]).map((k) => [k, all[k]])),
  };
}
