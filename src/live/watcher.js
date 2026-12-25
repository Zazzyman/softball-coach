import { LM, sideOf } from '../analysis/landmarks.js';
import { SWING_SPEED, measureStance } from '../analysis/hitting.js';
import { PITCH_SPEED } from '../analysis/pitching.js';
import { HOLD, holds } from '../analysis/bunting.js';
import { MOVES } from '../analysis/moves.js';
import { Track, dist, sub } from '../analysis/track.js';

const KEEP = 4.5; // seconds of frames held in memory
const AFTER = 0.55; // seconds to wait past the fastest moment, for the finish

/**
 * Watches live frames and reports each swing or pitch as it ends.
 * push() takes frames { t, p, w, jpeg } and returns { rep, frames } or null.
 */
export class Watcher {
  constructor({ move, sport = move, side }) {
    this.move = sport;
    this.side = side;
    this.frames = [];
    this.peak = null;
    this.quietUntil = -Infinity;
    this.last = -Infinity;
  }

  push(frame) {
    const { frames } = this;
    frames.push(frame);
    while (frames.length && frame.t - frames[0].t > KEEP) frames.shift();
    if (this.move === 'bunting') return this.pushBunt(frame.t);
    const speed = this.speed();
    const limit = this.move === 'pitching' ? PITCH_SPEED : SWING_SPEED;
    if (frame.t > this.quietUntil && speed > limit * 0.85 && speed > (this.peak?.speed ?? 0)) this.peak = { t: frame.t, speed };
    if (!this.peak || frame.t - this.peak.t < AFTER) return null;
    const { t } = this.peak;
    this.peak = null;
    return this.finish(t);
  }

  /** A bunt counts once the bat has been held out and then taken away. */
  pushBunt(t) {
    if (t - (this.looked ?? 0) < 0.12 || t < this.quietUntil || this.frames.length < 8) return null;
    this.looked = t;
    const track = new Track(this.frames);
    const recent = holds(track, this.side).filter((h) => track.t[h.from] > this.last).sort((a, b) => b.to - a.to)[0];
    if (!recent || track.t[recent.to] - track.t[recent.from] < Math.max(HOLD, 0.5)) return null;
    const over = t - track.t[recent.to] > 0.2, enough = track.t[recent.to] - track.t[recent.from] > 2.8;
    if (!over && !enough) return null;
    const rep = MOVES.bunting.analyze(track, { side: this.side, near: recent.time });
    if (!rep.ok) return null;
    // Holding on for longer is still the same bunt.
    this.last = t;
    this.quietUntil = t + 0.8;
    const first = rep.times.stance - 0.1;
    return { rep, frames: this.frames.filter((f) => f.t >= first && f.t <= rep.times.finish + 0.2) };
  }

  /** Current hand speed, in torso lengths per second. */
  speed() {
    const n = this.frames.length;
    const now = this.frames[n - 1], was = this.frames[n - 3];
    if (!now?.p || !was?.p || now.t - was.t > 0.25) return 0;
    const at = (f, k) => ({ x: f.p[k * 4], y: f.p[k * 4 + 1] });
    const mid = (f, a, b) => ({ x: (at(f, a).x + at(f, b).x) / 2, y: (at(f, a).y + at(f, b).y) / 2 });
    const hips = (f) => mid(f, LM.hipL, LM.hipR);
    const torso = dist(mid(now, LM.shoulderL, LM.shoulderR), hips(now)) || 1;
    const hand = this.move === 'pitching'
      ? (f) => sub(at(f, sideOf(this.side).wrist), at(f, sideOf(this.side).shoulder))
      : (f) => sub(mid(f, LM.wristL, LM.wristR), hips(f));
    return dist(hand(now), hand(was)) / torso / (now.t - was.t);
  }

  finish(peakTime) {
    const frames = this.frames.slice();
    const track = new Track(frames);
    const rep = MOVES[this.move].analyze(track, { side: this.side, slow: false, near: peakTime });
    if (!rep.ok || !plausible(track, rep)) return null;
    const key = rep.times.contact ?? rep.times.release;
    if (key - this.last < 0.6) return null; // the same one, seen again
    this.last = key;
    this.quietUntil = track.t[rep.events.finish] + 0.35;
    const first = Math.min(...Object.values(rep.times)) - 0.15, last = rep.times.finish + 0.2;
    return { rep, frames: frames.filter((f) => f.t >= first && f.t <= last) };
  }

  /** The batter standing ready and still, measured; null at any other time. */
  stance() {
    if (!['hitting', 'slapping'].includes(this.move) || this.frames.length < 8) return null;
    const now = this.frames.at(-1).t;
    const recent = this.frames.filter((f) => now - f.t < 0.7);
    if (recent.length < 6 || recent.some((f) => !f.p)) return null;
    const track = new Track(recent);
    const s = track.scale(), i = track.n - 1;
    let far = 0;
    for (let j = 0; j < i; j++) far = Math.max(far, dist(track.hands(j), track.hands(i)), dist(track.hips(j), track.hips(i)));
    const together = dist(track.P(i, LM.wristL), track.P(i, LM.wristR)) < s * 0.5;
    const up = track.hands(i).y < track.shoulders(i).y + s * 0.45;
    if (far > s * 0.16 || !together || !up) return null;
    return measureStance(track, this.side);
  }
}

/**
 * Keeps out things that are fast but no swing or pitch: throws, waves, walking.
 * stretch: how many times slowed the footage is, where that is known.
 */
export function plausible(track, r, stretch = 1) {
  const { events: e, scale, dir } = r;
  if (r.sport !== 'pitching') {
    if (r.topSpeed * stretch < SWING_SPEED) return false;
    const time = (track.t[e.contact] - track.t[e.launch]) / stretch;
    if (time < 0.05 || time > 0.5) return false;
    const travel = dir * (track.hands(e.finish).x - track.hips(e.finish).x - track.hands(e.launch).x + track.hips(e.launch).x);
    let most = travel;
    for (let i = e.launch; i <= e.finish; i++) most = Math.max(most, dir * (track.hands(i).x - track.hips(i).x - track.hands(e.launch).x + track.hips(e.launch).x));
    const ready = track.hands(e.launch).y < track.hips(e.launch).y - scale * 0.25;
    return most > scale * 0.7 && ready;
  }
  if (r.topSpeed * stretch < PITCH_SPEED) return false;
  const time = (track.t[e.release] - track.t[e.top]) / stretch;
  if (time < 0.08 || time > 0.6) return false;
  // An overhand throw turns the arm the other way for the way the feet point.
  const lead = sideOf(r.side === 'R' ? 'L' : 'R'), rear = sideOf(r.side);
  const gap = dir * (track.P(e.release, lead.ankle).x - track.P(e.release, rear.ankle).x);
  return gap > -scale * 0.2;
}

/** What is wrong with the picture for coaching, or null when it is fine. */
export function framing(p, aspect) {
  if (!p) return 'none';
  const at = (k) => ({ x: p[k * 4], y: p[k * 4 + 1], v: p[k * 4 + 3] });
  const feet = [LM.ankleL, LM.ankleR].map(at), head = at(LM.nose);
  if (feet.some((f) => f.y > 0.985 || f.v < 0.35)) return 'feet';
  if (head.y < 0.03) return 'head';
  const xs = [LM.ankleL, LM.ankleR, LM.shoulderL, LM.shoulderR].map((k) => at(k).x);
  if (Math.min(...xs) < 0.02 * aspect || Math.max(...xs) > 0.98 * aspect) return 'side';
  if (Math.max(...feet.map((f) => f.y)) - head.y < 0.3) return 'far';
  return null;
}
