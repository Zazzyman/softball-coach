// Copies what the app needs into dist/, ready for any static https host.
//   node scripts/build.mjs            a normal website
//   node scripts/build.mjs --hosted   for hosts that set their own security policy
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const hosted = process.argv.includes('--hosted');

await stat(join(root, 'vendor/mediapipe/pose_landmarker_full.task')).catch(() => {
  throw new Error('vendor/ is missing. Run "npm run setup" first.');
});
await rm(dist, { recursive: true, force: true });
await mkdir(dist);
for (const name of ['src', 'vendor', 'art', 'icons', ...(hosted ? [] : ['manifest.webmanifest', 'sw.js'])]) {
  await cp(join(root, name), join(dist, name), { recursive: true });
}
let html = await readFile(join(root, 'index.html'), 'utf8');
if (hosted) html = html.replace(/<!--csp-->[\s\S]*?<!--\/csp-->\n/, '').replace(/<link rel="manifest".*\n/, '');
await writeFile(join(dist, 'index.html'), html);
console.log(`dist/ is ready${hosted ? ' (hosted)' : ''}`);
