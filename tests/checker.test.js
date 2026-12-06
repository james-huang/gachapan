import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const checker = fileURLToPath(new URL('../scripts/check.mjs', import.meta.url));

async function write(root, relativePath, contents = '') {
  const filename = path.join(root, relativePath);
  await mkdir(path.dirname(filename), { recursive: true });
  await writeFile(filename, contents);
}

test('checks nested module and stylesheet dependencies before a browser loads the site', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gachapan-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const files = {
    'package.json': '{"type":"module"}',
    'index.html': `<!doctype html>
      <link rel="stylesheet" href="./styles/main.css">
      <script type="module" src="./js/app.js"></script>
      <picture><source srcset="./media/hero.webp 1x, ./media/hero-2x.webp 2x">
      <img src="https://example.invalid/fallback.webp"></picture>`,
    'js/app.js': `import {coverArt} from '../ui/components.mjs';
      document.body.innerHTML = coverArt('study');`,
    'ui/components.mjs': `export {coverArt} from './covers.mjs';`,
    'styles/main.css': '@import "./parts/panel.css?v=1";',
    'styles/parts/panel.css': '.panel { background: url("../../media/panel.svg#art"); }',
    'js/network.js': 'export class NetworkRoom {}',
    'games/sample.js': `export default {
      id: 'sample', title: 'Sample', players: [2, 4],
      setup() {}, actions() {}, reduce() {}, view() {}, status() {}, describe() {}, table() {}
    };`,
    'vendor/peerjs.min.js': '',
    'vendor/peerjs.LICENSE': '',
  };
  await Promise.all(Object.entries(files).map(([name, contents]) => write(root, name, contents)));

  const run = () => spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
  const broken = run();
  assert.equal(broken.status, 1, broken.stderr);
  assert.match(broken.stderr, /ui\/covers\.mjs \(referenced by ui\/components\.mjs\)/);
  assert.match(broken.stderr, /media\/panel\.svg \(referenced by styles\/parts\/panel\.css\)/);
  assert.match(broken.stderr, /media\/hero-2x\.webp \(referenced by index\.html\)/);

  await Promise.all([
    write(root, 'ui/covers.mjs', 'export const coverArt = id => `<img src="./assets/covers/${id}.webp">`;'),
    write(root, 'media/panel.svg'),
    write(root, 'media/hero.webp'),
    write(root, 'media/hero-2x.webp'),
    write(root, 'assets/covers/sample.webp'),
  ]);
  const missingCover = run();
  assert.equal(missingCover.status, 1, missingCover.stderr);
  assert.match(missingCover.stderr, /assets\/covers\/study\.webp/);

  await write(root, 'assets/covers/study.webp');
  const healthy = run();
  assert.equal(healthy.status, 0, healthy.stderr);
  assert.match(healthy.stdout, /Checked the site dependency graph/);
});
