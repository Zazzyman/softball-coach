// Node has no IndexedDB, so these run on the store's in-memory fallback.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as store from '../src/store.js';
import { backup, freeze, open, pack, packCoach, packGoal, packRep, thaw } from '../src/backup.js';
import { crc32, makeZip, openZip } from '../src/zip.js';
import { MOVES } from '../src/analysis/moves.js';
import { batter, pitcher } from './player.mjs';
import { readWelcome, writeWelcome } from '../src/welcome.js';

const jpeg = (n) => new Blob([Uint8Array.from({ length: 50 }, (_, i) => (i * n) % 256)]);
function clip(o = {}) {
  const sport = o.sport ?? 'hitting', frames = (sport === 'hitting' ? batter() : pitcher()).map((f, i) => ({ ...f, jpeg: jpeg(i + 1) }));
  const { events, ...analysis } = MOVES[sport].analyze(frames, { side: 'R' });
  return { id: store.newId(), kind: 'rep', sport, side: 'R', source: 'live', created: Date.now(), width: 640, height: 360, analysis, thumb: new Uint8Array([1, 2, 3]).buffer, frames, ...o };
}
async function wipe() {
  for (const r of await store.list()) await store.remove(r.id);
  await store.saveCoach(null);
  store.setPrefs({ player: undefined });
  return store.addPlayer({ name: 'Me', auto: true });
}

test('clips saved before there were players go to the first one', async () => {
  const old = clip({ kind: 'goal' });
  await store.put(old, { id: old.id, frames: [] });
  const [me] = await store.players();
  assert.equal(me.name, 'Me');
  assert.equal((await store.goalFor('hitting')).id, old.id);
  assert.equal((await store.list()).find((r) => r.id === old.id).player, me.id);
});

test('each player has their own goals, and the newest goal is the one in use', async () => {
  const me = await wipe(), two = await store.addPlayer({ name: 'Two', bats: 'L' });
  const a = clip({ kind: 'goal', name: 'Full swing' }), b = clip({ kind: 'goal', name: 'Slap' });
  await store.save(a); await store.save(b);
  assert.equal((await store.goalFor('hitting')).name, 'Slap');
  await store.chooseGoal((await store.clips('goal', 'hitting')).find((g) => g.name === 'Full swing'));
  assert.equal((await store.goalFor('hitting')).id, a.id);
  store.setPrefs({ player: two.id });
  assert.equal(await store.goalFor('hitting'), null);
  assert.equal(store.sideFor('hitting', await store.player()), 'L');
  assert.equal(await store.removePlayer(me.id), true);
  assert.equal((await store.list()).filter((r) => r.kind === 'goal').length, 0);
  assert.equal(await store.removePlayer(two.id), false);
});

test('old videos are dropped but their numbers stay, starred ones are kept', async () => {
  await wipe();
  const base = clip(), t0 = Date.now() - 1e6;
  for (let i = 0; i < 64; i++) await store.save({ ...base, id: store.newId(), created: t0 + i * 1000, starred: i === 0 });
  const reps = await store.clips('rep', 'hitting');
  assert.equal(reps.length, 64);
  assert.equal(reps.filter((r) => r.light).length, 2);
  // The starred one stays, and so does the very first one after it, to look back at.
  assert.ok(!reps.at(-1).light && !reps.at(-2).light && reps.at(-3).light && reps.at(-3).analysis.metrics.stride);
  assert.equal(await store.load(reps.at(-3).id), null);
});

test('the best ones of a long practice keep their video until the next practice', async () => {
  const me = await wipe(), t = Date.now() - 1e6, goal = clip({ kind: 'goal', created: t });
  await store.save(goal);
  const off = () => { const c = clip(); return { ...c, analysis: { ...c.analysis, metrics: Object.fromEntries(Object.entries(c.analysis.metrics).map(([k, m]) => [k, { ...m, value: m.value + 90 }])) } }; };
  const make = (n, session, good = []) => Array.from({ length: n }, (_, i) => ({ ...(good.includes(i) ? clip() : off()), id: `${session}-${i}`, player: me.id, session, goal: goal.id, created: t + (session === 'one' ? 0 : 5e5) + i }));
  for (const r of make(75, 'one', [3, 5, 6, 9])) await store.save(r);
  const has = async (id) => !(await store.list()).find((r) => r.id === id).light;
  for (const i of [0, 3, 5, 6, 74]) assert.ok(await has(`one-${i}`), `${i} has its video`);
  for (const i of [1, 4, 9]) assert.ok(!await has(`one-${i}`), `${i} is only numbers now`);
  for (const r of make(3, 'two')) await store.save(r);
  assert.ok(!await has('one-3'), 'after that they go like the others');
});

test('zip files hold up, and damage is noticed', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const data = new Uint8Array(1000).map((_, i) => i);
  const zip = await makeZip([{ name: 'a.txt', data }, { name: 'é/b.bin', data: new Uint8Array() }]);
  const back = await openZip(zip);
  assert.deepEqual(back.names, ['a.txt', 'é/b.bin']);
  assert.deepEqual(await back.read('a.txt'), data);
  const bytes = new Uint8Array(await zip.arrayBuffer());
  bytes[200] ^= 1;
  await assert.rejects((await openZip(new Blob([bytes]))).read('a.txt'));
  await assert.rejects(openZip(new Blob(['hello'])));
  await assert.rejects(back.read('nope'));
});

test('a clip survives being turned into bytes', () => {
  const v = { a: [1, null, 'x'], p: new Float32Array([1.5, -2]), b: new Uint8Array([9, 8]).buffer };
  const w = thaw(freeze(v));
  assert.deepEqual([...w.p], [1.5, -2]);
  assert.deepEqual([...new Uint8Array(w.b)], [9, 8]);
  assert.deepEqual(w.a, v.a);
});

test('a backup brings everything back on an empty phone', async () => {
  const me = await wipe();
  await store.put({ ...me, name: 'Sam' });
  await store.addPlayer({ name: 'Riley' });
  store.setPrefs({ player: me.id });
  const goal = clip({ kind: 'goal', name: 'Full swing' }), rep = clip({ goal: goal.id, starred: true }), plain = clip({ goal: goal.id });
  for (const c of [goal, rep, plain]) await store.save(c);
  await store.saveCoach({ strict: 'loose', checks: { stride: { off: true } } });
  const all = await backup(), few = await backup({ only: true });
  assert.ok(few.size < all.size);
  await wipe();
  const got = await open(all);
  assert.deepEqual([got.type, got.clips, got.players], ['backup', 3, 2]);
  assert.deepEqual((await store.players()).map((p) => p.name), ['Sam', 'Riley']);
  assert.equal((await store.player()).name, 'Sam', 'whoever was up is up again');
  assert.equal((await store.goalFor('hitting')).id, goal.id);
  assert.equal(store.coachSettings().checks.stride.off, true);
  const back = await store.load(rep.id);
  assert.equal(back.frames.length, rep.frames.length);
  assert.deepEqual([...back.frames[3].p], [...rep.frames[3].p]);
  assert.deepEqual(new Uint8Array(await back.frames[3].jpeg.arrayBuffer()), new Uint8Array(await rep.frames[3].jpeg.arrayBuffer()));
  assert.equal((await open(all)).clips, 0, 'opening it twice adds nothing');
  await wipe();
  assert.equal((await open(few)).clips, 2);
  assert.equal((await store.clips('rep', 'hitting')).filter((r) => r.light).length, 1, 'the rest keeps its numbers');
});

test('a restore that was cut off halfway leaves no empty player behind', async () => {
  await wipe();
  for (const p of await store.players()) await store.update(p.id, { name: 'Sam', auto: undefined, created: 5 });
  const sam = (await store.players())[0], rep = clip();
  await store.save(rep);
  const file = await backup({});
  await store.remove(rep.id); await store.remove(sam.id);
  await store.addPlayer({ name: 'Me', auto: true });
  // Sam got here before the app was closed, and is older, so in use from then on.
  await store.addPlayer({ ...sam });
  store.setPrefs({ player: undefined });
  assert.equal((await store.player()).id, sam.id);
  await open(file);
  assert.deepEqual((await store.players()).map((p) => p.name), ['Sam']);
  assert.equal((await store.clips('rep')).length, 1);
});

test('a goal sent to a teammate becomes theirs, a swing opens under its player', async () => {
  const me = await wipe();
  await store.put({ ...me, name: 'Sam', auto: false });
  const goal = clip({ kind: 'goal', name: 'Slap' }), rep = clip({ goal: goal.id });
  await store.save(goal); await store.save(rep);
  const g = await packGoal(goal), s = await packRep((await store.clips('rep'))[0], goal);
  const you = await wipe();
  assert.equal((await open(g)).goal.name, 'Slap');
  assert.equal((await store.goalFor('hitting')).player, you.id);
  const got = await open(s);
  assert.equal(got.rep.id, rep.id);
  assert.equal((await store.player()).name, 'Sam');
  assert.equal((await store.goalFor('hitting')).id, goal.id);
  assert.ok((await store.players()).some((p) => p.id === you.id));
});

test('coach settings travel, and only expected things get in', async () => {
  await wipe();
  await store.saveCoach({ strict: 'strict', checks: { shoulderDrop: { high: { cue: 'Back elbow up!' } } } });
  const got = await open(await packCoach());
  assert.equal(got.settings.checks.shoulderDrop.high.cue, 'Back elbow up!');
  const bad = await open(await pack('coach', { coach: { strict: '<b>', checks: { nope: {}, stride: { low: { cue: 'x'.repeat(500), title: 'no' } } } } }));
  assert.deepEqual(Object.keys(bad.settings.checks), ['stride']);
  assert.equal(bad.settings.strict, undefined);
  assert.equal(bad.settings.checks.stride.low.cue.length, 80);
  assert.equal(bad.settings.checks.stride.low.title, undefined);
  await assert.rejects(open(await makeZip([{ name: 'softball.json', data: new TextEncoder().encode('{"app":"x"}') }])));
  const odd = clip();
  odd.analysis = { ...odd.analysis, sport: 'chess' };
  await store.save(odd);
  await assert.rejects(open(await pack('swing', { ids: [odd.id], players: [] })), /nothing/);
});

test('notes and timed pitches are in a backup, notes are not in a swing sent to someone', async () => {
  const me = await wipe();
  await store.put({ ...me, name: 'Sam', auto: false });
  const goal = clip({ kind: 'goal', name: 'Basic swing' });
  goal.analysis = { ...goal.analysis, basic: true };
  const rep = clip({ goal: goal.id });
  await store.save(goal); await store.save(rep);
  await store.update(rep.id, { note: 'Felt loose' });
  const timed = { id: store.newId(), kind: 'speed', player: me.id, what: 'pitch', seconds: 0.5, feet: 43, fps: 60, created: Date.now() };
  await store.put(timed);
  await store.put({ ...timed, id: store.newId(), seconds: -4 });
  const all = await backup(), sent = await packRep((await store.clips('rep'))[0], goal);
  await wipe();
  await open(all);
  const rows = await store.list();
  assert.equal(rows.find((r) => r.id === rep.id).note, 'Felt loose');
  assert.equal(rows.find((r) => r.id === goal.id).analysis.basic, true);
  assert.deepEqual(rows.filter((r) => r.kind === 'speed'), [timed], 'one that cannot be right is left out');
  await wipe();
  await open(sent);
  const got = (await store.list()).find((r) => r.id === rep.id);
  assert.ok(got && !('note' in got));
});

test('a coach’s drawing comes back with a swing, and medals are in a backup', async () => {
  const me = await wipe();
  await store.put({ ...me, name: 'Sam', auto: false, medals: { reps10: 5, nonsense: 1, weeks2: 'x' } });
  const rep = clip({}), t = rep.frames[1].t, line = (colour) => ({ tool: 'line', colour, pts: [0.1, 0.2, 0.3, 0.4] });
  await store.save(rep);
  await store.update(rep.id, { note: 'Mine', drawn: [{ t: 9, lines: [line(1)] }] });
  const kept = await backup();
  // At the coach's: the swing arrives with what was drawn, and goes back with more.
  const sent = await packRep((await store.clips('rep'))[0], null);
  await wipe();
  await open(sent);
  const there = (await store.list()).find((r) => r.id === rep.id);
  assert.deepEqual(there.drawn, [{ t: 9, lines: [line(1)] }]);
  await store.update(rep.id, { drawn: [{ t, lines: [line(0), { tool: 'bomb', colour: 0, pts: [1, 2] }, { tool: 'pen', colour: 7, pts: [1, 2] }, { tool: 'pen', colour: 1, pts: [1, 'a'] }] }] });
  const back = await packRep((await store.list()).find((r) => r.id === rep.id), null);
  await wipe();
  await open(kept);
  assert.deepEqual((await store.players()).find((p) => p.id === me.id).medals, { reps10: 5 });
  await open(back);
  const got = (await store.list()).find((r) => r.id === rep.id);
  assert.equal(got.note, 'Mine', 'what was there stays');
  assert.deepEqual(got.drawn, [{ t, lines: [line(0)] }, { t: 9, lines: [line(1)] }].sort((x, y) => x.t - y.t));
});

test('the days a week a player wants are in a backup, and nonsense is left out', async () => {
  for (const [weekly, want] of [[3, 3], [undefined, undefined], ['x', undefined], [99, undefined]]) {
    const me = await wipe();
    await store.put({ ...me, name: 'Sam', auto: false, weekly });
    await store.save(clip({}));
    const kept = await backup();
    await wipe();
    await open(kept);
    assert.equal((await store.players()).find((p) => p.id === me.id).weekly, want);
  }
});

test('a welcome link carries its words, and a damaged one is refused', () => {
  const said = { to: 'Zoë 🥎', from: 'Coach', note: 'Swing <b>hard</b>, have fun!' };
  assert.deepEqual(readWelcome(writeWelcome(said)), said);
  assert.match(writeWelcome(said), /^[\w-]+$/);
  assert.equal(readWelcome(writeWelcome({ to: '🥎'.repeat(90), from: '', note: 'x'.repeat(999) })).note.length, 200);
  for (const bad of ['', 'x', '%%%', writeWelcome(said).slice(0, 12), btoa('{"to":1}'), btoa('[1,2,3]'), btoa('null')]) assert.equal(readWelcome(bad), null);
});
