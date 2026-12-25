// The app must open and work with no signal, so every file it can ask for has to be fetched beforehand.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const reach = async (file, seen = new Set()) => {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = await readFile(file, 'utf8');
  for (const [, from] of text.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s*'(\.[^']+)'|^import\s*'(\.[^']+)'/gm)) {
    const next = join(dirname(file), from);
    if (next.startsWith(src)) await reach(next, seen);
  }
  return seen;
};

test('files that load later are on the list to fetch ahead', async () => {
  const page = await readFile(join(src, '../index.html'), 'utf8'), first = new Set();
  for (const [, from] of page.matchAll(/<script[^>]* src="src\/([^"]+)"/g)) await reach(join(src, from), first);
  const all = (await readdir(src, { recursive: true })).filter((f) => f.endsWith('.js'));
  const later = all.filter((f) => !first.has(join(src, f))).map((f) => f.replaceAll('\\', '/')).sort();
  const list = [...(await readFile(join(src, 'ui/install.js'), 'utf8')).match(/LATER = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(list, later);
  assert.ok(first.size > 25, `only ${first.size} of the files were followed, such as ${relative(src, [...first].at(-1))}`);
});

test('the page asks for every part of the app at once', async () => {
  const seen = new Set();
  const follow = async (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, a, b] of (await readFile(file, 'utf8')).matchAll(/^\s*(?:import|export)\b[^'"]*?from\s*'(\.[^']+)'|^import\s*'(\.[^']+)'/gm)) await follow(join(dirname(file), a ?? b));
  };
  await follow(join(src, 'app.js'));
  const listed = [...(await readFile(join(root, 'index.html'), 'utf8')).matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...listed].sort(), [...seen].map((f) => relative(root, f).replaceAll('\\', '/')).sort());
});
