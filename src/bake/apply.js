import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { classify, baseMaterialName } from './common.js';

// Runtime side of the bake: swap the procedural ship for the Blender-baked one.
// Baked meshes carry a second UV set (uv1) that maps into one lightmap per room.

const BASE = '/assets/bake/';

// Lightmaps already hold the room's diffuse light, so the generic studio environment
// only contributes reflections here (its diffuse part would double-light the walls).
const ENV_DIFFUSE_CHUNK = THREE.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  'iblIrradiance += getIBLIrradiance( geometryNormal ) * uEnvDiffuse;',
);

export async function loadBake() {
  let manifest;
  try {
    const res = await fetch(`${BASE}manifest.json`, { cache: 'no-cache' });
    if (!res.ok) return null;
    manifest = await res.json();
  } catch {
    return null;
  }
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const texLoader = new THREE.TextureLoader();
  const rooms = Object.keys(manifest.rooms);
  const [gltf, ...maps] = await Promise.all([
    loader.loadAsync(`${BASE}${manifest.glb}?v=${manifest.version}`),
    ...rooms.map((r) => texLoader.loadAsync(`${BASE}${manifest.rooms[r].file}?v=${manifest.version}`)),
  ]);
  const lightmaps = {};
  rooms.forEach((r, i) => {
    const t = maps[i];
    t.flipY = false; // glTF UV convention
    t.colorSpace = THREE.SRGBColorSpace; // lightmaps are stored sRGB-encoded for 8-bit precision
    t.channel = 1;
    t.anisotropy = 8;
    t.needsUpdate = true;
    lightmaps[r] = t;
  });
  return { manifest, gltf, lightmaps };
}

/**
 * @param bake   result of loadBake()
 * @param rooms  { bridge: Group, corridor: Group, chamber: Group } procedural groups
 * @param M      material library (by name)
 */
// Target brightness of a typical (median) white surface after baking, per room.
// 1.0 ≈ the room's median surface renders at full diffuse white.
export const EXPOSURE = { bridge: 0.82, corridor: 0.84, chamber: 0.8 };

export function applyBake(bake, { rooms, M, scene }) {
  // 1. remove the procedural meshes that the bake replaces
  for (const group of Object.values(rooms)) {
    const doomed = [];
    group.traverse((o) => {
      if (o.isMesh && classify(o) === 'static') doomed.push(o);
    });
    doomed.forEach((o) => o.parent.remove(o));
  }

  // 2. add baked meshes with lightmapped copies of the original materials
  const cache = new Map();
  const roomMaterials = {};
  const doors = [];
  const materialFor = (room, matName) => {
    const key = `${room}|${matName}`;
    if (cache.has(key)) return cache.get(key);
    const base = M[matName] && M[matName].isMeshStandardMaterial ? M[matName] : M.white;
    const m = base.clone();
    m.name = `${matName}@${room}`;
    m.lightMap = bake.lightmaps[room];
    // three.js divides lightmap irradiance by π (Lambert); undo it and normalise by the room's median level
    const info = bake.manifest.rooms[room];
    const baseIntensity = ((EXPOSURE[room] ?? 0.8) * Math.PI) / Math.max(0.02, info.median ?? 0.2);
    m.lightMapIntensity = baseIntensity;
    m.userData.lmBase = baseIntensity;
    m.envMapIntensity = 0.7;
    const uniforms = { uEnvDiffuse: { value: 0.0 } };
    m.userData.envDiffuse = uniforms.uEnvDiffuse;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uEnvDiffuse = uniforms.uEnvDiffuse;
      shader.fragmentShader = 'uniform float uEnvDiffuse;\n' + shader.fragmentShader.replace('#include <lights_fragment_maps>', ENV_DIFFUSE_CHUNK);
    };
    m.customProgramCacheKey = () => 'kawn-baked';
    cache.set(key, m);
    (roomMaterials[room] ||= []).push(m);
    return m;
  };

  const baked = new THREE.Group();
  baked.name = 'baked-ship';
  const meshes = [];
  bake.gltf.scene.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  for (const o of meshes) {
    const ud = o.userData || {};
    const room = ud.room;
    if (!room || !bake.lightmaps[room]) continue;
    const mesh = new THREE.Mesh(o.geometry, materialFor(room, baseMaterialName(ud.mat)));
    o.updateWorldMatrix(true, false);
    mesh.applyMatrix4(o.matrixWorld);
    mesh.name = o.name;
    if (ud.door) {
      mesh.userData.door = ud.door;
      mesh.userData.baseZ = mesh.position.z;
      doors.push(mesh);
    }
    baked.add(mesh);
  }
  scene.add(baked);

  return {
    group: baked,
    roomMaterials,
    setDoors(open) {
      for (const d of doors) d.position.z = d.userData.baseZ + d.userData.door * open * 1.25;
    },
    /** scale a room's baked light (used to dim the holo-chamber when the hologram powers up) */
    setRoomLevel(room, level) {
      for (const m of roomMaterials[room] || []) {
        m.lightMapIntensity = m.userData.lmBase * level;
        m.envMapIntensity = (m.userData.envBase ?? m.envMapIntensity) * level;
      }
    },
  };
}

/**
 * Reflection probes: render each baked room into a cube map and use it as that room's
 * environment, so glossy floors reflect the ship's real lights instead of a generic studio.
 */
export function captureReflections(renderer, scene, baked, probes, hide = []) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const vis = hide.map((o) => o.visible);
  hide.forEach((o) => (o.visible = false));
  const toneMapping = renderer.toneMapping;
  for (const [room, pos] of Object.entries(probes)) {
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(0.05, 300, rt);
    cam.position.copy(pos);
    scene.add(cam);
    cam.update(renderer, scene);
    scene.remove(cam);
    const env = pmrem.fromCubemap(rt.texture).texture;
    rt.dispose();
    for (const m of baked.roomMaterials[room] || []) {
      m.envMap = env;
      m.userData.envBase = m.envMapIntensity;
      m.needsUpdate = true;
    }
  }
  renderer.toneMapping = toneMapping;
  hide.forEach((o, i) => (o.visible = vis[i]));
  pmrem.dispose();
}
