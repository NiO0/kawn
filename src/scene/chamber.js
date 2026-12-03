import * as THREE from 'three';
import { TAU, polar, roundedBox, mesh, arcWall, ringSectorGeometry } from './geo.js';
import { COLORS } from './materials.js';

// DECK 03 — the holo-chamber: a domed round room with a projector at its centre.

export const CHAMBER = { CX: -40.5, R: 9.5, H: 5.4, DOME_H: 4.75 };

export function buildChamber(M) {
  const { CX, R, H, DOME_H } = CHAMBER;
  const g = new THREE.Group();
  g.name = 'chamber';
  g.position.set(CX, 0, 0);

  const eh = Math.asin(2.0 / R); // entrance half-angle (opening faces +X → theta = PI/2)
  const E0 = Math.PI / 2 - eh;
  const E1 = Math.PI / 2 + eh;
  const EH = 3.6;

  // Floor
  g.add(mesh(new THREE.CircleGeometry(R, 160), M.chamberFloor, { rx: -Math.PI / 2 }));

  // Walls + dome
  for (const w of [
    arcWall(R, E1, E0 + TAU, 0, H, M.wall, { panelW: 1.5, panelH: 1.8 }),
    arcWall(R, E0, E1, EH, H, M.wall, { panelW: 1.5, panelH: 1.8 }),
  ]) {
    w.userData.interior = true;
    g.add(w);
  }
  const dome = mesh(new THREE.SphereGeometry(R, 128, 40, 0, TAU, 0, Math.PI / 2), M.dome, { y: H });
  dome.scale.y = DOME_H / R;
  dome.userData.interior = true;
  g.add(dome);

  // Ledge + cove light where the wall meets the dome
  g.add(mesh(ringSectorGeometry(R - 0.42, R + 0.02, 0, TAU, 0.12, 0.02), M.white, { y: H - 0.2 }));
  const cove = new THREE.Mesh(new THREE.TorusGeometry(R - 0.3, 0.045, 8, 220), M.light);
  cove.rotation.x = Math.PI / 2;
  cove.position.y = H - 0.02;
  g.add(cove);
  // floor glow ring
  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(R - 0.18, 0.03, 8, 220), M.lightCool);
  floorRing.rotation.x = Math.PI / 2;
  floorRing.position.y = 0.06;
  g.add(floorRing);

  // Wall ribs + dome ribs (meridians)
  const ribGeo = roundedBox(0.36, H, 0.3, 0.06);
  const ribAngles = [];
  for (let k = 0; k < 16; k++) ribAngles.push(Math.PI / 2 + 0.3 + (k * (TAU - 0.6)) / 15);
  for (const th of ribAngles) {
    const r = mesh(ribGeo, M.white, { ry: th });
    polar(R - 0.14, th, H / 2, r.position);
    g.add(r);
  }
  const pts = [];
  for (let j = 0; j <= 28; j++) {
    const phi = (j / 28) * (Math.PI / 2) * 0.86;
    pts.push(new THREE.Vector3((R - 0.06) * Math.cos(phi), H + (DOME_H - 0.04) * Math.sin(phi), 0));
  }
  const meridian = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.08, 6, false);
  ribAngles.forEach((th, k) => {
    if (k % 2) return;
    const m = new THREE.Mesh(meridian, M.white);
    m.rotation.y = th - Math.PI / 2;
    g.add(m);
  });
  // oculus light
  const rOc = 1.7;
  const yOc = H + DOME_H * Math.sqrt(1 - (rOc / R) ** 2);
  g.add(mesh(new THREE.CircleGeometry(rOc, 64), M.light, { y: yOc - 0.03, rx: Math.PI / 2 }));
  const ocRing = new THREE.Mesh(new THREE.TorusGeometry(rOc + 0.05, 0.1, 12, 120), M.white);
  ocRing.rotation.x = Math.PI / 2;
  ocRing.position.y = yOc - 0.06;
  g.add(ocRing);

  // Dais + projector
  g.add(mesh(new THREE.CylinderGeometry(2.9, 3.0, 0.18, 128), M.white, { y: 0.09 }));
  const daisRing = new THREE.Mesh(new THREE.TorusGeometry(2.96, 0.022, 8, 220), M.holoGlow);
  daisRing.rotation.x = Math.PI / 2;
  daisRing.position.y = 0.17;
  g.add(daisRing);
  g.add(mesh(new THREE.CylinderGeometry(1.05, 1.3, 0.85, 96), M.white, { y: 0.18 + 0.425 }));
  g.add(mesh(new THREE.CylinderGeometry(1.075, 1.11, 0.07, 96), M.navy, { y: 0.78 }));
  g.add(mesh(new THREE.CylinderGeometry(1.0, 1.05, 0.08, 96), M.navy, { y: 1.07 }));
  const emitterMat = new THREE.MeshBasicMaterial({ color: COLORS.holoHi.clone(), toneMapped: false, name: 'emitter' });
  g.add(mesh(new THREE.CircleGeometry(0.8, 96), emitterMat, { y: 1.115, rx: -Math.PI / 2 }));
  for (const [r, t] of [
    [0.88, 0.022],
    [0.55, 0.012],
  ]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 160), M.holoGlow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.12;
    g.add(ring);
  }

  // Perimeter consoles
  [1.25, 2.35, 3.93, 5.03].forEach((d, k) => {
    const th = Math.PI / 2 + d;
    const st = new THREE.Group();
    polar(8.2, th, 0, st.position);
    st.rotation.y = th + Math.PI;
    st.add(mesh(roundedBox(1.9, 0.92, 0.72, 0.08), M.white, { y: 0.46 }));
    st.add(mesh(roundedBox(1.92, 0.04, 0.74, 0.02), M.navy, { y: 0.93 }));
    const sc = new THREE.Group();
    sc.position.set(0, 1.28, -0.12);
    sc.rotation.x = -0.35;
    sc.add(mesh(roundedBox(1.36, 0.74, 0.05, 0.03), M.navy, { z: -0.03 }));
    sc.add(new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.69), M.screens[k % 4]));
    st.add(sc);
    st.add(mesh(new THREE.BoxGeometry(1.4, 0.012, 0.012), M.led, { y: 0.2, z: 0.365 }));
    g.add(st);
  });

  // Lights
  const main = new THREE.PointLight(0xffffff, 40, 26, 1.4);
  main.position.set(0, 7.6, 0);
  g.add(main);
  const holoLight = new THREE.PointLight(0x4d8dff, 0, 9, 1.5);
  holoLight.position.set(0, 2.1, 0);
  g.add(holoLight);

  return { group: g, lights: { main, holoLight }, emitterMat };
}
