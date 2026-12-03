import * as THREE from 'three';

// All surface textures are drawn procedurally on <canvas>, so the ship needs no image downloads.

export function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext('2d') };
}

export function canvasTexture(c, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// deterministic pseudo random so textures are identical on every load
function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function grain(ctx, w, h, amount = 5, seed = 7) {
  const r = rng(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Wall panel: soft vertical gradient, seams, optional inset + rivets. One texture = one panel. */
export function panelTexture({ w = 512, h = 512, inset = true, rivets = true, groove = true, seed = 3 } = {}) {
  const { c, ctx } = makeCanvas(w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f7f8fa');
  g.addColorStop(0.55, '#eef0f4');
  g.addColorStop(1, '#e3e7ed');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // seams
  ctx.fillStyle = '#c4cbd6';
  ctx.fillRect(0, 0, w, 4);
  ctx.fillRect(0, 0, 4, h);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillRect(4, 4, w - 4, 2);
  ctx.fillRect(4, 4, 2, h - 4);
  ctx.fillStyle = 'rgba(160,170,186,0.35)';
  ctx.fillRect(0, h - 3, w, 3);
  ctx.fillRect(w - 3, 0, 3, h);

  if (inset) {
    rrect(ctx, w * 0.14, h * 0.12, w * 0.72, h * 0.76, 22);
    const ig = ctx.createLinearGradient(0, h * 0.12, 0, h * 0.88);
    ig.addColorStop(0, 'rgba(255,255,255,0.55)');
    ig.addColorStop(1, 'rgba(225,230,238,0.4)');
    ctx.fillStyle = ig;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(150,160,178,0.32)';
    ctx.stroke();
  }
  if (groove) {
    ctx.fillStyle = 'rgba(150,160,178,0.25)';
    ctx.fillRect(w * 0.14, h * 0.93, w * 0.72, 3);
  }
  if (rivets) {
    for (const [x, y] of [
      [18, 18],
      [w - 18, 18],
      [18, h - 18],
      [w - 18, h - 18],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#cdd3dc';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 1, y - 1, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }
  grain(ctx, w, h, 4, seed);
  return canvasTexture(c);
}

/** Floor tiles: 2×2 tiles per texture (texture = 2m × 2m). */
export function floorTexture({ size = 1024, seed = 11 } = {}) {
  const { c, ctx } = makeCanvas(size);
  const r = rng(seed);
  const t = size / 2;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const v = 228 + Math.floor(r() * 6);
      ctx.fillStyle = `rgb(${v - 4},${v - 1},${v + 3})`;
      ctx.fillRect(x * t, y * t, t, t);
      // subtle inner bevel
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(x * t + 4, y * t + 4, t - 8, 2);
      ctx.fillStyle = 'rgba(120,130,150,0.12)';
      ctx.fillRect(x * t + 4, y * t + t - 6, t - 8, 2);
    }
  }
  ctx.strokeStyle = '#c3c9d3';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * t, 0);
    ctx.lineTo(i * t, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * t);
    ctx.lineTo(size, i * t);
    ctx.stroke();
  }
  // tiny corner marks
  ctx.fillStyle = 'rgba(13,17,51,0.18)';
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) ctx.fillRect(x * t + t / 2 - 6, y * t + t / 2 - 1, 12, 2);
  grain(ctx, size, size, 5, seed);
  return canvasTexture(c);
}

/** Corridor runner: darker centre band with chevrons pointing forward (toward -X). */
export function runnerTexture({ w = 512, h = 256 } = {}) {
  const { c, ctx } = makeCanvas(w, h);
  ctx.fillStyle = '#d9dee6';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillRect(0, 8, w, 3);
  ctx.fillRect(0, h - 11, w, 3);
  ctx.strokeStyle = 'rgba(13,17,51,0.10)';
  ctx.lineWidth = 10;
  // chevrons: point toward u=0 (left of texture)
  for (let x = 40; x < w; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x + 40, h * 0.3);
    ctx.lineTo(x, h * 0.5);
    ctx.lineTo(x + 40, h * 0.7);
    ctx.stroke();
  }
  grain(ctx, w, h, 4, 5);
  return canvasTexture(c);
}

/** Holo-chamber floor: concentric rings + radial spokes, mapped once over the whole circle. */
export function chamberFloorTexture({ size = 2048, radius = 9.5 } = {}) {
  const { c, ctx } = makeCanvas(size);
  const cx = size / 2;
  const px = size / (radius * 2); // pixels per metre
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0, '#e9edf3');
  g.addColorStop(0.75, '#e4e8ee');
  g.addColorStop(1, '#d9dee6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#c6ccd6';
  for (let r = 3.6; r < radius; r += 1.1) {
    ctx.lineWidth = r > 8.5 ? 6 : 3;
    ctx.beginPath();
    ctx.arc(cx, cx, r * px, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 3.6 * px, cx + Math.sin(a) * 3.6 * px);
    ctx.lineTo(cx + Math.cos(a) * radius * px, cx + Math.sin(a) * radius * px);
    ctx.stroke();
  }
  // holo-blue inlay ring
  ctx.strokeStyle = 'rgba(46,124,246,0.35)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cx, 3.35 * px, 0, Math.PI * 2);
  ctx.stroke();
  grain(ctx, size, size, 4, 21);
  return canvasTexture(c, { repeat: false });
}

/** Console screen UI — navy glass with holo-blue graphics. */
export function screenTexture(variant = 0, { w = 1024, h = 576 } = {}) {
  const { c, ctx } = makeCanvas(w, h);
  const r = rng(100 + variant * 17);
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0d1133');
  bg.addColorStop(1, '#162058');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // grid
  ctx.strokeStyle = 'rgba(120,170,255,0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  const blue = '#6fb4ff';
  const cyan = '#8fe3ff';
  const coral = '#ff6b5e';
  ctx.font = '500 22px "IBM Plex Mono", monospace';
  ctx.fillStyle = 'rgba(143,208,255,0.85)';
  ctx.fillText(['KAWN // NAV-01', 'ORBIT PLAN', 'SIGNAL', 'REACH · 07'][variant % 4], 36, 50);
  ctx.fillStyle = 'rgba(143,208,255,0.45)';
  ctx.fillText(`${(r() * 900 + 100).toFixed(0)}.${(r() * 99).toFixed(0)}`, w - 170, 50);

  if (variant % 3 === 0) {
    // radar rings
    const cx = w * 0.32;
    const cy = h * 0.56;
    ctx.strokeStyle = blue;
    for (let i = 1; i <= 4; i++) {
      ctx.globalAlpha = 0.25 + i * 0.12;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, i * 42, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = coral;
    ctx.beginPath();
    ctx.arc(cx + 70, cy - 40, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cyan;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    // bars
    for (let i = 0; i < 9; i++) {
      const bh = 40 + r() * 150;
      ctx.fillStyle = i === 6 ? coral : 'rgba(111,180,255,0.75)';
      ctx.fillRect(w * 0.6 + i * 34, h * 0.82 - bh, 20, bh);
    }
  } else if (variant % 3 === 1) {
    // line graph
    ctx.strokeStyle = cyan;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= 20; x++) {
      const px = 40 + (x / 20) * (w - 80);
      const py = h * 0.7 - (Math.sin(x * 0.6) * 0.3 + x / 26 + r() * 0.12) * h * 0.4;
      if (x === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,107,94,0.9)';
    ctx.setLineDash([10, 10]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(40, h * 0.42);
    ctx.lineTo(w - 40, h * 0.42);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // orbit diagram
    const cx = w * 0.5;
    const cy = h * 0.56;
    ctx.strokeStyle = 'rgba(111,180,255,0.6)';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 5; i++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, i * 70, i * 26, 0, 0, Math.PI * 2);
      ctx.stroke();
      const a = r() * Math.PI * 2;
      ctx.fillStyle = i === 3 ? coral : cyan;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * i * 70, cy + Math.sin(a) * i * 26, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd38a';
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  // footer ticks
  ctx.fillStyle = 'rgba(143,208,255,0.35)';
  for (let i = 0; i < 40; i++) ctx.fillRect(36 + i * 24, h - 34, 2, i % 5 === 0 ? 16 : 8);
  return canvasTexture(c, { repeat: false });
}

/** Soft radial falloff (white → transparent). Tint with material colour. */
export function radialTexture({ size = 256, stops = [[0, 1], [0.25, 0.55], [1, 0]] } = {}) {
  const { c, ctx } = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, a] of stops) g.addColorStop(o, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(c, { repeat: false, srgb: false });
}

/** Lens-flare style four-point star for the brand "point of light". */
export function flareTexture({ size = 512 } = {}) {
  const { c, ctx } = makeCanvas(size);
  const m = size / 2;
  ctx.globalCompositeOperation = 'lighter';
  for (const [w, len, a] of [
    [3, 1, 0.9],
    [10, 0.7, 0.25],
  ]) {
    for (const vertical of [false, true]) {
      const g = vertical ? ctx.createLinearGradient(m, 0, m, size) : ctx.createLinearGradient(0, m, size, m);
      g.addColorStop(0.5 - len / 2, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(0.5 + len / 2, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      if (vertical) ctx.fillRect(m - w / 2, 0, w, size);
      else ctx.fillRect(0, m - w / 2, size, w);
    }
  }
  return canvasTexture(c, { repeat: false, srgb: false });
}

/** Hologram plate: concentric rings, ticks and arcs drawn in white (tinted by the material). */
export function holoDiscTexture({ size = 1024 } = {}) {
  const { c, ctx } = makeCanvas(size);
  const m = size / 2;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  // outer ring with degree ticks
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(m, m, m * 0.97, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const len = i % 15 === 0 ? 26 : i % 5 === 0 ? 14 : 7;
    ctx.lineWidth = i % 15 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(m + Math.cos(a) * m * 0.97, m + Math.sin(a) * m * 0.97);
    ctx.lineTo(m + Math.cos(a) * (m * 0.97 - len), m + Math.sin(a) * (m * 0.97 - len));
    ctx.stroke();
  }
  // inner faint rings
  for (const [rr, a, dash] of [
    [0.88, 0.35, [18, 12]],
    [0.62, 0.22, []],
    [0.4, 0.22, [6, 10]],
    [0.18, 0.4, []],
  ]) {
    ctx.globalAlpha = a;
    ctx.setLineDash(dash);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(m, m, m * rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // arcs segments
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 8;
  for (const [s, e] of [
    [0.1, 0.55],
    [1.7, 2.3],
    [3.4, 4.6],
    [5.2, 5.6],
  ]) {
    ctx.beginPath();
    ctx.arc(m, m, m * 0.92, s, e);
    ctx.stroke();
  }
  // cross hairs
  ctx.globalAlpha = 0.15;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(m, m * 0.05);
  ctx.lineTo(m, size - m * 0.05);
  ctx.moveTo(m * 0.05, m);
  ctx.lineTo(size - m * 0.05, m);
  ctx.stroke();
  ctx.globalAlpha = 1;
  return canvasTexture(c, { repeat: false, srgb: false });
}

/** Deep-space nebula (drawn on black — use with additive blending). */
export function nebulaTexture({ size = 1024, seed = 4, palette = ['#1c2a7a', '#3a1f6b', '#df4c4b', '#2e7cf6'] } = {}) {
  const { c, ctx } = makeCanvas(size);
  const r = rng(seed);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const x = size * (0.2 + r() * 0.6);
    const y = size * (0.3 + r() * 0.4);
    const rad = size * (0.08 + r() * 0.28);
    const col = palette[Math.floor(r() * palette.length)];
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, col + '30');
    g.addColorStop(1, col + '00');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  // fade edges to black so the quad never shows
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(size / 2, size / 2, size * 0.15, size / 2, size / 2, size * 0.5);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(c, { repeat: false });
}

/** Door sign above the holo-chamber entrance. */
export function signTexture(title, sub, { w = 1024, h = 246 } = {}) {
  const { c, ctx } = makeCanvas(w, h);
  ctx.fillStyle = '#f9fafc';
  rrect(ctx, 0, 0, w, h, 28);
  ctx.fill();
  ctx.fillStyle = '#df4c4b';
  ctx.fillRect(w - 26, 34, 8, h - 68);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0d1133';
  ctx.font = '700 92px Alexandria, "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(title, w - 60, 132);
  ctx.direction = 'ltr';
  ctx.textAlign = 'right';
  ctx.font = '500 30px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#2e7cf6';
  ctx.fillText(sub, w - 60, 196);
  return canvasTexture(c, { repeat: false });
}

/** Vertical gradient used for light halos on walls/ceilings. */
export function stripGlowTexture({ w = 16, h = 256 } = {}) {
  const { c, ctx } = makeCanvas(w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  return canvasTexture(c, { repeat: false, srgb: false });
}
