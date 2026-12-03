import * as THREE from 'three';
import { mesh, roundedBox, polyShape, roundedRectPath, extrude, scaleUV } from './geo.js';
import { signTexture } from './textures.js';

// DECK 02 — the corridor between the bridge and the holo-chamber, running along -X.
// Ribbed arches, a window band on the left (+Z) and sliding doors at the far end.

export const CORRIDOR = { X0: -6.85, X1: -31.0, HW: 1.5, WALL_H: 2.15, CEIL: 3.0, CH: 0.85 };

function archShape(hwIn, hIn, wallIn, chIn, hwOut, hOut, wallOut, chOut) {
  // a single "∩" polygon: outer edge up and over, inner edge back down
  return polyShape([
    [-hwOut, 0],
    [-hwOut, wallOut],
    [-chOut, hOut],
    [chOut, hOut],
    [hwOut, wallOut],
    [hwOut, 0],
    [hwIn, 0],
    [hwIn, wallIn],
    [chIn, hIn],
    [-chIn, hIn],
    [-hwIn, wallIn],
    [-hwIn, 0],
  ]);
}

export function buildCorridor(M) {
  const g = new THREE.Group();
  g.name = 'corridor';
  const { X0, X1, HW, WALL_H, CEIL, CH } = CORRIDOR;
  const L = X0 - X1;
  const XC = (X0 + X1) / 2;

  // Floor, runner, ceiling, chamfers
  g.add(mesh(scaleUV(new THREE.PlaneGeometry(L, HW * 2), L / 2, (HW * 2) / 2), M.floor, { x: XC, rx: -Math.PI / 2 }));
  g.add(mesh(scaleUV(new THREE.PlaneGeometry(L, 1.3), L / 1.6, 1), M.runner, { x: XC, y: 0.002, rx: -Math.PI / 2 }));
  g.add(mesh(new THREE.PlaneGeometry(L, CH * 2), M.ceiling, { x: XC, y: CEIL, rx: Math.PI / 2 }));
  const chL = Math.hypot(HW - CH, CEIL - WALL_H);
  const chA = Math.atan2(HW - CH, CEIL - WALL_H);
  for (const s of [1, -1]) {
    const ch = mesh(new THREE.PlaneGeometry(L, chL), M.wallPlain, { x: XC, y: (WALL_H + CEIL) / 2, z: (s * (HW + CH)) / 2, rx: -s * chA });
    ch.userData.interior = s === 1; // left chamfer's plane normal points outward
    g.add(ch);
  }

  // Rib positions and bays
  const ribXs = [];
  for (let x = X0 - 1.15; x > X1 + 0.5; x -= 2.0) ribXs.push(x);
  const winXs = [];
  for (let i = 0; i < ribXs.length - 1; i++) winXs.push((ribXs[i] + ribXs[i + 1]) / 2);

  // Side walls (left wall has window openings)
  const wallUV = (geo) => {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - ribXs[0]) / 2.0, uv.getY(i) / WALL_H);
    return geo;
  };
  const leftShape = polyShape([
    [X1, 0],
    [X0, 0],
    [X0, WALL_H],
    [X1, WALL_H],
  ]);
  const winW = 1.2;
  const winY = 0.95;
  const winH = 1.0;
  for (const cx of winXs) leftShape.holes.push(roundedRectPath(new THREE.Path(), cx - winW / 2, winY, winW, winH, 0.16));
  const leftWall = mesh(wallUV(new THREE.ShapeGeometry(leftShape, 8)), M.wallC, { z: HW });
  leftWall.userData.interior = true;
  g.add(leftWall);
  const rightShape = polyShape([
    [X1, 0],
    [X0, 0],
    [X0, WALL_H],
    [X1, WALL_H],
  ]);
  g.add(mesh(wallUV(new THREE.ShapeGeometry(rightShape)), M.wallC, { z: -HW }));

  // Window frames + glass
  const frameShape = new THREE.Shape();
  roundedRectPath(frameShape, -winW / 2 - 0.09, -winH / 2 - 0.09, winW + 0.18, winH + 0.18, 0.24);
  frameShape.holes.push(roundedRectPath(new THREE.Path(), -winW / 2, -winH / 2, winW, winH, 0.16));
  const frames = new THREE.InstancedMesh(extrude(frameShape, 0.08, 0.015), M.white, winXs.length);
  const dummy = new THREE.Object3D();
  winXs.forEach((cx, i) => {
    dummy.position.set(cx, winY + winH / 2, HW - 0.07);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    frames.setMatrixAt(i, dummy.matrix);
  });
  g.add(frames);
  g.add(mesh(new THREE.PlaneGeometry(L, winH + 0.1), M.glass, { x: XC, y: winY + winH / 2, z: HW + 0.03 }));

  // Ribs
  const rib = archShape(1.36, 2.86, 2.1, 0.78, 1.53, 3.03, 2.16, 0.865);
  const ribs = new THREE.InstancedMesh(extrude(rib, 0.22, 0.025), M.white, ribXs.length);
  ribXs.forEach((x, i) => {
    dummy.position.set(x - 0.11, 0, 0);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    ribs.setMatrixAt(i, dummy.matrix);
  });
  g.add(ribs);
  // rib foot lights
  const foot = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.012, 0.05), M.led, ribXs.length * 2);
  ribXs.forEach((x, i) => {
    for (const [k, s] of [
      [0, 1],
      [1, -1],
    ]) {
      dummy.position.set(x, 0.32, s * 1.355);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      foot.setMatrixAt(i * 2 + k, dummy.matrix);
    }
  });
  g.add(foot);

  // Ceiling light strip + halo
  g.add(mesh(new THREE.BoxGeometry(L, 0.02, 0.34), M.light, { x: XC, y: CEIL - 0.01 }));
  g.add(mesh(new THREE.PlaneGeometry(L, 1.5), M.halo, { x: XC, y: CEIL - 0.025, rx: Math.PI / 2 }));

  // Floor guide lights
  for (const z of [-1.15, 1.15]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.05), M.pulse);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(XC, 0.004, z);
    g.add(strip);
  }

  // Right-wall details: wayfinding stripe, inset panels, screens, LEDs
  g.add(mesh(new THREE.BoxGeometry(L, 0.035, 0.012), M.coral, { x: XC, y: 0.98, z: -HW + 0.006 }));
  const inset = roundedBox(1.36, 0.82, 0.05, 0.04);
  winXs.forEach((cx, i) => {
    if (i === 2 || i === 6) {
      const holder = new THREE.Group();
      holder.position.set(cx, 1.55, -HW + 0.04);
      holder.add(mesh(roundedBox(1.12, 0.66, 0.05, 0.03), M.navy, { z: -0.01 }));
      holder.add(new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.585), M.screens[(i / 2) % 4 | 0]));
      g.add(holder);
    } else {
      g.add(mesh(inset, M.trim, { x: cx, y: 1.55, z: -HW + 0.02 }));
    }
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.01), i % 3 === 0 ? M.ledCoral : M.led, { x: cx + 0.58, y: 0.55, z: -HW + 0.01 }));
  });

  // Portal frame where the corridor meets the bridge
  const portal = polyShape([
    [-2.2, 0],
    [-1.45, 0],
    [-1.45, 2.13],
    [-0.83, 2.95],
    [0.83, 2.95],
    [1.45, 2.13],
    [1.45, 0],
    [2.2, 0],
    [2.2, 3.35],
    [-2.2, 3.35],
  ]);
  g.add(mesh(extrude(portal, 0.34, 0.03), M.white, { x: X0 - 0.2, ry: Math.PI / 2 }));

  // Bulkhead + sliding doors into the holo-chamber
  const dW = 1.15;
  const dH = 2.45;
  const bulk = new THREE.Shape();
  bulk.moveTo(-2.0, 0);
  bulk.lineTo(-dW, 0);
  bulk.lineTo(-dW, dH - 0.3);
  bulk.absarc(-dW + 0.3, dH - 0.3, 0.3, Math.PI, Math.PI / 2, true);
  bulk.lineTo(dW - 0.3, dH);
  bulk.absarc(dW - 0.3, dH - 0.3, 0.3, Math.PI / 2, 0, true);
  bulk.lineTo(dW, 0);
  bulk.lineTo(2.0, 0);
  bulk.lineTo(2.0, 3.6);
  bulk.lineTo(-2.0, 3.6);
  bulk.closePath();
  g.add(mesh(extrude(bulk, 0.4, 0.03), M.white, { x: X1 - 0.4, ry: Math.PI / 2 }));

  const doors = [];
  for (const s of [1, -1]) {
    const d = new THREE.Group();
    d.add(mesh(roundedBox(0.1, dH, 1.2, 0.03), M.white));
    d.add(mesh(new THREE.BoxGeometry(0.11, dH - 0.3, 0.035), M.coral, { z: -s * 0.56 }));
    d.add(mesh(roundedBox(0.112, 0.07, 0.8, 0.02), M.navy, { y: 0.35, z: s * 0.05 }));
    d.position.set(X1 - 0.2, dH / 2, s * 0.6);
    d.userData.side = s;
    d.traverse((o) => {
      if (o.isMesh) o.userData.door = s;
    });
    g.add(d);
    doors.push(d);
  }

  // Door sign
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 0.42),
    new THREE.MeshBasicMaterial({ map: signTexture('الكواكب الثمانية', 'DECK 03 — HOLO CHAMBER'), toneMapped: false, name: 'sign' }),
  );
  sign.position.set(X1 + 0.01, 2.72, 0);
  sign.rotation.y = Math.PI / 2;
  g.add(sign);

  // Lights
  const lights = [];
  for (const x of [-12, -23.5]) {
    const l = new THREE.PointLight(0xffffff, 12, 13, 1.6);
    l.position.set(x, 2.6, 0);
    g.add(l);
    lights.push(l);
  }

  return {
    group: g,
    lights,
    setDoors(open) {
      for (const d of doors) d.position.z = d.userData.side * (0.6 + open * 1.25);
    },
  };
}
