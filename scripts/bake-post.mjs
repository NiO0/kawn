// Step 3 of the bake: turn Blender's raw float lightmaps into web-ready textures.
//  - mask-aware gaussian denoise (Cycles bakes have no built-in denoiser)
//  - exposure normalisation per room (stored in the manifest so the runtime can undo it)
//  - sRGB encoding for 8-bit precision, then WebP
// Usage: node scripts/bake-post.mjs [--sigma 1.3]
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const IN = path.join(root, 'bake', 'out');
const OUT = path.join(root, 'public', 'assets', 'bake');
const argv = process.argv.slice(2);
const arg = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const SIGMA = Number(arg('--sigma', '1.3'));
const PERCENTILE = Number(arg('--percentile', '0.995'));

fs.mkdirSync(OUT, { recursive: true });

function kernel(sigma) {
  const r = Math.max(1, Math.ceil(sigma * 2.5));
  const k = new Float32Array(r * 2 + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) s += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return { k, r };
}

/** normalised convolution: blur rgb*mask and mask, divide — no bleeding from empty atlas space */
function maskedBlur(rgb, mask, w, h, sigma) {
  const { k, r } = kernel(sigma);
  const n = w * h;
  const tmp = new Float32Array(n * 4);
  const out = new Float32Array(n * 4);
  // horizontal
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let R = 0, G = 0, B = 0, W = 0;
      for (let i = -r; i <= r; i++) {
        const xx = Math.min(w - 1, Math.max(0, x + i));
        const p = y * w + xx;
        const m = mask[p] * k[i + r];
        R += rgb[p * 3] * m;
        G += rgb[p * 3 + 1] * m;
        B += rgb[p * 3 + 2] * m;
        W += m;
      }
      const q = (y * w + x) * 4;
      tmp[q] = R;
      tmp[q + 1] = G;
      tmp[q + 2] = B;
      tmp[q + 3] = W;
    }
  }
  // vertical
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let R = 0, G = 0, B = 0, W = 0;
      for (let i = -r; i <= r; i++) {
        const yy = Math.min(h - 1, Math.max(0, y + i));
        const q = (yy * w + x) * 4;
        const kk = k[i + r];
        R += tmp[q] * kk;
        G += tmp[q + 1] * kk;
        B += tmp[q + 2] * kk;
        W += tmp[q + 3] * kk;
      }
      const o = (y * w + x) * 4;
      out[o] = R;
      out[o + 1] = G;
      out[o + 2] = B;
      out[o + 3] = W;
    }
  }
  const res = new Float32Array(n * 3);
  for (let p = 0; p < n; p++) {
    const W = out[p * 4 + 3];
    if (mask[p] > 0 && W > 1e-6) {
      res[p * 3] = out[p * 4] / W;
      res[p * 3 + 1] = out[p * 4 + 1] / W;
      res[p * 3 + 2] = out[p * 4 + 2] / W;
    } else {
      res[p * 3] = rgb[p * 3];
      res[p * 3 + 1] = rgb[p * 3 + 1];
      res[p * 3 + 2] = rgb[p * 3 + 2];
    }
  }
  return res;
}

const oetf = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

const rooms = {};
for (const room of ['bridge', 'corridor', 'chamber']) {
  const raw = path.join(IN, `${room}.f32`);
  if (!fs.existsSync(raw)) continue;
  const { width: w, height: h } = JSON.parse(fs.readFileSync(path.join(IN, `${room}.json`), 'utf8'));
  const buf = fs.readFileSync(raw);
  const px = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const n = w * h;
  const rgb = new Float32Array(n * 3);
  const mask = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    rgb[p * 3] = px[p * 4];
    rgb[p * 3 + 1] = px[p * 4 + 1];
    rgb[p * 3 + 2] = px[p * 4 + 2];
    mask[p] = px[p * 4 + 3] > 0.5 ? 1 : 0;
  }
  const den = SIGMA > 0 ? maskedBlur(rgb, mask, w, h, SIGMA * (w / 2048)) : rgb;

  // exposure: map the brightest 0.5% (light pools right under fixtures) to white
  const lum = [];
  for (let p = 0; p < n; p += 3) if (mask[p]) lum.push(0.2126 * den[p * 3] + 0.7152 * den[p * 3 + 1] + 0.0722 * den[p * 3 + 2]);
  lum.sort((a, b) => a - b);
  const scale = Math.max(1e-4, lum[Math.floor(lum.length * PERCENTILE)] || 1);
  const median = lum[Math.floor(lum.length * 0.5)] || 0;

  const out8 = Buffer.alloc(n * 3);
  for (let i = 0; i < n * 3; i++) out8[i] = Math.round(oetf(Math.min(1, Math.max(0, den[i] / scale))) * 255);
  const file = `${room}.webp`;
  await sharp(out8, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 92, smartSubsample: true, effort: 5 }).toFile(path.join(OUT, file));
  await sharp(out8, { raw: { width: w, height: h, channels: 3 } }).resize(1024).png().toFile(path.join(IN, `${room}-preview.png`));
  // median = typical light level on this room's surfaces (in encoded units) — the runtime uses it as auto-exposure
  rooms[room] = { file, scale, median: median / scale, width: w, height: h };
  console.log(`${room}: ${w}×${h}, scale ${scale.toFixed(4)}, median/scale ${(median / scale).toFixed(3)}, coverage ${(mask.reduce((a, b) => a + b, 0) / n * 100).toFixed(1)}%`);
}

fs.copyFileSync(path.join(IN, 'ship.glb'), path.join(OUT, 'ship.glb'));
const manifest = { version: Date.now(), glb: 'ship.glb', rooms };
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('wrote', path.relative(root, path.join(OUT, 'manifest.json')));
