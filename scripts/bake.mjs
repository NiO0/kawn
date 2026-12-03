// npm run bake [-- --size 2048 --samples 64 --rooms bridge,corridor,chamber]
// Runs the Blender lightmap bake on bake/in/ship-export.glb, then post-processes into public/assets/bake.
// Blender path: $BLENDER, or the default Windows install location.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const input = path.join(root, 'bake', 'in', 'ship-export.glb');
if (!fs.existsSync(input)) {
  console.error('Missing bake/in/ship-export.glb — run `npm run dev` and open http://localhost:5173/?bake-export first.');
  process.exit(1);
}

const candidates = [
  process.env.BLENDER,
  ...['5.3', '5.2', '5.1', '5.0', '4.5', '4.4', '4.2'].map((v) => `C:\\Program Files\\Blender Foundation\\Blender ${v}\\blender.exe`),
  '/Applications/Blender.app/Contents/MacOS/Blender',
  'blender',
].filter(Boolean);
const blender = candidates.find((p) => p === 'blender' || fs.existsSync(p));

const extra = process.argv.slice(2);
const t0 = Date.now();
const res = spawnSync(
  blender,
  ['-b', '--factory-startup', '-P', path.join(root, 'bake', 'bake.py'), '--', '--in', input, '--out', path.join(root, 'bake', 'out'), ...extra],
  { stdio: 'inherit' },
);
if (res.status !== 0) process.exit(res.status ?? 1);
console.log(`Blender bake finished in ${Math.round((Date.now() - t0) / 1000)} s`);

const post = spawnSync(process.execPath, [path.join(root, 'scripts', 'bake-post.mjs'), '--sigma', '0'], { stdio: 'inherit' });
process.exit(post.status ?? 0);
