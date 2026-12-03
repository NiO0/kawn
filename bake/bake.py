"""
Kawn — lightmap bake (Blender 5.x, Cycles).

Run:  blender -b --factory-startup -P bake/bake.py -- --in bake/in/ship-export.glb --out bake/out
      (or simply `npm run bake`)

Input : the ship exported from the site (?bake-export) — world-space meshes with extras
        {room, mat, bake: static|emitter, door}.
Output: bake/out/<room>.f32 (raw float RGBA lightmap, top row first) + <room>.json,
        bake/out/ship.glb (static meshes with a 2nd UV set "Lightmap" → TEXCOORD_1).
"""
import bpy
import json
import math
import os
import re
import sys
import time

import numpy as np
from mathutils import Vector

# ---------------------------------------------------------------- args
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default


IN = os.path.abspath(arg('--in', 'bake/in/ship-export.glb'))
OUT = os.path.abspath(arg('--out', 'bake/out'))
SIZE = int(arg('--size', '2048'))
SAMPLES = int(arg('--samples', '64'))  # OIDN cleans the rest
ROOMS = arg('--rooms', 'bridge,corridor,chamber').split(',')
# On a GTX 1650 (no RT cores) the CPU is about as fast as the GPU; using both is quickest.
DEVICES = arg('--device', 'OPTIX+CPU,CUDA+CPU').split(',')
NO_EXPORT = '--no-export' in argv
EMIT_SAMPLING = arg('--emit-sampling', 'none')  # 'none' (fast) | 'auto' (emissive meshes sampled as lights)
os.makedirs(OUT, exist_ok=True)

# Long corridor strips (24 m × 3 m) pack badly into a square atlas: cut them into 4 m pieces.
CUTS = {'corridor': [-6.85 - 4 * k for k in range(1, 6)]}

CHAMBER_X = -40.5


def B(x, y, z):
    """three.js (Y-up) → Blender (Z-up) coordinates, as the glTF importer converts them."""
    return Vector((x, -z, y))


def log(*a):
    print('[kawn-bake]', *a, flush=True)


# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.samples = SAMPLES
cy.use_denoising = False
# 4 diffuse bounces keep most of the white-room bounce light at a fraction of the cost
cy.max_bounces = 5
cy.diffuse_bounces = 4
cy.glossy_bounces = 1
cy.transmission_bounces = 0
cy.transparent_max_bounces = 2
cy.sample_clamp_indirect = 6.0
cy.caustics_reflective = False
cy.caustics_refractive = False


def setup_device(prefer):
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in prefer:
        hybrid = t.endswith('+CPU')  # e.g. OPTIX+CPU: GPU and CPU share the work
        t = t.replace('+CPU', '')
        try:
            prefs.compute_device_type = t
            prefs.get_devices()
            if any(d.type == t for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == t or (hybrid and d.type == 'CPU')
                scene.cycles.device = 'GPU'
                return t + ('+CPU' if hybrid else '')
        except Exception as e:  # noqa
            log('device', t, 'unavailable:', e)
    scene.cycles.device = 'CPU'
    return 'CPU'


DEVICE = setup_device(DEVICES)
log('device:', DEVICE, '| samples:', SAMPLES, '| size:', SIZE)

# world = deep space (only seen through the windows)
world = bpy.data.worlds.new('space')
scene.world = world
try:
    world.use_nodes = True
except Exception:
    pass
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.006, 0.009, 0.03, 1)
bg.inputs['Strength'].default_value = 1.0

# ---------------------------------------------------------------- import
bpy.ops.import_scene.gltf(filepath=IN, merge_vertices=True)
meshes = [o for o in scene.objects if o.type == 'MESH']
log('imported meshes:', len(meshes))


def prop(o, k, d=None):
    return o.get(k, d)


# ---------------------------------------------------------------- materials
EMIT = {
    'light': ((1.0, 0.98, 0.95), 14.0),
    'lightCool': ((0.80, 0.90, 1.0), 9.0),
    'holoGlow': ((0.18, 0.48, 0.96), 7.0),
    'led': ((0.28, 0.69, 1.0), 10.0),
    'ledCoral': ((1.0, 0.33, 0.29), 10.0),
    'pulse': ((0.18, 0.48, 0.96), 3.0),
    'emitter': ((0.56, 0.82, 1.0), 4.0),
}


SAMPLED_EMITTERS = {'pulse', 'emitter'}


def base_name(n):
    return re.sub(r'\.\d+$', '', n or '')


def setup_materials():
    for mat in bpy.data.materials:
        nt = mat.node_tree
        if nt is None:
            continue
        name = base_name(mat.name)
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None) or nt.nodes.new('ShaderNodeOutputMaterial')
        if name in EMIT or name.startswith('screen'):
            img = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
            for n in list(nt.nodes):
                if n not in (out, img):
                    nt.nodes.remove(n)
            em = nt.nodes.new('ShaderNodeEmission')
            if name.startswith('screen') and img:
                nt.links.new(img.outputs['Color'], em.inputs['Color'])
                em.inputs['Strength'].default_value = 2.2
            else:
                col, strength = EMIT.get(name, ((1, 1, 1), 5.0))
                em.inputs['Color'].default_value = (*col, 1.0)
                em.inputs['Strength'].default_value = strength
            nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
            # emissive meshes are thousands of tiny triangles: let rays find them, don't sample them as lights
            # (each fixture also has a matching area light, which does the direct lighting)
            sampled = name.startswith('screen') or name in SAMPLED_EMITTERS  # flat, few triangles: cheap to sample
            if EMIT_SAMPLING == 'none' and not sampled:
                try:
                    mat.cycles.emission_sampling = 'NONE'
                except Exception:
                    pass
        else:
            bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if bsdf:
                bsdf.inputs['Metallic'].default_value = 0.0
                bsdf.inputs['Roughness'].default_value = 0.6


setup_materials()

# ---------------------------------------------------------------- lights (in three.js coordinates)
WARM_WHITE = (1.0, 0.97, 0.93)


def area(name, pos, power, size, shape='DISK', size_y=None, up=False, color=WARM_WHITE):
    data = bpy.data.lights.new(name, 'AREA')
    data.shape = shape
    data.size = size
    if size_y is not None:
        data.size_y = size_y
    data.energy = power
    data.color = color
    obj = bpy.data.objects.new(name, data)
    obj.location = B(*pos)
    if up:
        obj.rotation_euler = (math.pi, 0, 0)
    scene.collection.objects.link(obj)
    return obj


# Deck 01 — bridge: central ceiling light + ring light
area('bridge_center', (0, 4.33, 0), 260, 2.2)
for k in range(10):
    a = k / 10 * math.tau
    area(f'bridge_ring_{k}', (4.9 * math.sin(a), 4.3, 4.9 * math.cos(a)), 45, 0.9)
# Deck 02 — corridor: continuous ceiling strip
area('corridor_strip', (-18.925, 2.97, 0), 700, 24.0, shape='RECTANGLE', size_y=0.34)
# Deck 03 — holo-chamber: oculus + cove up-lights washing the dome
area('chamber_oculus', (CHAMBER_X, 9.98, 0), 1100, 3.2)
for k in range(16):
    a = k / 16 * math.tau
    area(f'chamber_cove_{k}', (CHAMBER_X + 9.0 * math.sin(a), 5.34, 9.0 * math.cos(a)), 85, 0.8, up=True)

# ---------------------------------------------------------------- per room: unwrap + bake
view_layer = bpy.context.view_layer


def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    view_layer.objects.active = objs[0]


def cut_islands(objs, xs):
    """split meshes along planes x = const so long strips become several compact islands"""
    import bmesh
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data)
        for x in xs:
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            res = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-4, plane_co=Vector((x, 0, 0)), plane_no=Vector((1, 0, 0)))
            edges = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
            if edges:
                bmesh.ops.split_edges(bm, edges=edges)
        bmesh.update_edit_mesh(o.data)


def unwrap(objs, cuts=None):
    for o in objs:
        uv = o.data.uv_layers.get('Lightmap') or o.data.uv_layers.new(name='Lightmap')
        o.data.uv_layers.active = uv
    select_only(objs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    # weld by position only (flat-shaded/extruded parts arrive as loose triangles); per-corner
    # normals and texture UVs survive, so shading is unchanged but islands become whole surfaces
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    if cuts:
        cut_islands(objs, cuts)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), margin_method='FRACTION', island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    try:
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='ANY', scale=True, margin_method='FRACTION', margin=0.004, shape_method='CONCAVE')
    except Exception as e:  # smart_project already packs; this is a refinement
        log('pack_islands skipped:', e)
    bpy.ops.object.mode_set(mode='OBJECT')
    # keep the texture UVs as the first (render) map so glTF writes them as TEXCOORD_0
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers[0]
        o.data.uv_layers[0].active_render = True


def set_bake_target(objs, img):
    mats = {s.material for o in objs for s in o.material_slots if s.material}
    for m in mats:
        nt = m.node_tree
        node = nt.nodes.get('KAWN_BAKE') or nt.nodes.new('ShaderNodeTexImage')
        node.name = 'KAWN_BAKE'
        node.image = img
        for n in nt.nodes:
            n.select = False
        node.select = True
        nt.nodes.active = node


def denoise(img):
    """OpenImageDenoise via the compositor (Cycles has no bake denoiser). Returns (H, W, 4) float32, bottom row first."""
    w, h = img.size
    tree = bpy.data.node_groups.get('kawn_denoise')
    if tree is None:
        tree = bpy.data.node_groups.new('kawn_denoise', 'CompositorNodeTree')
        n_img = tree.nodes.new('CompositorNodeImage')
        n_img.name = 'src'
        n_dn = tree.nodes.new('CompositorNodeDenoise')
        try:
            n_dn.inputs['HDR'].default_value = True
        except Exception:
            pass
        n_out = tree.nodes.new('NodeGroupOutput')
        tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        tree.links.new(n_img.outputs['Image'], n_dn.inputs['Image'])
        tree.links.new(n_dn.outputs['Image'], n_out.inputs[0])
    tree.nodes['src'].image = img
    scene.compositing_node_group = tree
    if scene.camera is None:
        cam = bpy.data.objects.new('kawn_cam', bpy.data.cameras.new('kawn_cam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
    hidden = []
    for o in scene.objects:
        if o.type != 'CAMERA' and not o.hide_render:
            o.hide_render = True
            hidden.append(o)
    engine = scene.render.engine
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = w, h, 100
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    path = os.path.join(OUT, f'_denoise_{img.name}.exr')
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    scene.render.engine = engine
    for o in hidden:
        o.hide_render = False
    res = bpy.data.images.load(path)
    arr = np.empty(w * h * 4, dtype=np.float32)
    res.pixels.foreach_get(arr)
    bpy.data.images.remove(res)
    os.remove(path)
    return arr.reshape(h, w, 4)


static = [o for o in meshes if prop(o, 'bake') == 'static']
summary = {}
for room in ROOMS:
    objs = [o for o in static if prop(o, 'room') == room]
    if not objs:
        log('no objects for', room)
        continue
    t0 = time.time()
    unwrap(objs, CUTS.get(room))
    log(room, ': unwrapped', len(objs), 'objects in', round(time.time() - t0, 1), 's')

    img = bpy.data.images.new(f'lm_{room}', SIZE, SIZE, alpha=True, float_buffer=True)
    img.generated_color = (0, 0, 0, 0)
    set_bake_target(objs, img)
    select_only(objs)
    t1 = time.time()
    try:
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=8, margin_type='EXTEND', use_clear=False, target='IMAGE_TEXTURES', uv_layer='Lightmap')
    except RuntimeError as e:
        if DEVICE == 'OPTIX':
            log('OptiX bake failed, retrying on CUDA:', e)
            setup_device(['CUDA'])
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=8, margin_type='EXTEND', use_clear=False, target='IMAGE_TEXTURES', uv_layer='Lightmap')
        else:
            raise
    log(room, ': baked in', round(time.time() - t1, 1), 's')

    px = np.empty(SIZE * SIZE * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(SIZE, SIZE, 4)
    if '--no-denoise' not in argv:
        t2 = time.time()
        dn = denoise(img)
        px[..., :3] = dn[..., :3]  # keep the bake's alpha as the island mask
        log(room, ': denoised in', round(time.time() - t2, 1), 's')
    px = px[::-1].copy()  # Blender stores bottom row first
    px.tofile(os.path.join(OUT, f'{room}.f32'))
    with open(os.path.join(OUT, f'{room}.json'), 'w') as f:
        json.dump({'width': SIZE, 'height': SIZE, 'channels': 4}, f)
    summary[room] = {'objects': len(objs), 'seconds': round(time.time() - t0, 1)}

# ---------------------------------------------------------------- export baked geometry
if NO_EXPORT:
    log('done (no export)', summary)
    sys.exit(0)
select_only(static)
glb = os.path.join(OUT, 'ship.glb')
common = dict(filepath=glb, export_format='GLB', use_selection=True, export_extras=True, export_texcoords=True, export_normals=True,
              export_materials='NONE', export_yup=True, export_apply=False, export_cameras=False, export_lights=False, export_animations=False)
try:
    bpy.ops.export_scene.gltf(**common, export_meshopt_compression_enable=True)
    summary['compression'] = 'meshopt'
except Exception as e:
    log('meshopt export failed, exporting uncompressed:', e)
    bpy.ops.export_scene.gltf(**common)
    summary['compression'] = 'none'

with open(os.path.join(OUT, 'bake.json'), 'w') as f:
    json.dump({'samples': SAMPLES, 'size': SIZE, 'device': DEVICE, 'rooms': summary}, f, indent=2)
log('done', summary)
