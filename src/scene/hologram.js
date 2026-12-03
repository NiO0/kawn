import * as THREE from 'three';
import { COLORS } from './materials.js';
import {
  smoothstep,
  clamp01,
  window01,
  easeOutBack,
  TOUR_START,
  TOUR_END,
  WHY_ARRIVE,
  U_TOTAL,
  PLANET_COUNT,
  planetArrive,
  planetLeave,
} from '../timeline.js';

// The solar-system hologram. Planets are the renders from the Figma "Backup Draft" page,
// drawn as camera-facing sprites with a hologram shader. When the camera reaches a planet,
// a scan line sweeps up and the hologram "materialises" into the real planet.

// size = diameter of the planet disc (metres); disc = disc width as a fraction of the image;
// bw/bh = visible content box (incl. rings) as a fraction of the image (from bounds.json)
export const PLANETS = [
  { orbit: 3.25, size: 0.31, disc: 0.893, bw: 0.893, bh: 0.893 }, // Neptune
  { orbit: 2.88, size: 0.27, disc: 0.625, bw: 0.625, bh: 0.965 }, // Uranus
  { orbit: 2.48, size: 0.26, disc: 0.4, bw: 0.918, bh: 0.392 }, // Saturn
  { orbit: 2.04, size: 0.44, disc: 0.911, bw: 0.911, bh: 0.924 }, // Jupiter
  { orbit: 1.63, size: 0.2, disc: 0.903, bw: 0.903, bh: 0.913 }, // Mars
  { orbit: 1.34, size: 0.23, disc: 0.925, bw: 0.925, bh: 0.936 }, // Earth
  { orbit: 1.06, size: 0.22, disc: 0.896, bw: 0.896, bh: 0.91 }, // Venus
  { orbit: 0.8, size: 0.15, disc: 0.907, bw: 0.907, bh: 0.907 }, // Mercury
];

// Planet angles during the tour form an inward spiral, so the camera flight
// from one planet to the next always moves forward and inward toward the sun.
const A_TOUR = PLANETS.map((_, i) => 0.9 - i * 0.62);
const W_ORBIT = PLANETS.map((p) => Math.pow(0.8 / p.orbit, 1.5));
const orbitPhase = (u) => 2.6 * smoothstep(3.45, TOUR_START, u) + 3.4 * clamp01((u - TOUR_END) / (U_TOTAL - TOUR_END));

const BILLBOARD_VS = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 sc = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    mv.xy += position.xy * sc;
    gl_Position = projectionMatrix * mv;
  }
`;

function planetMaterial(map, seed) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uMap: { value: map },
      uReveal: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uSeed: { value: seed },
      uHolo: { value: COLORS.holo.clone() },
      uHoloHi: { value: COLORS.holoHi.clone() },
      uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    },
    vertexShader: BILLBOARD_VS,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uReveal; uniform float uTime; uniform float uOpacity; uniform float uSeed;
      uniform vec3 uHolo; uniform vec3 uHoloHi; uniform vec2 uTexel;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float a = tex.a;
        if (a < 0.004) discard;
        float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));

        // rim light from the alpha edge
        vec2 o = uTexel * 7.0;
        float an = texture2D(uMap, vUv + vec2(o.x, 0.0)).a + texture2D(uMap, vUv - vec2(o.x, 0.0)).a
                 + texture2D(uMap, vUv + vec2(0.0, o.y)).a + texture2D(uMap, vUv - vec2(0.0, o.y)).a;
        float rim = clamp((a - an * 0.25) * 3.0, 0.0, 1.0);

        // hologram look
        float scan = 0.8 + 0.2 * sin(vUv.y * 460.0 - uTime * 5.0);
        float band = smoothstep(0.93, 1.0, sin(vUv.y * 5.0 - uTime * 1.4 + uSeed) * 0.5 + 0.5);
        vec3 holo = mix(uHolo * 0.55, uHoloHi, smoothstep(0.04, 0.7, lum));
        holo = holo * scan + uHoloHi * (band * 0.4 + rim * 0.8);
        float flick = 0.92 + 0.08 * sin(uTime * 17.0 + uSeed * 13.0) * sin(uTime * 7.3 + uSeed);
        float holoA = a * (0.55 + 0.35 * lum + rim * 0.4) * flick;

        // reveal: a scan line sweeps bottom → top, leaving the real planet behind it
        float edge = uReveal * 1.24 - 0.12;
        float real = 1.0 - smoothstep(edge - 0.012, edge + 0.012, vUv.y);
        float line = exp(-pow((vUv.y - edge) * 60.0, 2.0)) * step(0.001, uReveal) * step(uReveal, 0.999);

        vec3 col = mix(holo, tex.rgb, real) + uHoloHi * line * 1.3;
        float alpha = mix(holoA, a, real) + line * a * 0.6;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0) * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

function glowMaterial(map, color, opacity, blending = THREE.NormalBlending) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending,
    uniforms: { uMap: { value: map }, uColor: { value: color.clone() }, uOpacity: { value: opacity } },
    vertexShader: BILLBOARD_VS,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
      void main() {
        float a = texture2D(uMap, vUv).a;
        gl_FragColor = vec4(uColor, a * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
`;

export function buildHologram({ planetTextures, T, center }) {
  const root = new THREE.Group();
  root.name = 'hologram';
  root.position.copy(center);
  const sys = new THREE.Group();
  root.add(sys);

  // ---- Sun ----
  const sunMat = new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vObj; varying vec3 vN; varying vec3 vV;
      void main() {
        vObj = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uIntensity;
      varying vec3 vObj; varying vec3 vN; varying vec3 vV;
      ${NOISE}
      void main() {
        vec3 p = normalize(vObj) * 3.2;
        float n = fbm(p + vec3(uTime * 0.12, uTime * 0.05, 0.0));
        float n2 = fbm(p * 2.1 - vec3(0.0, uTime * 0.2, uTime * 0.1));
        float m = n * 0.65 + n2 * 0.35;
        vec3 deep = vec3(0.92, 0.36, 0.08), mid = vec3(1.0, 0.6, 0.16), hot = vec3(1.0, 0.92, 0.62);
        vec3 col = mix(deep, mid, smoothstep(0.32, 0.55, m));
        col = mix(col, hot, smoothstep(0.55, 0.78, m));
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
        col += vec3(1.0, 0.78, 0.42) * fres * 0.8;
        gl_FragColor = vec4(col * uIntensity, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.3, 64, 32), sunMat);
  sys.add(sun);
  const sunHalo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMaterial(T.radialSoft, new THREE.Color('#ffb15c'), 0.75));
  sunHalo.scale.setScalar(2.1);
  sunHalo.renderOrder = 1;
  sys.add(sunHalo);

  // ---- Orbits ----
  const orbitMat = new THREE.MeshBasicMaterial({ color: COLORS.holo, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
  const orbitGlowMat = new THREE.MeshBasicMaterial({
    color: COLORS.holo,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const orbits = PLANETS.map((p) => {
    const o = new THREE.Mesh(new THREE.TorusGeometry(p.orbit, 0.0045, 4, 320), orbitMat);
    o.rotation.x = Math.PI / 2;
    sys.add(o);
    const glow = new THREE.Mesh(new THREE.RingGeometry(p.orbit - 0.02, p.orbit + 0.02, 256), orbitGlowMat);
    glow.rotation.x = -Math.PI / 2;
    sys.add(glow);
    return o;
  });

  // ---- Planets ----
  const planets = PLANETS.map((p, i) => {
    const holder = new THREE.Group();
    const scale = p.size / p.disc;
    const sprite = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), planetMaterial(planetTextures[i], i * 1.37 + 0.5));
    sprite.scale.set(scale, scale, 1);
    sprite.renderOrder = 3;
    holder.add(sprite);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMaterial(T.radialSoft, COLORS.holo, 0.28));
    halo.scale.setScalar(p.size * 2.0);
    halo.renderOrder = 2;
    holder.add(halo);
    sys.add(holder);
    return {
      holder,
      sprite,
      halo,
      boxW: scale * p.bw,
      boxH: scale * p.bh,
      reveal: 0,
    };
  });

  // ---- Holo plate in the system plane ----
  const plateMat = new THREE.MeshBasicMaterial({
    map: T.holoDisc,
    color: COLORS.holo,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), plateMat);
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = -0.02;
  root.add(plate);

  // ---- Projection beam (from emitter up to the system plane) ----
  const beamH = center.y - 1.12;
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uColor: { value: COLORS.holo.clone() } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float fade = pow(1.0 - vUv.y, 1.6);
        float streak = 0.55 + 0.45 * sin(vUv.x * 160.0 + sin(vUv.x * 23.0) * 3.0 + uTime * 0.8);
        float flow = 0.75 + 0.25 * sin(vUv.y * 30.0 - uTime * 3.0);
        gl_FragColor = vec4(mix(uColor, vec3(0.75, 0.9, 1.0), 0.35), fade * streak * flow * 0.2 * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 0.74, beamH, 96, 1, true), beamMat);
  beam.position.y = -beamH / 2;
  root.add(beam);

  // ---- Rising particles ----
  const PN = 420;
  const pp = new Float32Array(PN * 3);
  for (let i = 0; i < PN; i++) {
    pp[i * 3] = Math.random();
    pp[i * 3 + 1] = Math.random() * Math.PI * 2;
    pp[i * 3 + 2] = Math.random();
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const partMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uH: { value: beamH }, uPR: { value: 1 }, uColor: { value: COLORS.holo.clone() } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uH; uniform float uPR; varying float vA;
      void main() {
        float h = fract(position.z + uTime * (0.05 + position.x * 0.06));
        float r = mix(0.6, 3.3, h) * sqrt(position.x);
        float a = position.y + uTime * 0.1;
        vec3 p = vec3(cos(a) * r, -uH + h * (uH + 0.25), sin(a) * r);
        vA = sin(h * 3.14159);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (2.0 + position.x * 3.0) * uPR * (6.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform vec3 uColor; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(uColor, smoothstep(0.5, 0.1, d) * vA * 0.7 * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
  const particles = new THREE.Points(pg, partMat);
  particles.frustumCulled = false;
  root.add(particles);

  // ---- Gravity lines (sun ↔ planets), shown in the "Why Kawn" chapter ----
  const gp = new Float32Array(PLANET_COUNT * 6);
  const gt = new Float32Array(PLANET_COUNT * 2);
  for (let i = 0; i < PLANET_COUNT; i++) gt.set([0, 1], i * 2);
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
  gg.setAttribute('aT', new THREE.BufferAttribute(gt, 1));
  const gravMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uWarm: { value: new THREE.Color('#ff9a3d') }, uCool: { value: COLORS.holo.clone() } },
    vertexShader: /* glsl */ `
      attribute float aT; varying float vT;
      void main() { vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uOpacity; uniform vec3 uWarm; uniform vec3 uCool; varying float vT;
      void main() {
        float p = fract(vT * 3.0 + uTime * 0.7);
        float pulse = smoothstep(0.0, 0.1, p) * (1.0 - smoothstep(0.1, 0.5, p));
        gl_FragColor = vec4(mix(uWarm, uCool, vT), (0.3 + 0.7 * pulse) * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
  const grav = new THREE.LineSegments(gg, gravMat);
  grav.frustumCulled = false;
  sys.add(grav);

  // ---- helpers for the camera rig ----
  const _P = new THREE.Vector3();
  const _C = new THREE.Vector3();
  const _r = new THREE.Vector3();
  const _f = new THREE.Vector3();
  let cam = null;

  const api = {
    root,
    planets,
    attachCamera(camera) {
      cam = camera;
    },
    center(out) {
      return root.getWorldPosition(out);
    },
    planetWorld(i, out) {
      return planets[i].holder.getWorldPosition(out);
    },
    /** camera distance so the planet fills the space beside the text panel */
    shotDistance(i) {
      const p = planets[i];
      const s = root.scale.x;
      const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      const tanH = tanV * cam.aspect;
      const wide = cam.aspect > 1;
      const fillH = wide ? 0.52 : 0.34;
      const fillW = wide ? 0.4 : 0.74;
      return Math.max((p.boxH * s) / (fillH * 2 * tanV), (p.boxW * s) / (fillW * 2 * tanH));
    },
    /** world position the camera should take to look at planet i (push: 0..1 closer) */
    shot(i, push, out) {
      api.planetWorld(i, _P);
      api.center(_C);
      _r.subVectors(_P, _C).setY(0).normalize();
      _f.set(_r.z, 0, -_r.x); // direction of travel along the spiral
      const d = api.shotDistance(i) * (1 - push);
      out.copy(_r).multiplyScalar(0.55).addScaledVector(_f, -0.7);
      out.y += 0.34;
      out.normalize();
      return out.multiplyScalar(d).add(_P);
    },
    shotFn: (i, push = 0) => (out) => api.shot(i, push, out),
    posFn: (i) => (out) => api.planetWorld(i, out),
    // halfway between two planets: pull back a little so both stay in view while flying
    midShotFn: (i0, i1) => {
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const look = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const midLook = api.midLookFn(i0, i1);
      return (out) => {
        api.shot(i0, 0.08, a);
        api.shot(i1, 0, b);
        midLook(look);
        out.addVectors(a, b).multiplyScalar(0.5);
        dir.subVectors(out, look);
        dir.y = Math.max(dir.y, 0);
        const minD = 1.2 * Math.max(api.shotDistance(i0), api.shotDistance(i1));
        const d = Math.max(dir.length(), minD);
        dir.normalize();
        out.copy(look).addScaledVector(dir, d);
        out.y = Math.min(out.y, look.y + d * 0.42) + 0.08;
        return out;
      };
    },
    midLookFn: (i0, i1) => {
      const a = new THREE.Vector3();
      return (out) => {
        api.planetWorld(i0, a);
        api.planetWorld(i1, out);
        return out.lerp(a, 0.4);
      };
    },
    labelAnchor(i, out) {
      api.planetWorld(i, out);
      out.y += (planets[i].boxH * 0.5 + 0.1) * root.scale.x;
      return out;
    },

    update(u, t, dt, pixelRatio) {
      const act = smoothstep(3.45, 4.3, u);
      root.visible = act > 0.002;
      if (!root.visible) return;
      root.scale.setScalar(0.25 + 0.75 * easeOutBack(act));
      sys.rotation.y = Math.sin(t * 0.07) * 0.035;

      const phase = orbitPhase(u) - orbitPhase(TOUR_START);
      const why = smoothstep(TOUR_END + 0.25, WHY_ARRIVE, u);

      planets.forEach((p, i) => {
        const a = A_TOUR[i] + W_ORBIT[i] * phase;
        const r = PLANETS[i].orbit;
        p.holder.position.set(Math.cos(a) * r, Math.sin(t * 0.6 + i * 1.7) * 0.012, Math.sin(a) * r);
        const tour = window01(u, [planetArrive(i) - 0.32, planetArrive(i) - 0.02, planetLeave(i) + 0.15, planetLeave(i) + 0.5]);
        p.reveal = Math.max(tour, why);
        const m = p.sprite.material.uniforms;
        m.uReveal.value = p.reveal;
        m.uTime.value = t;
        m.uOpacity.value = act;
        p.halo.material.uniforms.uOpacity.value = 0.28 * act * (1 - p.reveal * 0.7);
      });

      orbitMat.opacity = 0.55 * act;
      orbitGlowMat.opacity = 0.08 * act;
      plateMat.opacity = 0.4 * act;
      plate.rotation.z = t * 0.02;
      beamMat.uniforms.uTime.value = t;
      beamMat.uniforms.uOpacity.value = act;
      partMat.uniforms.uTime.value = t;
      partMat.uniforms.uOpacity.value = act;
      partMat.uniforms.uPR.value = pixelRatio;
      sunMat.uniforms.uTime.value = t;
      sunMat.uniforms.uIntensity.value = 0.6 + 0.5 * act + 0.15 * why;
      sunHalo.material.uniforms.uOpacity.value = (0.6 + 0.3 * why) * act;
      sunHalo.scale.setScalar(2.1 + why * 0.9 + Math.sin(t * 1.2) * 0.05);

      // gravity lines
      gravMat.uniforms.uTime.value = t;
      gravMat.uniforms.uOpacity.value = why * 0.85;
      for (let i = 0; i < PLANET_COUNT; i++) {
        const hp = planets[i].holder.position;
        gp.set([0, 0, 0, hp.x, hp.y, hp.z], i * 6);
      }
      gg.attributes.position.needsUpdate = true;

      root.updateMatrixWorld(true);
    },
  };
  return api;
}
