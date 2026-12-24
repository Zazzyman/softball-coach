// Finds a player's body points in a picture, on the device itself.
import { PoseLandmarker } from '../../vendor/mediapipe/vision_bundle.mjs';

const base = new URL('../../vendor/mediapipe/', import.meta.url);
export const file = (name) => new URL(name, base).href;

// Sizes are only for the progress bar, where the host does not send one.
const ENGINE = { name: 'vision_wasm_internal.wasm', size: 11153617 };
// 'full' is more exact. 'lite' takes about half the time, for slower phones.
const MODELS = {
  full: { name: 'pose_landmarker_full.task', size: 9398198 },
  lite: { name: 'pose_landmarker_lite.task', size: 5777746 },
};

const loading = new Map();

/** Loads a pose model once; later calls share it. onProgress gets 0 to 1. */
export function loadPose(onProgress = () => {}, model = 'full') {
  if (!loading.has(model)) {
    loading.set(model, create(onProgress, model).catch((e) => {
      loading.delete(model); // so that a later try starts afresh
      throw Object.assign(new Error('The body tracking could not load', { cause: e }), { name: 'CoachLoadError', old: e.message === 'old browser' });
    }));
  }
  return loading.get(model);
}

// The engine needs the browser's fast maths (SIMD), which iPhones have from iOS 16.4.
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const tooOld = () => !globalThis.WebAssembly?.validate?.(SIMD);

/**
 * Where the engine draws. Off screen is its own choice; where that has no
 * graphics, as in some Safari versions, a canvas of the page does the same.
 */
export function surface() {
  try {
    const safari = navigator.userAgent.match(/Version\/(\d+).*Safari/);
    if ((!safari || +safari[1] >= 17) && new OffscreenCanvas(1, 1).getContext('webgl2')) return new OffscreenCanvas(1, 1);
  } catch { /* no such thing here */ }
  return document.createElement('canvas');
}

async function create(onProgress, model) {
  if (tooOld()) throw new Error('old browser');
  const wanted = [ENGINE, MODELS[model]], total = wanted.reduce((s, d) => s + d.size, 0);
  const got = [0, 0];
  const [wasm, net] = await Promise.all(wanted.map(({ name, size }, i) => download(file(name), (n) => {
    got[i] = Math.min(n, size);
    onProgress((got[0] + got[1]) / total);
  })));
  const wasmUrl = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
  const forced = new URLSearchParams(location.search).get('delegate')?.toUpperCase();
  const tries = [];
  for (const delegate of forced ? [forced] : ['GPU', 'CPU']) {
    for (const wasmBinaryPath of [wasmUrl, file(ENGINE.name)]) tries.push({ delegate, wasmBinaryPath });
  }
  let error;
  for (const { delegate, wasmBinaryPath } of tries) {
    try {
      const canvas = surface();
      const engine = await PoseLandmarker.createFromOptions(
        { wasmLoaderPath: file('vision_wasm_internal.js'), wasmBinaryPath },
        {
          canvas,
          baseOptions: { modelAssetBuffer: new Uint8Array(net), delegate },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        },
      );
      URL.revokeObjectURL(wasmUrl);
      const pose = new Pose(engine, delegate, model);
      // A phone can take the graphics away, after a while in the background for one.
      canvas.addEventListener('webglcontextlost', () => pose.drop());
      return pose;
    } catch (e) { error = e; }
  }
  throw error;
}

async function download(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const chunks = [];
  let n = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(n += value.length);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  return all;
}

const lost = (cause) => Object.assign(new Error('The body tracking stopped', { cause }), { name: 'CoachLostError' });

class Pose {
  constructor(engine, delegate, model) {
    this.engine = engine;
    this.delegate = delegate;
    this.model = model;
    this.clock = 0; // the engine only accepts times that go up
    this.origin = 0;
  }

  /** Marks this one as broken, so that the next loadPose builds a new one. */
  drop() {
    if (this.lost) return;
    this.lost = true;
    loading.delete(this.model);
    setTimeout(() => { try { this.engine.close(); } catch { /* gone already */ } });
  }

  /** Call before a new clip, so the last player's position is forgotten. */
  async restart() {
    await this.engine.setOptions({ runningMode: 'VIDEO' });
    this.origin = this.clock + 1000;
    this.first = undefined;
  }

  /**
   * Body points in one picture. seconds must rise from call to call.
   * Returns { p, w }, both null where no player is found. x is scaled so that
   * one unit is the picture's height both ways, which keeps angles true.
   */
  detect(canvas, seconds) {
    this.first ??= seconds;
    const ms = Math.max(this.clock + 1, Math.round(this.origin + (seconds - this.first) * 1000));
    this.clock = ms;
    if (this.lost) throw lost();
    let result;
    try { result = this.engine.detectForVideo(canvas, ms); } catch (e) { this.drop(); throw lost(e); }
    const lm = result.landmarks?.[0], world = result.worldLandmarks?.[0];
    if (!lm || !world) return { p: null, w: null };
    const aspect = canvas.width / canvas.height;
    const p = new Float32Array(33 * 4), w = new Float32Array(33 * 3);
    for (let k = 0; k < 33; k++) {
      p.set([lm[k].x * aspect, lm[k].y, lm[k].z * aspect, lm[k].visibility ?? 1], k * 4);
      w.set([world[k].x, world[k].y, world[k].z], k * 3);
    }
    return { p, w };
  }
}
