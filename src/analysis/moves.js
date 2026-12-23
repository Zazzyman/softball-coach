// The four things the app can coach, and what each needs. A clip's sport is
// 'hitting' or 'pitching'; its move says which kind of hitting it is.
import { analyzeHitting, analyzeSlapping, swingPeaks } from './hitting.js';
import { analyzeBunting, holds } from './bunting.js';
import { analyzePitching, releases } from './pitching.js';

const swings = (track) => swingPeaks(track).map((s) => s.time);
export const MOVES = {
  hitting: { sport: 'hitting', analyze: analyzeHitting, spots: swings, bat: true, rep: 'swing', reps: 'swings', act: 'Swing', ready: 'Get in your stance and swing', step: 'contact' },
  slapping: { sport: 'hitting', analyze: analyzeSlapping, spots: swings, bat: true, rep: 'slap', reps: 'slaps', act: 'Slap', ready: 'Get in your stance and slap', step: 'contact' },
  bunting: { sport: 'hitting', analyze: analyzeBunting, spots: (track, side) => holds(track, side).map((s) => s.time), rep: 'bunt', reps: 'bunts', act: 'Bunt', ready: 'Square around and hold it', step: 'the hold' },
  pitching: { sport: 'pitching', analyze: analyzePitching, spots: (track, side) => releases(track, side).map((s) => s.time), rep: 'pitch', reps: 'pitches', act: 'Pitch', ready: 'Pitch when you’re ready', step: 'the release' },
};
export const moveOf = (clip) => clip.analysis?.sport ?? clip.sport;

/** What a goal can be called, and which move it is measured as. */
export const KINDS = {
  hitting: [['Full swing', 'hitting'], ['Slap', 'slapping'], ['Bunt', 'bunting']],
  pitching: [['Fastball', 'pitching'], ['Changeup', 'pitching'], ['Drop ball', 'pitching'], ['Rise ball', 'pitching'], ['Curveball', 'pitching']],
};
/** A name no goal has yet: Fastball, Fastball 2, and so on. */
export function freeName(name, goals) {
  const taken = new Set(goals.map(goalName));
  let n = 1;
  while (taken.has(n > 1 ? `${name} ${n}` : name)) n++;
  return n > 1 ? `${name} ${n}` : name;
}
export const goalName = (goal) => goal?.name ?? KINDS[goal?.sport ?? 'hitting'][0][0];
