// The app's own basic swing and pitch as joints in metres, for the figure.
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync(`${import.meta.dirname}/out`, { recursive: true });
const A = '../../src/analysis/';
const { BASICS } = await import(A + 'model.js'), { MOVES } = await import(A + 'moves.js'), { LM } = await import(A + 'landmarks.js');
for (const [move, { make }] of Object.entries(BASICS)) {
  const frames = make('R', 45), r = MOVES[move].analyze(frames, { side: 'R' }), t = r.times;
  const from = Math.min(...Object.values(t)) - 0.3, to = t.finish + 0.4, out = [];
  frames.forEach((f, i) => { if (f.t < from || f.t > to) return; const at = (k) => [(f.p[k * 4] - 0.9) / 0.42, (0.95 - f.p[k * 4 + 1]) / 0.42, f.p[k * 4 + 2] / 0.42];
    out.push({ i, t: f.t, bat: f.bat ? [(f.bat.x - 0.9) / 0.42, (0.95 - f.bat.y) / 0.42, f.bat.near] : null, j: Object.fromEntries(Object.entries(LM).map(([n, k]) => [n, at(k)])) }); });
  writeFileSync(`${import.meta.dirname}/out/${move}.json`, JSON.stringify({ times: t, frames: out })); console.log(move, out.length, out[0].i, out.at(-1).i, t);
}
