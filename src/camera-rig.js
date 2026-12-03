import * as THREE from 'three';

// Keyframed camera path. Each key: { u, pos, look, frame, stop }
//  - pos / look: Vector3, or a function (out) => Vector3 for targets that move (planets)
//  - frame: how much the subject is pushed aside to make room for the text panel (0..1+)
//  - stop: the camera comes to rest on this key (zero velocity) instead of flowing through it
// Positions are interpolated with non-uniform Catmull-Rom (cubic Hermite) so motion is C1-smooth.

const _p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _m1 = new THREE.Vector3();
const _m2 = new THREE.Vector3();

const resolve = (val, out) => (typeof val === 'function' ? val(out) : out.copy(val));

function tangent(out, key, prev, next, uPrev, uNext) {
  if (key.stop || prev === null || next === null) return out.set(0, 0, 0);
  return out.subVectors(next, prev).divideScalar(uNext - uPrev);
}

export class CameraRig {
  constructor(keys) {
    this.keys = [...keys].sort((a, b) => a.u - b.u);
  }

  evaluate(u, out) {
    const k = this.keys;
    const n = k.length;
    u = Math.min(Math.max(u, k[0].u), k[n - 1].u);
    let i = 0;
    while (i < n - 2 && u >= k[i + 1].u) i++;
    const a = k[i];
    const b = k[i + 1];
    const dt = b.u - a.u;
    const t = dt > 1e-6 ? (u - a.u) / dt : 0;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    for (const prop of ['pos', 'look']) {
      const prev = i > 0 ? resolve(k[i - 1][prop], _p[0]) : null;
      const p1 = resolve(a[prop], _p[1]);
      const p2 = resolve(b[prop], _p[2]);
      const next = i + 2 < n ? resolve(k[i + 2][prop], _p[3]) : null;
      tangent(_m1, a, prev, p2, i > 0 ? k[i - 1].u : 0, b.u);
      tangent(_m2, b, p1, next, a.u, i + 2 < n ? k[i + 2].u : 0);
      out[prop]
        .set(0, 0, 0)
        .addScaledVector(p1, h00)
        .addScaledVector(_m1, h10 * dt)
        .addScaledVector(p2, h01)
        .addScaledVector(_m2, h11 * dt);
    }
    const s = t2 * (3 - 2 * t);
    out.frame = (a.frame ?? 1) + ((b.frame ?? 1) - (a.frame ?? 1)) * s;
    return out;
  }
}
