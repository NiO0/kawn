// Shared rules for the light-baking pipeline (browser export ⇄ Blender ⇄ runtime).

/** Unlit/transparent decoration that neither receives nor casts baked light. */
export const SKIP = new Set(['glass', 'halo', 'logo', 'sign']);
/** Self-lit surfaces: they light the room in Blender but stay unlit at runtime. */
export const EMITTERS = new Set(['light', 'lightCool', 'holoGlow', 'led', 'ledCoral', 'pulse', 'emitter']);

export const baseMaterialName = (name = '') => name.replace(/\.\d+$/, '');

/** 'static' = gets a lightmap, 'emitter' = light source, 'skip' = ignored by the bake */
export function classify(mesh) {
  const name = baseMaterialName(mesh.material?.name);
  if (!name || SKIP.has(name)) return 'skip';
  if (EMITTERS.has(name) || name.startsWith('screen')) return 'emitter';
  if (mesh.material.isMeshStandardMaterial) return 'static';
  return 'skip';
}
