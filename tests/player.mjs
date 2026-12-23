// The simulated player used by the tests, see src/analysis/model.js.
import { CAMERA, add, clip, ease, frame, mix } from '../src/analysis/model.js';
export { batter, pitcher } from '../src/analysis/model.js';

/** Bunt: squares around at 1.2 s and holds the bat out until 2.6 s. */
export function bunter({ side = 'R', fps = 30, camera, low = 0, close = 0, stiff = 0, closed = 0, stab = 0 } = {}) {
  const cam = { ...CAMERA, ...camera };
  if (side === 'L') cam.mirror = !cam.mirror;
  return clip(3.2, fps, (t) => {
    const u = ease((t - 0.9) / 0.3) - ease((t - 2.6) / 0.3), poke = stab * Math.max(0, Math.sin((t - 1.9) * 9)) * (t > 1.9 && t < 2.25 ? 1 : 0);
    const hipY = mix(0.84, 0.74 + stiff, u), c = [0.05 + 0.03 * u, hipY + 0.49, 0];
    const from = [-0.27, 0.02, -0.12], to = [0.42 - close, -0.06 - low, -0.08];
    return frame(t, {
      hips: { at: [0.03, hipY, 0], yaw: mix(0, 60, u) },
      shoulders: { at: c, yaw: mix(-10, 72 - closed, u), tilt: 0 },
      hands: add(add(c, from.map((v, i) => mix(v, to[i], u))), [poke, 0, 0]),
      feet: { lead: [0.32, 0.08, 0], rear: [-0.28, 0.08, 0] },
      head: add(c, [0, 0.25, 0]),
    }, { side, camera: cam });
  });
}
