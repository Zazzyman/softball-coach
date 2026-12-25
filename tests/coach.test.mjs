import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeHitting, analyzeSlapping } from '../src/analysis/hitting.js';
import { analyzePitching } from '../src/analysis/pitching.js';
import { callOut, compare, habits, tell } from '../src/analysis/compare.js';
import { BAT, CHECKS, PHASES, coached } from '../src/analysis/checks.js';
import { analyzeBunting } from '../src/analysis/bunting.js';
import { KINDS, MOVES, freeName } from '../src/analysis/moves.js';
import { ballLeaves, barrel, batMeets, clearPath, measureBat, restingBall, steady } from '../src/analysis/bat.js';
import { aimed, changes, medals, periods, practiceDays, shared, spoken, summarize, trends } from '../src/analysis/practice.js';
import { BASICS } from '../src/analysis/model.js';
import { mph } from '../src/analysis/speed.js';
import { Track } from '../src/analysis/track.js';
import { Watcher, plausible } from '../src/live/watcher.js';
import { batter, bunter, pitcher } from './player.mjs';

const swing = (o = {}) => analyzeHitting(batter(o), { side: o.side ?? 'R' });
const pitch = (o = {}) => analyzePitching(pitcher(o), { side: o.side ?? 'R' });
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(3)} is not within ${by} of ${b}`);
const names = (r) => r.faults.map((f) => `${f.id}:${f.side}`);

test('finds the key moments of a swing', () => {
  for (const fps of [24, 30, 60]) {
    const s = swing({ fps });
    assert.ok(s.ok);
    near(s.times.contact, 2.165, 0.05, `contact at ${fps} fps`);
    near(s.times.launch, 2.02, 0.05, 'launch');
    near(s.times.plant, 1.85, 0.09, 'foot down');
    assert.ok(s.times.stance < 1.5, 'stance comes before the stride');
  }
});

test('finds the key moments of a pitch', () => {
  for (const fps of [24, 30, 60]) {
    const s = pitch({ fps });
    assert.ok(s.ok);
    near(s.times.release, 2.0, 0.045, `release at ${fps} fps`);
    near(s.times.top, 1.78, 0.045, 'top');
    near(s.times.plant, 1.82, 0.06, 'landing');
  }
});

test('low frame rates do not invent timing faults', () => {
  for (const fps of [20, 22, 24, 27]) {
    assert.deepEqual(names(compare(pitch({ fps }), pitch())), [], `pitch at ${fps} fps`);
    assert.deepEqual(names(compare(swing({ fps }), swing())), [], `swing at ${fps} fps`);
  }
});

test('a swing matches itself, whatever the size, side, camera or frame rate', () => {
  const goal = swing();
  const same = {
    'same clip': {},
    'smaller in the picture': { camera: { zoom: 0.25 } },
    'left-handed': { side: 'L' },
    'panning camera': { camera: { pan: 0.08 } },
    '60 fps': { fps: 60 },
  };
  for (const [what, o] of Object.entries(same)) {
    const r = compare(swing(o), goal);
    assert.deepEqual(names(r), [], what);
    assert.equal(r.score, 100, what);
  }
});

test('a pitch matches itself, whatever the size, side or frame rate', () => {
  const goal = pitch();
  for (const o of [{}, { camera: { zoom: 0.25 } }, { side: 'L' }, { fps: 60 }]) {
    assert.deepEqual(names(compare(pitch(o), goal)), [], JSON.stringify(o));
  }
});

const SWING_MISTAKES = [
  ['dropping the back shoulder', { drop: 18 }, 'shoulderDrop:high'],
  ['pulling out', { open: 45 }, 'shoulderOpenEarly:high'],
  ['casting', { cast: 0.22 }, 'casting:high'],
  ['lunging', { lunge: 0.28 }, 'plantWeight:high'],
  ['over-striding', { stride: 0.42 }, 'stride:high'],
  ['narrow stance', { stance: 0.4 }, 'stanceWidth:low'],
  ['front leg giving way', { frontKnee: 0.14 }, 'frontLeg:low'],
  ['hands starting low', { handsLow: 0.18 }, 'stanceHands:low'],
  ['leaning over the front', { lean: 22 }, 'contactLean:high'],
];
for (const [what, o, want] of SWING_MISTAKES) {
  test(`notices ${what}`, () => {
    const r = compare(swing(o), swing());
    assert.ok(names(r).slice(0, 3).includes(want), `got ${names(r).join(', ') || 'nothing'}`);
    assert.ok(r.score < 100);
  });
}

const PITCH_MISTAKES = [
  ['bending over at release', { bend: 22 }, 'releaseLean:high'],
  ['dropping the throwing shoulder', { drop: 22 }, 'releaseTilt:high'],
  ['a short stride', { stride: 0.55 }, 'pitchStride:low'],
  ['a bent arm', { bentArm: 0.16 }, 'armCircle:low'],
  ['the front leg giving way', { frontKnee: 0.16 }, 'releaseLeg:low'],
];
for (const [what, o, want] of PITCH_MISTAKES) {
  test(`notices ${what} in a pitch`, () => {
    const r = compare(pitch(o), pitch());
    assert.ok(names(r).slice(0, 3).includes(want), `got ${names(r).join(', ') || 'nothing'}`);
  });
}

test('slow-motion goal video still compares, without the timing checks', () => {
  const goal = swing({ slow: 6 });
  assert.ok(goal.slow);
  assert.equal(goal.metrics.swingTime, undefined);
  near(goal.times.contact / 6, 2.165, 0.05, 'contact');
  assert.deepEqual(names(compare(swing(), goal)), []);
  const wrong = compare(swing({ drop: 18 }), goal);
  assert.equal(names(wrong)[0], 'shoulderDrop:high');
});

test('a picked contact moment replaces the estimate', () => {
  const s = analyzeHitting(batter(), { side: 'R', contact: 2.1 });
  near(s.times.contact, 2.1, 0.02, 'contact');
});

test('a different camera angle drops the checks it would spoil', () => {
  const goal = swing(), mine = swing({ stride: 0.42 });
  const r = compare({ ...mine, view: goal.view + 50 }, goal);
  assert.ok(r.viewOff);
  assert.ok(!names(r).includes('stride:high'));
  assert.ok(r.skipped.some((s) => s.id === 'stride' && s.reason === 'angle'));
});

test('clips without a swing or a pitch are refused, not guessed at', () => {
  const still = batter().slice(0, 30);
  const nobody = still.map((f) => ({ ...f, p: null, w: null }));
  assert.equal(analyzeHitting(nobody, { side: 'R' }).reason, 'no-player');
  assert.equal(analyzePitching(still, { side: 'R' }).reason, 'no-pitch');
  assert.equal(analyzePitching([], { side: 'R' }).ok, false);
  assert.equal(analyzeHitting([], { side: 'R' }).ok, false);
});

function stream(sport, frames, side = 'R') {
  const w = new Watcher({ sport, side });
  const out = [];
  for (const f of frames) { const r = w.push(f); if (r) out.push({ ...r, heard: f.t }); }
  return out;
}
const later = (frames, by) => frames.map((f) => ({ ...f, t: f.t + by }));

test('live: each swing is reported once, soon after it ends', () => {
  const reps = stream('hitting', [...batter(), ...later(batter({ drop: 18 }), 3.2)]);
  assert.equal(reps.length, 2);
  for (const [i, r] of reps.entries()) {
    near(r.rep.times.contact, 2.165 + i * 3.2, 0.05, 'contact');
    assert.ok(r.heard - r.rep.times.contact < 0.7, 'within 0.7 s of contact');
  }
  assert.equal(names(compare(reps[1].rep, reps[0].rep))[0], 'shoulderDrop:high');
});

test('live: each pitch is reported once, and swings are not pitches', () => {
  assert.equal(stream('pitching', [...pitcher(), ...later(pitcher(), 3)]).length, 2);
  assert.equal(stream('pitching', batter()).length, 0);
  assert.equal(stream('hitting', pitcher()).length, 0);
});

test('a whole practice keeps what looks like the real thing, also when told it is slowed', () => {
  const real = (move, frames, slow, side = 'R') => {
    const track = new Track(frames), at = MOVES[move].spots(track, side)[0], r = MOVES[move].analyze(track, { side, slow, near: at });
    return r.ok && plausible(track, r, r.stretch);
  };
  assert.ok(real('hitting', batter(), false));
  assert.ok(real('pitching', pitcher(), false));
  for (const slow of [4, 8]) {
    assert.ok(real('hitting', batter({ slow }), true), `a swing slowed ${slow} times`);
    assert.ok(real('pitching', pitcher({ slow }), true), `a pitch slowed ${slow} times`);
    assert.ok(!real('hitting', batter({ slow }), false), `slowed ${slow} times, and nobody said so`);
  }
  assert.ok(!real('hitting', pitcher(), false), 'a pitch is no swing');
});

test('live: a still batter is measured before the swing', () => {
  const w = new Watcher({ sport: 'hitting', side: 'R' });
  let seen = null;
  for (const f of batter({ stance: 0.4 })) { if (f.t < 1.3) { w.push(f); seen = w.stance() ?? seen; } }
  assert.ok(seen);
  const r = compare({ sport: 'hitting', ...seen }, swing());
  assert.ok(names(r).includes('stanceWidth:low'));
});

test('the coach stays on one thing, notices progress, then moves on', () => {
  const goal = swing();
  const say = (o, focus) => callOut(compare(swing(o), goal), focus);
  const one = say({ drop: 30 }, null);
  assert.match(one.say, /back shoulder/);
  const two = say({ drop: 16 }, one.focus);
  assert.match(two.say, /^Better/);
  const three = say({ stride: 0.42 }, two.focus);
  assert.match(three.say, /^Your back shoulder stayed up\. Now, /);
  const four = say({}, three.focus);
  assert.match(four.say, /matches your goal/);
  assert.equal(four.focus, null);
});

test('habits count what keeps happening', () => {
  const goal = swing();
  const set = [{ drop: 18 }, { drop: 20 }, {}, { drop: 16 }].map((o) => compare(swing(o), goal));
  const [top] = habits(set);
  assert.deepEqual([top.id, top.side, top.times, top.of], ['shoulderDrop', 'high', 3, 4]);
});

test('every check has complete wording and a real phase', () => {
  for (const [sport, checks] of [...Object.entries(CHECKS), ['hitting', BAT]]) {
    const phases = [...PHASES[sport].map(([id]) => id), 'launch'];
    for (const c of checks) {
      assert.ok(phases.includes(c.phase), c.id);
      assert.ok(c.low || c.high, c.id);
      for (const side of ['low', 'high']) {
        if (!c[side]) continue;
        const t = tell({ id: c.id, side });
        for (const k of ['title', 'cue', 'why', 'fix', 'good']) assert.ok(t[k]?.length > 3, `${c.id} ${side} ${k}`);
        assert.ok(t.cue.length < 60, `${c.id} cue is short enough to say`);
        for (const v of [-40, 0, 13, 250]) assert.ok(t.say(v).every((x) => x.length && !/NaN|undefined/.test(x)), `${c.id} reads ${v}`);
      }
    }
  }
});

const bunt = (o = {}) => analyzeBunting(bunter(o), { side: o.side ?? 'R' });

test('finds a held bunt and matches it with itself', () => {
  const b = bunt();
  assert.ok(b.ok);
  near(b.times.square, 1.2, 0.15, 'squared');
  near(b.times.finish, 2.65, 0.15, 'end');
  assert.ok(b.times.stance < 1);
  for (const o of [{ side: 'L' }, { fps: 60 }, { camera: { zoom: 0.3 } }]) assert.deepEqual(names(compare(bunt(o), b)), [], JSON.stringify(o));
  assert.equal(analyzeBunting(batter().slice(0, 40), { side: 'R' }).reason, 'no-bunt');
});

for (const [what, o, want] of [
  ['a low bat', { low: 0.25 }, 'buntHands:low'], ['a bat held close', { close: 0.2 }, 'buntReach:low'], ['straight legs', { stiff: 0.09 }, 'buntKnees:low'],
  ['not turning', { closed: 50 }, 'buntTurn:low'], ['stabbing at it', { stab: 0.18 }, 'buntStill:high'],
]) test(`notices ${what} in a bunt`, () => { const r = names(compare(bunt(o), bunt())); assert.ok(r.slice(0, 2).includes(want), r.join(', ') || 'nothing'); });

test('a slap is read on the run, without the checks for standing still', () => {
  const slap = (o) => analyzeSlapping(batter({ side: 'L', run: 1, ...o }), { side: 'L' });
  const goal = slap();
  assert.ok(goal.ok);
  near(goal.times.contact, 2.165, 0.06, 'contact');
  assert.ok(!goal.metrics.stride && !goal.metrics.headDrift);
  assert.deepEqual(names(compare(slap({ fps: 60 }), goal)), []);
  assert.equal(names(compare(slap({ open: 45 }), goal))[0], 'shoulderOpenEarly:high');
});

test('live: a bunt is reported once, when it ends', () => {
  const w = new Watcher({ move: 'bunting', side: 'R' });
  const out = [];
  for (const f of [...bunter(), ...later(bunter({ low: 0.25 }), 3.2)]) { const r = w.push(f); if (r) out.push({ ...r, heard: f.t }); }
  assert.equal(out.length, 2);
  assert.ok(out[0].heard < 3.2);
  assert.equal(names(compare(out[1].rep, out[0].rep))[0], 'buntHands:low');
});

test('every goal type has a move the app can measure', () => {
  for (const kinds of Object.values(KINDS)) for (const [name, move] of kinds) assert.ok(name && MOVES[move] && CHECKS[move] && PHASES[move], name);
});

test('a second goal of the same kind gets its own name', () => {
  const goals = [{ sport: 'pitching', name: 'Fastball' }, { sport: 'pitching', name: 'Fastball 2' }, { sport: 'hitting' }];
  assert.deepEqual(['Fastball', 'Changeup', 'Full swing'].map((n) => freeName(n, goals)), ['Fastball 3', 'Changeup', 'Full swing 2']);
});

test('a coach can turn checks off, change how strict they are and reword them', () => {
  const goal = swing(), bad = swing({ drop: 18 });
  const run = (settings, mine = bad) => compare(mine, goal, coached(CHECKS.hitting, settings));
  assert.ok(!names(run({ checks: { shoulderDrop: { off: true } } })).includes('shoulderDrop:high'));
  assert.ok(run({ strict: 'loose' }).faults[0].off < run(null).faults[0].off);
  assert.ok(run({ strict: 'loose', checks: { shoulderDrop: { strict: 'strict' } } }).faults[0].off > run(null).faults[0].off);
  const own = run({ checks: { shoulderDrop: { high: { cue: 'Back elbow up!', fix: '' } } } });
  assert.equal(callOut(own, null).say, 'Back elbow up!');
  assert.match(tell(own.faults[0]).fix, /High tee/);
});

test('working on one thing keeps quiet about the rest', () => {
  const goal = swing();
  const say = (o, focus = null) => callOut(compare(swing(o), goal), focus, 'shoulderDrop');
  assert.match(say({ drop: 30, stride: 0.42 }).say, /back shoulder/);
  assert.match(say({ stride: 0.42 }).say, /^Your back shoulder stayed up/);
  assert.match(say({ drop: 16 }, say({ drop: 30 }).focus).say, /^Better/);
  const blind = compare(swing(), goal);
  blind.matches = [];
  assert.match(callOut(blind, null, 'shoulderDrop').say, /could not see/);
});

test('rough tracking only calls out clear faults', () => {
  const goal = swing(), a = compare(swing({ drop: 14 }), goal), b = compare({ ...swing({ drop: 14 }), lite: true }, goal);
  assert.ok(names(a).includes('shoulderDrop:high'));
  assert.ok(!names(b).includes('shoulderDrop:high'));
  assert.ok(names(compare({ ...swing({ drop: 30 }), lite: true }, goal)).includes('shoulderDrop:high'));
});

test('a session says what got better and what is next', () => {
  const goal = swing();
  const set = [{ drop: 20 }, { drop: 20 }, { drop: 20 }, { drop: 20, stride: 0.42 }, { stride: 0.42 }, { stride: 0.42 }, {}, { stride: 0.42 }].map((o) => compare(swing(o), goal));
  const s = summarize(set);
  assert.equal(s.count, 8);
  assert.equal(s.best, 6);
  assert.equal(s.better[0].id, 'shoulderDrop');
  assert.equal(s.next.id, 'stride');
  assert.match(spoken(s, { one: 'swing', many: 'swings' }), /^That's 8 swings\. You got better at this: shoulder level\. Next time, work on stride\. Shorter stride\.$/);
  const fixed = summarize([{ drop: 20 }, { drop: 20 }, {}, {}, { stride: 0.42 }].map((o) => compare(swing(o), goal)));
  assert.deepEqual([fixed.better[0].id, fixed.next.id], ['shoulderDrop', 'stride'], 'what was fixed is not next');
  assert.equal(summarize([{ drop: 20 }, { drop: 20 }, {}, {}].map((o) => compare(swing(o), goal))).next, null);
  assert.deepEqual(aimed(set, 'shoulderDrop'), { good: 4, seen: 8 });
  assert.equal(spoken(summarize([]), { one: 'swing', many: 'swings' }), '');
  assert.match(spoken(summarize([compare(goal, goal)]), { one: 'swing', many: 'swings' }), /1 swing\. Nothing kept/);
});

test('progress is grouped by day, then by week, and follows each problem', () => {
  const goal = swing(), at = (d) => +new Date(2026, 2, d, 17);
  const rep = (d, o) => ({ created: at(d), result: compare(swing(o), goal) });
  const days = periods([rep(3, { drop: 20 }), rep(3, {}), rep(9, {})]);
  assert.deepEqual([days.by, days.list.map((p) => p.count)], ['day', [2, 1]]);
  const weeks = periods([rep(2, { drop: 20 }), rep(4, { drop: 20 }), rep(10, { drop: 20 }), rep(11, {}), rep(24, {})]);
  assert.deepEqual([weeks.by, weeks.list.map((p) => p.count)], ['week', [2, 2, 1]]);
  assert.equal(new Date(weeks.list[0].start).getDay(), 1);
  const [top] = trends(weeks.list);
  assert.deepEqual([top.id, top.shares], ['shoulderDrop', [1, 0.5, 0]]);
  assert.deepEqual(periods([]).list, []);
});

/** Boxes an object finder would draw for a swing with a known path. */
function boxesFor(track, s, { up = 0, tee = 0.25, fly = 12 } = {}) {
  const foot = track.P(s.events.contact, 27), at = { x: foot.x + tee * s.scale, y: track.hands(s.events.contact).y + 0.4 * s.scale };
  const boxes = Array.from({ length: track.n }, (_, i) => {
    const h = track.hands(i), u = Math.min(1, Math.max(0, (track.t[i] - s.times.launch) / 0.3)), out = [];
    const way = (1 - u) * Math.PI * 0.75; // from up and back to straight at the pitcher
    const reach = 1.5 * s.scale, dx = -Math.cos(Math.PI * u + (1 - u) * 0.8) * reach, x = h.x + dx;
    const y = u > 0.2 ? at.y - Math.tan((up * Math.PI) / 180) * (x - at.x) : h.y - Math.sin(way) * reach;
    out.push({ kind: 'bat', x: Math.min(x, h.x), y: Math.min(y, h.y), w: Math.abs(x - h.x), h: Math.abs(y - h.y), s: 0.6 });
    const size = 0.16 * s.scale, dt = track.t[i] - s.times.contact, box = (cx, cy) => ({ kind: 'ball', x: cx - size / 2, y: cy - size / 2, w: size, h: size, s: 0.4 });
    if (dt <= 0.001) out.push(box(at.x, at.y));
    else out.push(box(at.x + dt * 14 * s.scale, at.y - dt * 14 * s.scale * Math.tan((fly * Math.PI) / 180)));
    return out;
  });
  return { boxes, at };
}

test('reads the bat path, the contact point and the ball from boxes', () => {
  const track = new Track(batter()), s = analyzeHitting(track, { side: 'R' });
  const read = (o) => {
    const { boxes, at } = boxesFor(track, s, o), ball = restingBall(track, s, boxes);
    near(ball.x, at.x, 0.01, 'ball');
    const tips = boxes.map((b, i) => barrel(track.hands(i), b, s.scale));
    assert.ok(batMeets(track, s, tips, ball));
    assert.ok(!batMeets(track, s, tips, { ...ball, y: ball.y + 1.5 * s.scale }));
    return measureBat(track, s, { boxes, ball, tips });
  };
  const level = read(), upper = read({ up: 25, tee: 0.8, fly: 40 });
  for (const m of [level, upper]) assert.deepEqual(Object.keys(m).sort(), ['ballAngle', 'batAngle', 'contactPoint', 'swingPath']);
  near(level.swingPath.value, 0, 4, 'level path');
  near(upper.swingPath.value, 25, 5, 'upward path');
  near(level.ballAngle.value, 12, 1, 'ball');
  assert.ok(upper.contactPoint.value - level.contactPoint.value > 10);
  const r = compare({ ...s, metrics: upper }, { ...s, metrics: level }, BAT);
  assert.deepEqual(names(r).sort(), ['ballAngle:high', 'contactPoint:high', 'swingPath:high']);
  assert.deepEqual(measureBat(track, s, { boxes: [], ball: null, tips: new Array(track.n).fill(null) }), {});
  assert.equal(restingBall(track, s, new Array(track.n).fill(null)), null);

  // Hardly seen on the way to the ball: no path. One wild point: left out.
  const { boxes } = boxesFor(track, s), tips = boxes.map((b, i) => barrel(track.hands(i), b, s.scale));
  assert.ok(clearPath(s, tips, boxes));
  const few = tips.map((t, i) => (i > s.events.launch && i < s.events.contact ? null : t));
  assert.ok(!clearPath(s, few, boxes) && !measureBat(track, s, { boxes, tips: few, ball: null }).swingPath);
  const wild = tips.map((t, i) => (i === s.events.contact ? { x: t.x, y: t.y - 2 * s.scale } : t));
  assert.equal(steady(wild, s.scale)[s.events.contact], null);
  assert.ok(steady(tips, s.scale).filter(Boolean).length >= track.n - 2);
});

test('the ball leaving the tee marks contact, a bat passing by does not', () => {
  const track = new Track(batter()), s = analyzeHitting(track, { side: 'R' }), c = s.events.contact;
  const change = (f) => Array.from({ length: track.n }, (_, i) => f(i));
  assert.equal(ballLeaves(track, s, change((i) => (i > c + 1 ? 60 : 5))), c + 1);
  assert.equal(ballLeaves(track, s, change((i) => (i === c ? 60 : 5))), null);
  assert.equal(ballLeaves(track, s, change(() => null)), null);
});

test('the basic swing and pitch match themselves, both hands, and forgive small differences', () => {
  for (const [move, { make }] of Object.entries(BASICS)) for (const side of ['R', 'L']) {
    const goal = { ...MOVES[move].analyze(make(side, 45), { side }), basic: true };
    assert.ok(goal.ok, `${move} ${side}`);
    const same = compare(MOVES[move].analyze(make(side, 30), { side }), goal);
    assert.deepEqual(same.faults.map((f) => f.id), [], `${move} ${side}`);
    assert.equal(same.score, 100);
  }
  const goal = MOVES.hitting.analyze(BASICS.hitting.make('R', 45), { side: 'R' });
  const near = MOVES.hitting.analyze(batter({ stance: 0.54, stride: 0.14, tall: 0.03, sink: 0.03, heel: 0.04, drop: 16, open: -8, soft: 0.12 }), { side: 'R' });
  const bad = MOVES.hitting.analyze(batter({ stance: 0.54, stride: 0.14, tall: 0.03, sink: 0.03, heel: 0.04, drop: 26, open: -8, soft: 0.12 }), { side: 'R' });
  const ids = (rep, g) => compare(rep, g).faults.map((f) => f.id);
  assert.ok(ids(near, goal).includes('shoulderDrop') && !ids(near, { ...goal, basic: true }).includes('shoulderDrop'));
  assert.ok(ids(bad, { ...goal, basic: true }).includes('shoulderDrop'), 'a clearly dropped shoulder still counts');
  assert.ok(!compare(bad, { ...goal, basic: true }).matches.some((m) => m.check.timing), 'its timing is not a goal');
});

test('practice days are counted by week, from Monday', () => {
  const at = (d, h = 17) => new Date(2026, 2, d, h).getTime(); // March 2026, where clocks change in many places
  const now = at(18), r = practiceDays([at(2), at(10), at(10, 9), at(16), at(18, 8)], 4, now);
  assert.equal(r.inRow, 3);
  assert.equal(r.thisWeek, 2);
  assert.deepEqual(r.weeks.map((w) => w.map((d) => d.count).join('')), ['0000000', '1000000', '0200000', '1010000']);
  assert.ok(r.weeks.every((w) => new Date(w[0].start).getDay() === 1 && new Date(w[6].start).getDay() === 0));
  assert.deepEqual(r.weeks.at(-1).map((d) => d.off), [false, false, false, true, true, true, true]);
  assert.equal(practiceDays([at(10)], 4, now).inRow, 1, 'a week that has only just begun does not break it');
  assert.equal(practiceDays([at(2)], 4, now).inRow, 0);
  assert.equal(practiceDays([], 4, now).inRow, 0);
});

test('medals: each one is won once, on the day it was reached, and is never lost', () => {
  const at = (d, h = 17, m = 9) => new Date(2026, m, d, h).getTime(); // from October 2026, where clocks change in many places
  const rep = (created, score = null, live = true) => ({ created, score, live });
  const won = (r) => Object.fromEntries(r.all.filter((x) => x.at).map((x) => [x.id, x.at]));
  assert.deepEqual(won(medals([])), {});
  const nine = Array.from({ length: 9 }, (_, i) => rep(at(20, 10) + i * 6e4, 60));
  assert.deepEqual(won(medals(nine)), {});
  const ten = [...nine, rep(at(20, 11), 83)];
  assert.deepEqual(won(medals([...ten].reverse())), { reps10: at(20, 11), match70: at(20, 11), match80: at(20, 11) });
  assert.deepEqual(medals(ten).have, { reps: 10, days: 1, weeks: 1, match: 83 });
  // Four weeks in a row over the change of the clocks; videos from the camera roll do not count as practice.
  const weeks = [rep(at(20)), rep(at(27)), rep(at(5, 17, 10)), rep(at(14, 17, 10), null, false), rep(at(9, 17, 10))];
  assert.deepEqual(won(medals(weeks)), { days3: at(5, 17, 10), weeks2: at(27), weeks3: at(5, 17, 10), weeks4: at(9, 17, 10) });
  const gap = [rep(at(1)), rep(at(20)), rep(at(27))];
  assert.equal(medals(gap).have.weeks, 2);
  assert.equal(won(medals([], { reps10: 5 })).reps10, 5, 'deleting videos takes nothing away');
});

test('then and now: what was put right, what is still off and what is new', () => {
  const read = (o) => MOVES.hitting.analyze(batter(o), { side: 'R' }), goal = read({});
  const diff = changes(compare(read({ drop: 24 }), goal), compare(read({ stride: 0.42 }), goal));
  assert.ok(diff.fixed.some((f) => f.id === 'shoulderDrop') && diff.fresh.some((f) => f.id === 'stride'));
  assert.ok(!diff.still.some((f) => f.id === 'shoulderDrop'));
  const [f] = diff.fixed.filter((x) => x.id === 'shoulderDrop');
  assert.ok(Math.abs(f.mine - f.goal) < Math.abs(f.then - f.goal));
  assert.ok(tell(f).title && tell(f).say(f.then).length === 2);
  const same = compare(read({ drop: 24 }), goal);
  assert.ok(changes(same, same).still.some((x) => x.id === 'shoulderDrop'));
});

test('pitch speed comes with a fair range', () => {
  const m = mph({ seconds: 0.5, feet: 43, fps: 30 });
  assert.ok(Math.abs(m.value - 54.5) < 0.1 && m.low < m.value && m.high > m.value && m.high - m.low < 8);
  assert.ok(mph({ seconds: 0.5, feet: 43, fps: 60 }).high < m.high);
});

test('what several players keep doing comes first when most of them do it', () => {
  const habit = (id, side = 'low', weight = 1) => ({ id, side, check: { id, weight }, times: 3, of: 5, off: 1 });
  const got = shared([[habit('stride', 'high'), habit('hands')], [habit('hands'), habit('stride', 'high')], [habit('hands'), habit('stride')], []]);
  assert.deepEqual(got.map((s) => [s.id, s.side, s.players]), [['hands', 'low', 3], ['stride', 'high', 2]], 'too long and too short are not the same thing');
  assert.deepEqual(shared([[habit('hands')], []]), [], 'one player alone is not together');
  assert.deepEqual(shared([]), []);
});
