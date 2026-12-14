"""Path-trace the exported booth with Cycles. usage: python render_room.py <dir> <W> <H> <samples> [mask_only]"""
import sys, json, math, bpy
d, W, H, SPP = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
meta = json.load(open(f'{d}/meta.json'))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'{d}/room.glb')
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'LIGHT': bpy.data.objects.remove(o)
cam = [o for o in sc.objects if o.type == 'CAMERA'][0]
sc.camera = cam
cam.data.sensor_fit = 'VERTICAL'
cam.data.angle_y = math.radians(meta['fov'])
cam.data.clip_start = 0.05
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100

def emit(name, color, strength, one_sided=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    if one_sided:
        g = nt.nodes.new('ShaderNodeNewGeometry'); mix = nt.nodes.new('ShaderNodeMixShader'); t = nt.nodes.new('ShaderNodeBsdfTransparent')
        nt.links.new(g.outputs['Backfacing'], mix.inputs[0]); nt.links.new(t.outputs[0], mix.inputs[1]); nt.links.new(e.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
    else:
        nt.links.new(e.outputs[0], out.inputs['Surface'])
    return m

def glass():
    m = bpy.data.materials.new('glass'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); mix = nt.nodes.new('ShaderNodeMixShader')
    t = nt.nodes.new('ShaderNodeBsdfTransparent'); t.inputs['Color'].default_value = (0.9, 0.92, 0.97, 1)
    g = nt.nodes.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = 0.0
    f = nt.nodes.new('ShaderNodeFresnel'); f.inputs['IOR'].default_value = 1.45
    nt.links.new(f.outputs[0], mix.inputs[0]); nt.links.new(t.outputs[0], mix.inputs[1]); nt.links.new(g.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m

def setmat(o, m):
    o.data.materials.clear(); o.data.materials.append(m)

G = glass()
screens, glasses = [], []
for o in list(sc.objects):
    if o.type != 'MESH': continue
    n = o.name.split('.')[0]
    if n.startswith('RECT_'):
        r = meta['rects'].get(n)
        if r is None or abs(r['intensity'] - 1.6263) < 0.01:  # the screens' stand-in light: the screens light the room themselves here
            bpy.data.objects.remove(o); continue
        setmat(o, emit(n, r['color'], r["intensity"], one_sided=True))
        o.visible_camera = False; o.visible_shadow = False
    elif n.startswith('STRIP_'):
        s = meta['strips'].get(n)
        if s is None:  # some other shader (not a light line): leave it out
            print('SKIP', n, [round(v, 2) for v in o.dimensions]); bpy.data.objects.remove(o); continue
        setmat(o, emit(n, s['color'], s['intensity'] * 3.0))
        o.visible_diffuse = False
    elif n.startswith('GLASS_'):
        setmat(o, G); o.visible_shadow = False; glasses.append(o)
    elif n.startswith('SCREEN_'):
        setmat(o, emit(n, (0.30, 0.34, 0.55), 1.1)); screens.append(o)
    elif n.startswith('INST_'):
        setmat(o, emit(n, (0.1, 0.9, 0.3), 0.6)); o.visible_diffuse = False; screens.append(o)  # live meters: pasted from the live frame

# every solid surface: a small rounded edge that catches a line of light, and uneven sheen (handling, dust)
for m in bpy.data.materials:
    if not m.use_nodes: continue
    for nd in list(m.node_tree.nodes):
        if nd.type != 'BSDF_PRINCIPLED': continue
        nt = m.node_tree
        if not nd.inputs['Normal'].is_linked:
            bv = nt.nodes.new('ShaderNodeBevel'); bv.samples = 6; bv.inputs['Radius'].default_value = 0.004
            nt.links.new(bv.outputs[0], nd.inputs['Normal'])
        r = nd.inputs['Roughness']
        if not r.is_linked:
            base = r.default_value
            nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9.0; nz.inputs['Detail'].default_value = 6.0
            mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = max(0.03, base - 0.1); mr.inputs['To Max'].default_value = min(1.0, base + 0.14)
            nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs[0], r)

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
h = meta['hemi'] or {'sky': [0.03, 0.04, 0.07], 'intensity': 0.3}
bg = w.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (*h['sky'], 1); bg.inputs['Strength'].default_value = h['intensity'] / math.pi

sc.render.engine = 'CYCLES'
c = sc.cycles
c.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02
c.max_bounces = 6; c.diffuse_bounces = 3; c.glossy_bounces = 4; c.transparent_max_bounces = 8
c.sample_clamp_indirect = 8.0; c.caustics_reflective = False; c.caustics_refractive = False
c.use_denoising = True
sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '32'

if len(sys.argv) <= 5:
    sc.render.filepath = f'{d}/room_{W}.exr'
    bpy.ops.render.render(write_still=True)

# mask of the screens, with everything in front of them cutting it
white = emit('white', (1, 1, 1), 1.0); black = emit('black', (0, 0, 0), 0.0)
for o in sc.objects:
    if o.type != 'MESH': continue
    if o in glasses: o.hide_render = True
    else: setmat(o, white if o in screens else black)
c.samples = 24; c.use_adaptive_sampling = False; c.use_denoising = False; c.max_bounces = 0
sc.render.filepath = f'{d}/mask_{W}.exr'
bpy.ops.render.render(write_still=True)
print('DONE')
