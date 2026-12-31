"""Path-trace how much stage light reaches every point of the team stations (Blender Cycles).

usage: python bake.py <export_dir> <out_dir>     (python with `pip install bpy numpy pillow`)
Writes station-light.b64.txt (base64, one byte per vertex, order = station-light.json) and floor-*.png, the soft
darkening each piece leaves on the stage floor.
"""
import base64, bpy, json, sys, numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1], sys.argv[2]
SAMPLES = 96

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = SAMPLES
    s.cycles.use_denoising = False
    s.world = bpy.data.worlds.new('w')
    s.world.light_settings.distance = 0.9
    return s

def mesh(name, pos, nrm):
    # three.js is y-up; keep its axes and simply bake in that frame
    n = len(pos)
    me = bpy.data.meshes.new(name)
    me.vertices.add(n); me.vertices.foreach_set('co', pos.ravel())
    me.loops.add(n); me.loops.foreach_set('vertex_index', np.arange(n, dtype=np.int32))
    me.polygons.add(n // 3); me.polygons.foreach_set('loop_start', np.arange(0, n, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.normals_split_custom_set(nrm.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    me.materials.append(mat)
    return ob

def bake(ob, target, **kw):
    vl = bpy.context.scene.view_layers[0]
    vl.update()
    for o in vl.objects: o.select_set(o == ob, view_layer=vl)
    vl.objects.active = ob
    vl.update()
    with bpy.context.temp_override(scene=bpy.context.scene, view_layer=vl, object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        bpy.ops.object.bake(type='AO', target=target, **kw)

meta, blob = [], []
for d in (0, 1):
    for name, (w, l, cz) in {'chair': (1.3, 1.3, 0.0), 'desk': (2.9, 1.9, 0.0)}.items():
        s = reset()
        info = json.load(open(f'{src}/{name}{d}.json'))
        raw = np.fromfile(f'{src}/{name}{d}.bin', np.float32)
        P, N, i = [], [], 0
        for m in info:
            k = m['verts'] * 3
            P.append(raw[i:i + k].reshape(-1, 3)); N.append(raw[i + k:i + 2 * k].reshape(-1, 3)); i += 2 * k
        P, N = np.concatenate(P), np.concatenate(N)
        ob = mesh(name, P, N)
        fl = np.array([[-8, 0, -8], [-8, 0, 8], [8, 0, 8], [-8, 0, -8], [8, 0, 8], [8, 0, -8]], np.float32)
        ground = mesh('ground', fl, np.tile(np.float32([0, 1, 0]), (6, 1)))
        ca = ob.data.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
        ob.data.color_attributes.active_color = ca
        bake(ob, 'VERTEX_COLORS')
        col = np.zeros(len(P) * 4, np.float32); ca.data.foreach_get('color', col)
        ao = col.reshape(-1, 4)[:, 0]
        # the same point shared by several triangles gets one value (no speckle between neighbours)
        key = np.round(np.concatenate([P * 2000, N * 8], 1)).astype(np.int64)
        _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
        ao = (np.bincount(inv, ao) / np.bincount(inv))[inv]
        print(name, d, len(P), 'ao min/mean/max', ao.min().round(3), ao.mean().round(3), ao.max().round(3), flush=True)
        i = 0
        for m in info:
            meta.append({'piece': name, 'detail': d, 'key': m['key'], 'verts': m['verts']})
            blob.append(np.clip(ao[i:i + m['verts']] * 255 + 0.5, 0, 255).astype(np.uint8)); i += m['verts']
        if d == 1:  # the floor under and around it
            bpy.data.objects.remove(ground)
            q = np.array([[-w / 2, 0, -l / 2], [-w / 2, 0, l / 2], [w / 2, 0, l / 2], [-w / 2, 0, -l / 2], [w / 2, 0, l / 2], [w / 2, 0, -l / 2]], np.float32)
            pl = mesh('floor', q, np.tile(np.float32([0, 1, 0]), (6, 1)))
            uv = pl.data.uv_layers.new(name='uv')
            uv.data.foreach_set('uv', np.float32([[0, 1], [0, 0], [1, 0], [0, 1], [1, 0], [1, 1]]).ravel())
            W, H = (256, 256) if name == 'chair' else (384, 252)
            img = bpy.data.images.new('f', W, H, float_buffer=True)
            nt = pl.data.materials[0].node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t
            s.world.light_settings.distance = 1.6
            s.cycles.samples = 256
            bake(pl, 'IMAGE_TEXTURES', margin=0)
            a = np.array(img.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, 0]
            # fade to nothing at the border so the patch never shows an edge
            yy, xx = np.mgrid[0:H, 0:W]; e = np.minimum(np.minimum(xx, W - 1 - xx) / (W * .14), np.minimum(yy, H - 1 - yy) / (H * .14)).clip(0, 1)
            dark = (1 - a) * (e * e * (3 - 2 * e))
            Image.fromarray((dark.clip(0, 1) * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(1.3)).save(f'{out}/floor-{name}.png')
open(f'{out}/station-light.b64.txt', 'w').write(base64.b64encode(np.concatenate(blob).tobytes()).decode())
json.dump(meta, open(f'{out}/station-light.json', 'w'))
