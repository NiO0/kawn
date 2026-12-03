// Converts the source images exported from the Figma "Backup Draft" page
// into web-ready files under public/assets, and records each planet's
// visible (non-transparent) bounds so the 3D scene can size them exactly.
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(root, 'design-source', 'figma-backup-draft');
const out = path.join(root, 'public', 'assets');

const planets = [
  '01-neptune', '02-uranus', '03-saturn', '04-jupiter',
  '05-mars', '06-earth', '07-venus', '08-mercury',
];

async function alphaBounds(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * channels + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return {
    width, height,
    // fractions of the full image
    x: minX / width, y: minY / height,
    w: (maxX - minX + 1) / width, h: (maxY - minY + 1) / height,
  };
}

await mkdir(path.join(out, 'planets'), { recursive: true });
const meta = {};
for (const name of planets) {
  const file = path.join(src, `${name}.png`);
  meta[name] = await alphaBounds(file);
  await sharp(file).webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(path.join(out, 'planets', `${name}.webp`));
  await sharp(file).resize(512).webp({ quality: 85, alphaQuality: 90, effort: 6 }).toFile(path.join(out, 'planets', `${name}-512.webp`));
  console.log('planet', name, meta[name]);
}
await writeFile(path.join(out, 'planets', 'bounds.json'), JSON.stringify(meta, null, 2));

for (const name of ['logo-navy', 'logo-coral']) {
  const file = path.join(src, `${name}.png`);
  const trimmed = await sharp(file).trim().toBuffer();
  await sharp(trimmed).resize({ width: 720 }).png({ compressionLevel: 9 }).toFile(path.join(out, `${name}.png`));
  await sharp(trimmed).resize({ width: 1400 }).png({ compressionLevel: 9 }).toFile(path.join(out, `${name}@2x.png`));
  console.log('logo', name);
}
