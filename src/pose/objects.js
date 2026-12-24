// Finds the bat and the ball in a finished clip, on the device itself. Too slow
// for live pictures, so it only runs on clips that are being checked or reviewed.
import { ObjectDetector } from '../../vendor/mediapipe/vision_bundle.mjs';
import { ballLeaves, barrel, batMeets, clearPath, measureBat, restingBall, steady } from '../analysis/bat.js';
import { Track } from '../analysis/track.js';
import { LM } from '../analysis/landmarks.js';
import { MOVES, moveOf } from '../analysis/moves.js';
import { file, surface } from './landmarker.js';
import { openPicture } from './extract.js';

const SIZE = 448; // pixels of the square around the player that is searched
const KINDS = { 'baseball bat': 'bat', 'sports ball': 'ball' };

const open = () => ObjectDetector.createFromOptions(
  { wasmLoaderPath: file('vision_wasm_internal.js'), wasmBinaryPath: file('vision_wasm_internal.wasm') },
  { canvas: surface(), baseOptions: { modelAssetPath: file('efficientdet_lite0.tflite'), delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.08, maxResults: 12, categoryAllowlist: Object.keys(KINDS) },
);

export const canReadBat = (clip) => !!MOVES[moveOf(clip)].bat;

/**
 * Reads the bat and ball in a clip { width, height, frames, analysis }, and
 * returns { analysis, bat }. Where a ball leaves a tee, contact moves to that
 * moment, unless the player set contact by hand (analysis.picked).
 * bat: { v, clear, metrics, tips: [[x, y] | null], ball }, to draw and to compare.
 * clear: the bat was seen well enough to draw where it went.
 */
export async function readBat(clip, { side = clip.side, onProgress = () => {}, signal } = {}) {
  const track = new Track(clip.frames);
  let swing = again(clip, side, track, clip.analysis);
  const { scale, stretch } = swing, H = clip.height;
  const from = track.indexAt(swing.times.launch - 0.4 * stretch), to = track.indexAt(swing.times.contact + 0.2 * stretch);
  const s = track.indexAt(swing.times.stance), wanted = new Set();
  // Every frame of the swing, thinned out for slow motion, and a few of the stance.
  const every = Math.max(1, Math.round((to - from) / 45));
  for (let i = from; i <= to; i += every) wanted.add(i);
  for (let i = Math.max(0, s - 2); i <= Math.min(track.n - 1, s + 2); i++) wanted.add(i);
  const list = [...wanted].filter((i) => track.ok[i]).sort((a, b) => a - b);

  const boxes = new Array(track.n).fill(null), pictures = new Map();
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = canvas.height = SIZE;
  const finder = await open();
  try {
    for (const [n, i] of list.entries()) {
      signal?.throwIfAborted();
      const img = await openPicture(clip.frames[i].jpeg);
      if (i >= from) pictures.set(i, img);
      const c = track.shoulders(i), side5 = scale * 5 * H, x0 = c.x * H - side5 / 2, y0 = c.y * H - side5 * 0.45, k = SIZE / side5;
      ctx.fillStyle = '#777';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.drawImage(img, -x0 * k, -y0 * k, img.width * k, img.height * k);
      if (i < from) img.close();
      boxes[i] = finder.detect(canvas).detections.map(({ categories: [c0], boundingBox: b }) => ({
        kind: KINDS[c0.categoryName], s: c0.score, x: (x0 + b.originX / k) / H, y: (y0 + b.originY / k) / H, w: b.width / k / H, h: b.height / k / H,
      }));
      onProgress((n + 1) / list.length);
      if (n % 3 === 2) await new Promise((r) => setTimeout(r)); // keeps the page alive
    }
  } catch (e) { for (const img of pictures.values()) img.close(); throw e; } finally { finder.close(); }

  const tips = steady(boxes.map((b, i) => (b ? barrel(track.hands(i), b, scale) : null)), scale);
  let ball = restingBall(track, swing, boxes);
  if (ball) {
    const gone = ballLeaves(track, swing, change(pictures, ball, track.n, H));
    // Something round that neither leaves nor gets hit is not the ball.
    if (gone == null && !batMeets(track, swing, tips, ball)) ball = null;
    if (gone != null && gone !== swing.events.contact && !swing.picked) {
      const next = again(clip, side, track, swing, track.t[gone]);
      if (next) swing = next;
    }
  }
  for (const img of pictures.values()) img.close();
  const { events, ...analysis } = swing;
  const round = (v) => Math.round(v * 1e4) / 1e4;
  return {
    analysis,
    bat: {
      v: 1, clear: clearPath(swing, tips, boxes), metrics: measureBat(track, swing, { tips, ball, boxes }),
      tips: tips.map((t) => t && [round(t.x), round(t.y)]), ball: ball && { x: round(ball.x), y: round(ball.y), size: round(ball.size) },
    },
  };
}

/** The clip's analysis with frame numbers, measured afresh when contact moves. */
function again(clip, side, track, was, contact) {
  if (contact == null) return { ...was, side: was.side ?? side, events: Object.fromEntries(Object.entries(was.times).map(([k, t]) => [k, track.indexAt(t)])) };
  const r = MOVES[moveOf(clip)].analyze(track, { side, slow: was.slow, contact });
  return r.ok ? { ...r, ...(was.lite ? { lite: true } : {}) } : null;
}

/** How much the picture around the ball differs from its usual look, per frame. */
function change(pictures, ball, n, H) {
  const N = 12, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = c.height = N;
  const s = ball.size * 1.1 * H, looks = new Map();
  for (const [i, img] of pictures) {
    g.drawImage(img, ball.x * H - s / 2, ball.y * H - s / 2, s, s, 0, 0, N, N);
    looks.set(i, g.getImageData(0, 0, N, N).data);
  }
  const early = [...looks.keys()].sort((a, b) => a - b).slice(0, 9).map((i) => looks.get(i));
  const usual = early[0]?.map((_, j) => early.map((d) => d[j]).sort((a, b) => a - b)[early.length >> 1]);
  return Array.from({ length: n }, (_, i) => {
    const d = looks.get(i);
    if (!d) return null;
    let sum = 0;
    for (let j = 0; j < d.length; j++) if (j % 4 !== 3) sum += Math.abs(d[j] - usual[j]);
    return sum / (N * N * 3);
  });
}
