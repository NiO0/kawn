import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createMaterials } from './materials.js';
import { buildSpace } from './space.js';
import { buildBridge } from './bridge.js';
import { buildCorridor } from './corridor.js';
import { buildChamber, CHAMBER } from './chamber.js';
import { buildHologram, PLANETS } from './hologram.js';
import { CameraRig } from '../camera-rig.js';
import { buildShots } from '../shots.js';
import { services } from '../content.js';
import { smoothstep, lerp } from '../timeline.js';
import { loadBake, applyBake, captureReflections } from '../bake/apply.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const HOLO_Y = 2.55;

export function isStacked() {
  return matchMedia('(max-width: 820px), (max-aspect-ratio: 1/1)').matches;
}

export async function createWorld(canvas, { onProgress = () => {}, lighting = 'baked' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xeef1f6, 1);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xeef1f6, 14, 70);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.03, 1200);

  // Soft studio reflections for the white hull
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  const hemi = new THREE.HemisphereLight(0xffffff, 0xcfd5de, 0.7);
  scene.add(hemi);

  // ---- load textures (planets + logo) ----
  const small = Math.min(innerWidth, innerHeight) < 700;
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress(loaded / total);
  const loader = new THREE.TextureLoader(manager);
  const load = (url) =>
    new Promise((resolve, reject) =>
      loader.load(
        url,
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 4;
          resolve(t);
        },
        undefined,
        reject,
      ),
    );
  const fontsReady = Promise.all([
    document.fonts.load('700 64px Alexandria'),
    document.fonts.load('500 24px "IBM Plex Mono"'),
  ]).catch(() => {});
  const [planetTextures, logoTexture, , bake] = await Promise.all([
    Promise.all(services.map((s) => load(`/assets/planets/${s.image}${small ? '-512' : ''}.webp`))),
    load('/assets/logo-coral@2x.png'),
    fontsReady,
    lighting === 'baked' ? loadBake().catch((e) => (console.warn('[kawn] bake not loaded', e), null)) : null,
  ]);

  // ---- build the ship ----
  const { M, T } = createMaterials();
  const space = buildSpace(T);
  scene.add(space.group);
  const bridge = buildBridge(M, { logoTexture });
  scene.add(bridge.group);
  const corridor = buildCorridor(M);
  scene.add(corridor.group);
  const chamber = buildChamber(M);
  scene.add(chamber.group);
  const C = new THREE.Vector3(CHAMBER.CX, HOLO_Y, 0);
  const holo = buildHologram({ planetTextures, T, center: C });
  holo.attachCamera(camera);
  scene.add(holo.root);

  // ---- baked lighting (Blender lightmaps) or real-time fallback ----
  const bakeRooms = { bridge: bridge.group, corridor: corridor.group, chamber: chamber.group };
  let baked = null;
  if (bake) {
    baked = applyBake(bake, { rooms: bakeRooms, M, scene });
    for (const l of [...bridge.lights, ...corridor.lights, chamber.lights.main]) l.visible = false;
    hemi.visible = false;
    scene.environmentIntensity = 1;
  }
  const mode = baked ? 'baked' : 'realtime';
  document.documentElement.dataset.lighting = mode;

  // light fixtures render brighter than white (HDR) so only they trigger the bloom
  M.light.color.setScalar(6);
  M.lightCool.color.multiplyScalar(7);
  for (const k of ['led', 'ledCoral', 'holoGlow']) M[k].color.multiplyScalar(12); // saturated colours have low luminance

  // ---- post-processing: MSAA HDR buffer → subtle bloom on light fixtures → tone mapping ----
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  // threshold sits above the brightest baked wall (~4.5 right under a fixture) so walls never haze over
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.3, 4.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const rig = new CameraRig(buildShots(holo, C));
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), frame: 1 };

  // ---- sizing ----
  let W = 1;
  let H = 1;
  let pr = 1;
  function resize() {
    W = canvas.clientWidth || innerWidth;
    H = canvas.clientHeight || innerHeight;
    pr = Math.min(devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(pr);
    composer.setSize(W, H);
    camera.aspect = W / H;
    camera.fov = camera.aspect < 1 ? 48 + (1 - camera.aspect) * 34 : 48;
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);

  if (baked) {
    captureReflections(
      renderer,
      scene,
      baked,
      {
        bridge: new THREE.Vector3(0, 1.8, 0.5),
        corridor: new THREE.Vector3(-19, 1.6, 0),
        chamber: new THREE.Vector3(CHAMBER.CX, 2.4, 0),
      },
      [holo.root],
    );
  }

  // pointer parallax
  const pointer = new THREE.Vector2();
  const pointerS = new THREE.Vector2();
  addEventListener('pointermove', (e) => {
    pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  });
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // scratch
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const upv = new THREE.Vector3();
  const look = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const bgBright = new THREE.Color(0xeef1f6);
  const bgChamber = new THREE.Color(0xe4e9f1);
  const bg = new THREE.Color();

  const labels = PLANETS.map(() => ({ x: 0, y: 0, vis: false }));

  function update(u, t, dt) {
    // world state driven by scroll
    holo.update(u, t, dt, pr);
    space.update(t, pr);
    M.pulse.uniforms.uTime.value = t;
    const doorOpen = smoothstep(3.0, 3.45, u);
    corridor.setDoors(doorOpen);

    const dim = smoothstep(3.55, 4.35, u);
    if (baked) {
      baked.setDoors(doorOpen);
      baked.setRoomLevel('chamber', lerp(1, 0.74, dim));
    } else {
      hemi.intensity = lerp(0.7, 0.45, dim);
      scene.environmentIntensity = lerp(0.9, 0.62, dim);
    }
    chamber.lights.holoLight.intensity = 14 * smoothstep(3.6, 4.4, u);
    chamber.emitterMat.color.setRGB(0.56, 0.82, 1.0).multiplyScalar(0.5 + 1.1 * smoothstep(3.45, 4.1, u));
    bg.copy(bgBright).lerp(bgChamber, dim);
    scene.fog.color.copy(bg);
    renderer.setClearColor(bg, 1);

    // camera
    rig.evaluate(u, cam);
    pointerS.lerp(pointer, 1 - Math.exp(-dt * 2.5));
    const dist = cam.pos.distanceTo(cam.look);
    fwd.subVectors(cam.look, cam.pos).normalize();
    right.crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
    upv.crossVectors(right, fwd);
    const par = reduceMotion ? 0 : 1;
    camera.position
      .copy(cam.pos)
      .addScaledVector(right, pointerS.x * dist * 0.012 * par)
      .addScaledVector(upv, (-pointerS.y * dist * 0.008 + Math.sin(t * 0.9) * 0.004 * Math.min(dist, 4)) * par);
    look.copy(cam.look).addScaledVector(right, pointerS.x * dist * 0.03 * par).addScaledVector(upv, -pointerS.y * dist * 0.02 * par);
    camera.lookAt(look);

    // push the subject aside to make room for the text panel
    const stacked = isStacked();
    const offX = stacked ? 0 : 0.19 * cam.frame;
    const offY = stacked ? 0.17 * cam.frame : 0;
    camera.setViewOffset(W, H, offX * W, offY * H, W, H);

    composer.render(dt);

    // planet label anchors (screen space) for the HUD
    for (let i = 0; i < labels.length; i++) {
      holo.labelAnchor(i, tmp).project(camera);
      labels[i].x = (tmp.x * 0.5 + 0.5) * W;
      labels[i].y = (-tmp.y * 0.5 + 0.5) * H;
      labels[i].vis = tmp.z < 1 && holo.root.visible;
    }
  }

  return { update, labels, renderer, scene, camera, bakeRooms, mode, baked };
}
