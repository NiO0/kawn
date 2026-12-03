import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Geometry helpers. Circular rooms use the CylinderGeometry angle convention:
// theta = 0 points to +Z, theta = PI/2 points to +X, theta = PI to -Z, theta = 3PI/2 to -X.

export const TAU = Math.PI * 2;

export function polar(R, theta, y = 0, out = new THREE.Vector3()) {
  return out.set(R * Math.sin(theta), y, R * Math.cos(theta));
}

export function roundedBox(w, h, d, r = 0.03, seg = 3) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
}

export function mesh(geo, mat, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

/** Map uv → (u * sx + ox, v * sy + oy) */
export function scaleUV(geo, sx, sy, ox = 0, oy = 0) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx + ox, uv.getY(i) * sy + oy);
  uv.needsUpdate = true;
  return geo;
}

/** Curved wall segment seen from inside; UVs in metres / panel size so panels tile seamlessly. */
export function arcWall(R, t0, t1, y0, y1, material, { panelW = 1.4, panelH = 1.47 } = {}) {
  const segs = Math.max(6, Math.ceil(Math.abs(t1 - t0) * R * 2));
  const geo = new THREE.CylinderGeometry(R, R, y1 - y0, segs, 1, true, t0, t1 - t0);
  const uv = geo.attributes.uv;
  const arcLen = R * (t1 - t0);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (t0 * R + uv.getX(i) * arcLen) / panelW, (y0 + uv.getY(i) * (y1 - y0)) / panelH);
  }
  const m = new THREE.Mesh(geo, material);
  m.position.y = (y0 + y1) / 2;
  return m;
}

/** Annulus sector extruded upward (desks, ledges, sills). */
export function ringSectorGeometry(r0, r1, t0, t1, height, bevel = 0.02) {
  const s = new THREE.Shape();
  const seg = Math.max(12, Math.ceil((t1 - t0) * 48));
  // shape coords (X, -Z) so that after rotateX(-PI/2) the point lands on world (X, Z)
  const P = (r, t) => [r * Math.sin(t), -r * Math.cos(t)];
  s.moveTo(...P(r1, t0));
  for (let k = 1; k <= seg; k++) s.lineTo(...P(r1, t0 + ((t1 - t0) * k) / seg));
  for (let k = seg; k >= 0; k--) s.lineTo(...P(r0, t0 + ((t1 - t0) * k) / seg));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: height,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Polygon from [[x,y],...] */
export function polyShape(points) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  return s;
}

export function roundedRectPath(path, x, y, w, h, r) {
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x + w, y + h - r);
  path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  path.lineTo(x + r, y + h);
  path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + r);
  path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}

export function extrude(shape, depth, bevel = 0.02) {
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
}
