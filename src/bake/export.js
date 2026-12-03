import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { classify, baseMaterialName } from './common.js';

// Step 1 of the bake: flatten the procedural ship into world-space meshes (one per room + material),
// flip interior walls so their faces point into the room, and hand the .glb to Blender.

const _m = new THREE.Matrix4();
const _inst = new THREE.Matrix4();

function worldGeometry(src, matrix, interior) {
  let g = src.clone();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (g.index) g = g.toNonIndexed();
  g.applyMatrix4(matrix);
  if (interior) {
    // reverse triangle winding and normals so the front face looks into the room
    for (const attr of Object.values(g.attributes)) {
      const a = attr.array;
      const s = attr.itemSize;
      for (let t = 0; t < attr.count; t += 3) {
        for (let k = 0; k < s; k++) {
          const i1 = (t + 1) * s + k;
          const i2 = (t + 2) * s + k;
          const tmp = a[i1];
          a[i1] = a[i2];
          a[i2] = tmp;
        }
      }
    }
    const n = g.attributes.normal.array;
    for (let i = 0; i < n.length; i++) n[i] = -n[i];
  }
  return g;
}

function exportMaterial(src, name, kind) {
  const color = src.color ? src.color.clone() : new THREE.Color(0x2e7cf6);
  if (name === 'pulse') color.set(0x2e7cf6);
  const common = { name, color, map: src.map || null, side: THREE.DoubleSide };
  return kind === 'emitter' ? new THREE.MeshBasicMaterial(common) : new THREE.MeshStandardMaterial({ ...common, roughness: 1, metalness: 0 });
}

export async function exportForBake(rooms) {
  const buckets = new Map();
  for (const [room, group] of Object.entries(rooms)) {
    group.updateMatrixWorld(true);
    group.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      const kind = classify(obj);
      if (kind === 'skip') return;
      const mat = baseMaterialName(obj.material.name);
      const door = obj.userData.door || 0;
      const interior = !!obj.userData.interior;
      const key = `${room}|${mat}|${kind}|${door}|${interior ? 1 : 0}`;
      if (!buckets.has(key)) buckets.set(key, { room, mat, kind, door, src: obj.material, geos: [] });
      const b = buckets.get(key);
      if (obj.isInstancedMesh) {
        for (let i = 0; i < obj.count; i++) {
          obj.getMatrixAt(i, _inst);
          _m.multiplyMatrices(obj.matrixWorld, _inst);
          b.geos.push(worldGeometry(obj.geometry, _m, interior));
        }
      } else {
        b.geos.push(worldGeometry(obj.geometry, obj.matrixWorld, interior));
      }
    });
  }

  const scene = new THREE.Scene();
  const mats = new Map();
  let n = 0;
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.geos, false);
    if (!geo) {
      console.warn('[bake] could not merge', b.room, b.mat);
      continue;
    }
    const matKey = `${b.mat}|${b.kind}`;
    if (!mats.has(matKey)) mats.set(matKey, exportMaterial(b.src, b.mat, b.kind));
    const mesh = new THREE.Mesh(geo, mats.get(matKey));
    mesh.name = `${b.room}__${b.mat}__${b.kind}${b.door ? `__door${b.door > 0 ? 'L' : 'R'}` : ''}__${n++}`;
    mesh.userData = { room: b.room, mat: b.mat, bake: b.kind, door: b.door };
    scene.add(mesh);
  }

  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  const res = await fetch('/__bake/save?file=ship-export.glb', { method: 'POST', body: glb });
  if (!res.ok) throw new Error(`save failed: ${res.status}`);
  return { meshes: scene.children.length, bytes: glb.byteLength };
}
