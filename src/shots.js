import * as THREE from 'three';
import { PLANET_COUNT, planetArrive, planetLeave, WHY_ARRIVE, U_TOTAL } from './timeline.js';

// The camera's journey through the ship, as keyframes on the scroll timeline.
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildShots(holo, C) {
  const at = (dx, dy, dz) => C.clone().add(V(dx, dy, dz));

  const keys = [
    // 01 · Bridge — looking out of the panoramic window at the brand's point of light
    { u: 0.0, pos: V(1.0, 1.7, 3.8), look: V(0.6, 1.98, -8), frame: 1, stop: true },
    { u: 0.55, pos: V(0.7, 1.68, 3.15), look: V(-0.6, 1.94, -8), frame: 1 },
    // turn left toward the doorway (ship insignia above it)
    { u: 1.12, pos: V(-1.8, 1.66, 1.6), look: V(-9.5, 2.3, -1.7), frame: 1 },
    { u: 1.4, pos: V(-3.5, 1.65, 0.75), look: V(-8.6, 2.8, 0.15), frame: 0.8 },
    { u: 1.78, pos: V(-5.7, 1.65, 0.25), look: V(-18, 1.85, 0.7), frame: 1 },
    // 02 · Corridor
    { u: 2.2, pos: V(-9.2, 1.65, 0.12), look: V(-26, 1.75, 1.0), frame: 1 },
    { u: 3.05, pos: V(-21.5, 1.65, 0.0), look: V(-40, 1.85, 0.7), frame: 1 },
    { u: 3.6, pos: V(-29.0, 1.66, 0.0), look: at(0, -0.45, 0.2), frame: 0.6 },
    // 03 · Holo chamber — the hologram powers up
    { u: 4.05, pos: V(-32.6, 1.9, 0.6), look: at(0, -0.25, 0), frame: 0.85 },
    { u: 4.65, pos: at(6.7, 3.35, 3.85), look: at(0, -0.2, 0), frame: 1, stop: true },
    { u: 5.35, pos: at(6.4, 3.1, 4.2), look: at(0, -0.2, 0), frame: 1, stop: true },
  ];

  // planet tour (positions follow the planets live)
  for (let i = 0; i < PLANET_COUNT; i++) {
    if (i > 0) {
      keys.push({ u: (planetLeave(i - 1) + planetArrive(i)) / 2, pos: holo.midShotFn(i - 1, i), look: holo.midLookFn(i - 1, i), frame: 1 });
    }
    keys.push({ u: planetArrive(i), pos: holo.shotFn(i, 0), look: holo.posFn(i), frame: 1, stop: true });
    keys.push({ u: planetLeave(i), pos: holo.shotFn(i, 0.08), look: holo.posFn(i), frame: 1, stop: true });
  }

  // 04 · Why Kawn — rise above the whole system: many planets, one gravity
  keys.push({ u: (planetLeave(PLANET_COUNT - 1) + WHY_ARRIVE) / 2, pos: at(-0.6, 2.4, 3.6), look: at(0, 0, 0), frame: 1.05 });
  keys.push({ u: WHY_ARRIVE, pos: at(0.6, 6.3, 5.4), look: at(-0.1, -0.2, 0), frame: 1.32, stop: true });
  keys.push({ u: U_TOTAL, pos: at(0.95, 6.1, 5.55), look: at(-0.1, -0.2, 0), frame: 1.32, stop: true });

  return keys;
}
