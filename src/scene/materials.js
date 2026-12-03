import * as THREE from 'three';
import * as TX from './textures.js';

export const COLORS = {
  navy: new THREE.Color('#0D1133'),
  coral: new THREE.Color('#DF4C4B'),
  holo: new THREE.Color('#2E7CF6'),
  holoHi: new THREE.Color('#8FD0FF'),
  light: new THREE.Color('#ffffff'),
};

/** Floor guide-light that sends soft pulses toward -X (toward the next room). */
export function pulseMaterial({ color = COLORS.holo, speed = 0.55, density = 5 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: color.clone() },
      uSpeed: { value: speed },
      uDensity: { value: density },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; uniform float uSpeed; uniform float uDensity;
      varying vec2 vUv;
      void main() {
        float p = fract(vUv.x * uDensity + uTime * uSpeed);
        float pulse = smoothstep(0.0, 0.06, p) * (1.0 - smoothstep(0.06, 0.4, p));
        vec3 c = mix(uColor * 0.85, vec3(1.0), pulse * 0.85);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
  });
}

export function createMaterials() {
  const T = {
    panel: TX.panelTexture(),
    panelPlain: TX.panelTexture({ inset: false, rivets: true, groove: false, seed: 9 }),
    floor: TX.floorTexture(),
    runner: TX.runnerTexture(),
    chamberFloor: TX.chamberFloorTexture(),
    screens: [0, 1, 2, 3].map((i) => TX.screenTexture(i)),
    radial: TX.radialTexture(),
    radialSoft: TX.radialTexture({ stops: [[0, 0.8], [0.4, 0.25], [1, 0]] }),
    flare: TX.flareTexture(),
    holoDisc: TX.holoDiscTexture(),
    stripGlow: TX.stripGlowTexture(),
  };

  const M = {
    wall: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.panel, roughness: 0.55, metalness: 0, side: THREE.DoubleSide }),
    wallC: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.panelPlain, roughness: 0.5, metalness: 0, side: THREE.DoubleSide }),
    wallPlain: new THREE.MeshStandardMaterial({ color: 0xeef1f5, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xf1f3f7, roughness: 0.75, metalness: 0, side: THREE.DoubleSide }),
    dome: new THREE.MeshStandardMaterial({ color: 0xf3f5f9, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }),
    floor: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.floor, roughness: 0.32, metalness: 0 }),
    runner: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.runner, roughness: 0.4, metalness: 0 }),
    chamberFloor: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.chamberFloor, roughness: 0.3, metalness: 0 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf6f7f9, roughness: 0.28, metalness: 0 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xd3d9e2, roughness: 0.42, metalness: 0.05 }),
    navy: new THREE.MeshStandardMaterial({ color: COLORS.navy, roughness: 0.32, metalness: 0.15 }),
    navySoft: new THREE.MeshStandardMaterial({ color: 0x262c52, roughness: 0.7, metalness: 0 }),
    coral: new THREE.MeshStandardMaterial({ color: COLORS.coral, roughness: 0.45, metalness: 0, emissive: COLORS.coral, emissiveIntensity: 0.25 }),
    light: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    lightCool: new THREE.MeshBasicMaterial({ color: 0xcfe9ff, toneMapped: false }),
    holoGlow: new THREE.MeshBasicMaterial({ color: COLORS.holo, toneMapped: false }),
    led: new THREE.MeshBasicMaterial({ color: 0x48b0ff, toneMapped: false }),
    ledCoral: new THREE.MeshBasicMaterial({ color: 0xff5a4f, toneMapped: false }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xbfd6ff,
      transparent: true,
      opacity: 0.1,
      roughness: 0.04,
      metalness: 0,
      envMapIntensity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    halo: new THREE.MeshBasicMaterial({
      map: T.stripGlow,
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
    screens: T.screens.map((map) => new THREE.MeshBasicMaterial({ map, toneMapped: false })),
    pulse: pulseMaterial(),
  };
  // names travel with the geometry into Blender and back (used to rebuild materials after baking)
  for (const [k, v] of Object.entries(M)) if (v && v.isMaterial) v.name = k;
  M.screens.forEach((m, i) => (m.name = `screen${i}`));
  return { M, T };
}
