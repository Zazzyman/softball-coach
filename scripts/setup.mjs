// Puts the third-party files the app serves itself into vendor/: the pose
// tracking engine, its models and the fonts. Nothing loads from another host
// at run time, so the app works at a field with no signal once it is cached.
// vendor/ is kept in the repository, so this is only needed to renew it.
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'vendor');
const mp = join(root, 'node_modules/@mediapipe/tasks-vision');
const font = (family) => join(root, 'node_modules/@fontsource', family, 'files');

const copies = [
  [join(mp, 'vision_bundle.mjs'), 'mediapipe/vision_bundle.mjs'],
  [join(mp, 'wasm/vision_wasm_internal.js'), 'mediapipe/vision_wasm_internal.js'],
  [join(mp, 'wasm/vision_wasm_internal.wasm'), 'mediapipe/vision_wasm_internal.wasm'],
  [join(font('barlow'), '../LICENSE'), 'fonts/LICENSE'],
  [join(font('barlow'), 'barlow-latin-400-normal.woff2'), 'fonts/barlow-400.woff2'],
  [join(font('barlow'), 'barlow-latin-600-normal.woff2'), 'fonts/barlow-600.woff2'],
  [join(font('barlow-condensed'), 'barlow-condensed-latin-700-normal.woff2'), 'fonts/barlow-condensed-700.woff2'],
];

const models = [
  {
    url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    to: 'mediapipe/pose_landmarker_full.task',
    sha256: '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
  },
  {
    url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    to: 'mediapipe/pose_landmarker_lite.task',
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  },
  {
    url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
    to: 'mediapipe/efficientdet_lite0.tflite',
    sha256: '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb',
  },
];

const exists = (p) => stat(p).then(() => true, () => false);

await mkdir(join(vendor, 'mediapipe'), { recursive: true });
await mkdir(join(vendor, 'fonts'), { recursive: true });
for (const [from, to] of copies) await copyFile(from, join(vendor, to));

for (const { url, to, sha256 } of models) {
  const dest = join(vendor, to);
  const sum = (buf) => createHash('sha256').update(buf).digest('hex');
  if ((await exists(dest)) && (!sha256 || sum(await readFile(dest)) === sha256)) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha256 && sum(buf) !== sha256) throw new Error(`${to}: checksum does not match, not saved`);
  await writeFile(dest, buf);
}
console.log('vendor/ is ready');
