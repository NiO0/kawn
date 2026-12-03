import * as THREE from 'three';
import { TAU, polar, roundedBox, mesh, arcWall, ringSectorGeometry, scaleUV } from './geo.js';

// DECK 01 — the bridge. A round, bright command room with a panoramic window facing -Z
// and a doorway on the -X side that leads into the corridor.

export const BRIDGE = { R: 7, H: 4.4 };

function chair(M) {
  const c = new THREE.Group();
  c.add(mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.06, 40), M.trim, { y: 0.03 }));
  c.add(mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.44, 20), M.trim, { y: 0.28 }));
  c.add(mesh(roundedBox(0.68, 0.14, 0.64, 0.06), M.white, { y: 0.54 }));
  c.add(mesh(roundedBox(0.56, 0.06, 0.52, 0.03), M.navySoft, { y: 0.63 }));
  c.add(mesh(roundedBox(0.64, 0.9, 0.13, 0.06), M.white, { y: 1.05, z: 0.31, rx: 0.12 }));
  c.add(mesh(roundedBox(0.5, 0.72, 0.04, 0.02), M.navySoft, { y: 1.03, z: 0.235, rx: 0.12 }));
  c.add(mesh(roundedBox(0.44, 0.16, 0.1, 0.05), M.white, { y: 1.62, z: 0.38, rx: 0.12 }));
  for (const s of [-1, 1]) {
    c.add(mesh(roundedBox(0.08, 0.07, 0.5, 0.03), M.white, { x: s * 0.37, y: 0.77, z: 0.02 }));
    c.add(mesh(roundedBox(0.06, 0.2, 0.06, 0.02), M.trim, { x: s * 0.37, y: 0.66, z: 0.16 }));
  }
  return c;
}

export function buildBridge(M, { logoTexture }) {
  const g = new THREE.Group();
  g.name = 'bridge';
  const { R, H } = BRIDGE;
  const Wh = 0.62; // window half-angle
  const W0 = Math.PI - Wh;
  const W1 = Math.PI + Wh;
  const Dh = 0.2306; // door half-angle (≈1.6 m half-width)
  const D0 = 1.5 * Math.PI - Dh;
  const D1 = 1.5 * Math.PI + Dh;
  const winY0 = 0.95;
  const winY1 = 3.5;
  const doorH = 3.2;

  // Floor & ceiling
  const floorGeo = scaleUV(new THREE.CircleGeometry(R, 128), R, R);
  g.add(mesh(floorGeo, M.floor, { rx: -Math.PI / 2 }));
  g.add(mesh(new THREE.CircleGeometry(R, 128), M.ceiling, { y: H, rx: Math.PI / 2 }));

  // Walls (leaving openings for window and door). `interior` = faces must point into the room for baking.
  const wall = (...a) => {
    const m = arcWall(...a);
    m.userData.interior = true;
    g.add(m);
  };
  wall(R, W1, D0, 0, H, M.wall);
  wall(R, D1, W0 + TAU, 0, H, M.wall);
  wall(R, D0, D1, doorH, H, M.wall);
  wall(R, W0, W1, 0, winY0, M.wall);
  wall(R, W0, W1, winY1, H, M.wall);

  // Pilasters on solid walls
  const pil = roundedBox(0.26, H, 0.2, 0.05);
  const addPilasters = (a, b, step) => {
    for (let t = a; t <= b + 1e-3; t += step) {
      const p = mesh(pil, M.white, { y: H / 2, ry: t });
      polar(R - 0.08, t, H / 2, p.position);
      g.add(p);
    }
  };
  addPilasters(W1 + 0.06, D0 - 0.06, (D0 - W1 - 0.12) / 2);
  addPilasters(D1 + 0.06, W0 + TAU - 0.06, (W0 + TAU - D1 - 0.12) / 8);

  // Panoramic window: mullions, glass, sill and header
  const nM = 7;
  const mull = roundedBox(0.16, winY1 - winY0 + 0.1, 0.28, 0.06);
  for (let k = 0; k < nM; k++) {
    const th = W0 + ((W1 - W0) * k) / (nM - 1);
    const m = mesh(mull, M.white, { ry: th });
    polar(R - 0.06, th, (winY0 + winY1) / 2, m.position);
    g.add(m);
  }
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.04, R + 0.04, winY1 - winY0, 64, 1, true, W0, W1 - W0), M.glass);
  glass.position.y = (winY0 + winY1) / 2;
  g.add(glass);
  g.add(mesh(ringSectorGeometry(R - 0.5, R + 0.02, W0 - 0.03, W1 + 0.03, 0.08, 0.025), M.white, { y: winY0 - 0.1 }));
  g.add(mesh(ringSectorGeometry(R - 0.32, R + 0.02, W0 - 0.03, W1 + 0.03, 0.12, 0.025), M.white, { y: winY1 }));
  // light strip under the header, washing the window frame
  g.add(mesh(ringSectorGeometry(R - 0.3, R - 0.24, W0, W1, 0.02, 0), M.lightCool, { y: winY1 - 0.03 }));

  // Command console in front of the window
  const cT0 = Math.PI - 0.52;
  const cT1 = Math.PI + 0.52;
  g.add(mesh(ringSectorGeometry(4.75, 5.45, cT0, cT1, 0.78, 0.04), M.white));
  g.add(mesh(ringSectorGeometry(4.84, 5.36, cT0 + 0.02, cT1 - 0.02, 0.025, 0), M.navy, { y: 0.835 }));
  g.add(mesh(ringSectorGeometry(4.86, 5.3, cT0 + 0.02, cT1 - 0.02, 0.1, 0), M.navySoft, { y: 0.0 }));
  g.add(mesh(ringSectorGeometry(4.72, 4.75, cT0 + 0.03, cT1 - 0.03, 0.012, 0), M.ledCoral, { y: 0.62 }));
  [-0.32, 0, 0.32].forEach((d, k) => {
    const th = Math.PI + d;
    const holder = new THREE.Group();
    polar(5.08, th, 1.13, holder.position);
    holder.rotation.order = 'YXZ';
    holder.rotation.y = th + Math.PI;
    holder.rotation.x = -0.5;
    holder.add(mesh(roundedBox(1.04, 0.6, 0.05, 0.02), M.navy, { z: -0.03 }));
    holder.add(new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.53), M.screens[k]));
    g.add(holder);
  });

  // Captain chairs
  for (const d of [-0.25, 0.25]) {
    const th = Math.PI + d;
    const c = chair(M);
    polar(3.75, th, 0, c.position);
    c.rotation.y = th + Math.PI;
    g.add(c);
  }

  // Ceiling details
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.05, 8, 180), M.light);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = H - 0.06;
  g.add(ring);
  const coffer = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.1, 12, 140), M.white);
  coffer.rotation.x = Math.PI / 2;
  coffer.position.y = H - 0.08;
  g.add(coffer);
  g.add(mesh(new THREE.CircleGeometry(1.15, 64), M.light, { y: H - 0.03, rx: Math.PI / 2 }));
  const coffer2 = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.07, 12, 100), M.white);
  coffer2.rotation.x = Math.PI / 2;
  coffer2.position.y = H - 0.06;
  g.add(coffer2);
  const beam = roundedBox(0.16, 0.14, R - 2.55, 0.04);
  for (let k = 0; k < 12; k++) {
    const th = (k / 12) * TAU + 0.13;
    const b = mesh(beam, M.white, { ry: th });
    polar(2.5 + (R - 2.55) / 2, th, H - 0.08, b.position);
    g.add(b);
  }

  // Floor details
  const inlay = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.4, 128), M.trim);
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = 0.003;
  g.add(inlay);
  const arc = new THREE.Mesh(new THREE.RingGeometry(4.42, 4.47, 96, 1, Math.PI / 2 - 0.52, 1.04), M.coral);
  arc.rotation.x = -Math.PI / 2;
  arc.position.y = 0.003;
  g.add(arc);
  // guide lights toward the corridor door (-X)
  for (const z of [-1.15, 1.15]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 0.05), M.pulse);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(-4.75 - 0.05, 0.004, z);
    g.add(strip);
  }

  // Ship insignia above the doorway
  const aspect = logoTexture.image.width / logoTexture.image.height;
  const logo = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78 * aspect, 0.78),
    new THREE.MeshBasicMaterial({ map: logoTexture, transparent: true, toneMapped: false, name: 'logo' }),
  );
  polar(R - 0.05, 1.5 * Math.PI, 3.88, logo.position);
  logo.rotation.y = 1.5 * Math.PI + Math.PI;
  g.add(logo);

  // Lighting
  const lamp = new THREE.PointLight(0xffffff, 26, 18, 1.6);
  lamp.position.set(0, 3.8, 0.4);
  g.add(lamp);

  return { group: g, lights: [lamp] };
}
