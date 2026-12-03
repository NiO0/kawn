import * as THREE from 'three';
import * as TX from './textures.js';

// Everything outside the hull: deep-space sky, stars, nebulae and the brand's "point of light".

export function buildSpace(T) {
  const g = new THREE.Group();
  g.name = 'space';

  // Sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(460, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color('#0b1238') },
        uMid: { value: new THREE.Color('#070b26') },
        uBottom: { value: new THREE.Color('#03040f') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom; varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 c = mix(uBottom, uMid, smoothstep(-0.7, 0.0, h));
          c = mix(c, uTop, smoothstep(0.0, 0.8, h));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  sky.renderOrder = -10;
  g.add(sky);

  // Stars
  const N = 4200;
  const pos = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const tint = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  const v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    v.randomDirection().multiplyScalar(300 + Math.random() * 120);
    pos.set([v.x, v.y, v.z], i * 3);
    size[i] = Math.pow(Math.random(), 4) * 3.2 + 0.7;
    const t = Math.random();
    const c = t < 0.15 ? [1.0, 0.86, 0.72] : t < 0.45 ? [0.78, 0.86, 1.0] : [1, 1, 1];
    tint.set(c, i * 3);
    seed[i] = Math.random() * 100;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  sg.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute vec3 aTint; attribute float aSeed;
      uniform float uTime; uniform float uPR;
      varying vec3 vTint; varying float vTw;
      void main() {
        vTint = aTint;
        vTw = 0.65 + 0.35 * sin(uTime * (0.6 + fract(aSeed) * 1.8) + aSeed);
        gl_PointSize = aSize * uPR;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vTint; varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vTint * vTw, a * vTw);
        #include <colorspace_fragment>
      }
    `,
  });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false;
  g.add(stars);

  // Nebulae
  const addNebula = (tex, x, y, z, w, h, opacity) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    g.add(m);
    return m;
  };
  addNebula(
    TX.nebulaTexture({ seed: 4, palette: ['#1a2c8a', '#1f4fd1', '#13206a', '#1a2c8a', '#df4c4b'] }),
    -60,
    30,
    -330,
    420,
    300,
    0.8,
  );
  addNebula(TX.nebulaTexture({ seed: 9, palette: ['#13206a', '#2e7cf6', '#1a3b9a', '#13206a', '#3a2a7a'] }), -30, 0, 340, 460, 300, 0.9);

  // Brand "point of light" seen through the bridge window
  const brand = new THREE.Group();
  brand.position.set(-22, 9, -150);
  const sprite = (map, color, scale, opacity) => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    s.scale.setScalar(scale);
    brand.add(s);
    return s;
  };
  const glowOuter = sprite(T.radialSoft, new THREE.Color('#6f98ff'), 48, 0.55);
  const glowWarm = sprite(T.radial, new THREE.Color('#ffd9b0'), 14, 0.9);
  const flare = sprite(T.flare, new THREE.Color('#ffffff'), 46, 0.85);
  // HDR core (> bloom threshold) so the brand's point of light flares like a real star
  const core = sprite(T.radial, new THREE.Color('#ffffff').multiplyScalar(9), 4.5, 1);
  g.add(brand);

  return {
    group: g,
    brand,
    update(t, pixelRatio) {
      starMat.uniforms.uTime.value = t;
      starMat.uniforms.uPR.value = pixelRatio;
      const p = 1 + Math.sin(t * 1.3) * 0.06 + Math.sin(t * 3.1) * 0.03;
      core.scale.setScalar(4.5 * p);
      glowWarm.scale.setScalar(14 * p);
      glowOuter.material.opacity = 0.5 + Math.sin(t * 0.7) * 0.08;
      flare.material.rotation = Math.sin(t * 0.15) * 0.05;
    },
  };
}
