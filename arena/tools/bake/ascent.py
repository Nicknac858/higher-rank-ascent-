"""Model the Ascent, Higher Rank's championship trophy (Blender), and trace how its parts shade each other.

usage: python ascent.py <out.b64.txt|-> [preview.png]      (python with `pip install bpy numpy`)
Four angular arms of dark metal, bladed with opal, hold three crystal chevrons (the Higher Rank mark in the
round: from every side you see it pointing up) climbing a spire. One quarter is stored; the page turns it four
times. The page's axes and metres: y up, front is +z.
Every vertex carries: how open it is, how much crystal light reaches it, whether it is a cut edge, and which
floating tier it belongs to (0 stands still, 1..3 the chevrons, 4 the spire).
"""
import base64, json, struct, sys, math
import bpy, bmesh, mathutils, numpy as np
OUT = sys.argv[1]; PREV = sys.argv[2] if len(sys.argv) > 2 else None
N, TAU = 4, math.tau
V = lambda *a: np.array(a, float)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
bucket = {'steel': [], 'opal': [], 'glow': [], 'body': [], 'spire': [], 'float': []}
unit = lambda v: v / np.linalg.norm(v)

def finish(kind, bm, bevel, seg, angle, tier):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(kind); bm.to_mesh(me); bm.free()
    for k in range(2): me.materials.append(bpy.data.materials.new(f'm{k}'))
    ob = bpy.data.objects.new(kind, me); sc.collection.objects.link(ob)
    smooth = kind in ('steel', 'body')
    for p in me.polygons: p.use_smooth = smooth
    if bevel:
        b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle); b.use_clamp_overlap = True; b.material = 1
        b.harden_normals = smooth
        if smooth: b.miter_outer = 'MITER_ARC'
    bucket[kind].append((ob, tier)); return ob
def solid(kind, rings, bevel=0.01, seg=2, angle=22, closed=False, tier=0):
    bm = bmesh.new(); vs = [[bm.verts.new(p) for p in r] for r in rings]; n, m = len(rings[0]), len(rings)
    for a in range(m if closed else m - 1):
        b = (a + 1) % m
        for k in range(n): bm.faces.new((vs[a][k], vs[a][(k + 1) % n], vs[b][(k + 1) % n], vs[b][k]))
    if not closed: bm.faces.new(vs[0]); bm.faces.new(vs[-1][::-1])
    return finish(kind, bm, bevel, seg, angle, tier)
def hull(kind, pts, bevel=0.007, tier=0):
    bm = bmesh.new()
    for p in pts: bm.verts.new(p)
    r = bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.dissolve_limit(bm, angle_limit=.02, verts=bm.verts, edges=bm.edges)
    return finish(kind, bm, bevel, 1, 6, tier)

# ---------- the base: three eight-sided steps
c8 = math.cos(math.pi / 8)
def octa(levels, bevel): return solid('body', [[V(r * math.sin((i + .5) / 8 * TAU), y, r * math.cos((i + .5) / 8 * TAU)) for i in range(8)] for r, y in levels], bevel=bevel, seg=3, angle=12)
octa([(1.13, 0), (1.13, .055), (1.09, .085), (.985, .40), (.90, .40)], .011)
octa([(.93, .395), (.93, .435), (.90, .455), (.79, .66), (.70, .66)], .010)
octa([(.70, .655), (.70, .70), (.665, .72), (.60, .80), (.52, .80)], .009)
octa([(.50, .795), (.50, .835), (.42, .865), (.30, .865)], .008)
STEP1, STEP2, STEP3 = ((1.09, .085), (.985, .40)), ((.90, .455), (.79, .66)), ((.665, .72), (.60, .80))
def slope(ang, step):
    (r0, y0), (r1, y1) = step; d, t = V(math.sin(ang), 0, math.cos(ang)), V(math.cos(ang), 0, -math.sin(ang))
    a, b = d * r0 * c8 + V(0, y0, 0), d * r1 * c8 + V(0, y1, 0); up = b - a; L = np.linalg.norm(up); n = unit(np.cross(t, up)); n = n if n @ d > 0 else -n
    return lambda u, v, l=0.0: a + up * v + t * u + n * l
def tile(kind, f, poly, lo, hi, bevel=.006, taper=1.0):
    c = np.mean(poly, 0); return solid(kind, [[f(*q, lo) for q in poly], [f(*(c + (np.array(q) - c) * taper), hi) for q in poly]], bevel=bevel, seg=1 if kind != 'steel' else 2, angle=10)
def frame(f, poly, grow, h):  # a raised rim round an inlay
    c = np.mean(poly, 0); g = lambda q, k: tuple(c + (np.array(q) - c) * k)
    solid('steel', [[f(*g(q, k), l) for k, l in ((grow, -.01), (grow, h * .7), (1 + (grow - 1) * .65, h), (1.0, h), (.97, h * .4), (.97, -.01))] for q in poly], bevel=.004, closed=True, angle=16)
for s in (-1, 1):  # the two half sides shared with the neighbours are whole here at +45 only
    pass
F1, F2 = slope(math.pi / 4, STEP1), slope(math.pi / 4, STEP2)
def inlay(f, poly, h=.030): tile('opal', f, poly, -.02, h * .85, .008, .84); frame(f, poly, 1.17, h)
inlay(F1, [(-.27, .18), (-.05, .18), (-.05, .60), (-.15, .84), (-.27, .84)]); inlay(F1, [(.27, .18), (.27, .84), (.15, .84), (.05, .60), (.05, .18)])
inlay(F2, [(-.20, .16), (.20, .16), (.13, .84), (-.13, .84)])
# front: the plate, and the mark in light above it
G1, G2 = slope(0, STEP1), slope(0, STEP2)
PL = [(-.335, .10), (.335, .10), (.285, .90), (-.285, .90)]
tile('steel', G1, PL, -.01, .026, .006, .985)
for x, y in ((-.292, .20), (.292, .20), (-.254, .80), (.254, .80)):
    solid('steel', [[G1(x + r * math.cos(a), y + r * math.sin(a) / .33, l) for a in np.arange(8) / 8 * TAU] for r, l in ((.014, .02), (.014, .031), (.007, .036))], bevel=.002, seg=1, angle=30)
def chevron2(f, y, w, h, th, lo, hi, kind='glow'):
    for s in (-1, 1): solid(kind, [[f(s * x, yy, l) for x, yy in ((.004, y), (w, y - h), (w, y - h + th), (.004, y + th))] for l in (lo, hi)], bevel=.003, seg=1, angle=20)
mark = [(-.24, .10), (.24, .10), (.24, .52), (0, 1.02), (-.24, .52)]
tile('steel', G2, mark, -.02, .034, .010, .93)
chevron2(G2, .60, .135, .30, .20, .02, .048); chevron2(G2, .32, .135, .30, .20, .02, .048)
# lit lines running from the mark and the plate round to the corners
def line(f, pts, w, lo=-.004, hi=.010):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        d = V(x1 - x0, (y1 - y0) * .33, 0); d = unit(d); nx, ny = -d[1] * w, d[0] * w / .33; ex, ey = d[0] * w * .5, d[1] * w * .5 / .33
        solid('glow', [[f(x0 - nx - ex, y0 - ny - ey, l), f(x1 - nx + ex, y1 - ny + ey, l), f(x1 + nx + ex, y1 + ny + ey, l), f(x0 + nx - ex, y0 + ny - ey, l)] for l in (lo, hi)], bevel=0)
for s in (-1, 1): line(G2, [(s * .275, .22), (s * .305, .22), (s * .305, .62), (s * .27, .80)], .0075); line(G1, [(s * .365, .14), (s * .40, .14), (s * .365, .72), (s * .335, .95)], .0075)

# ---------- the arms, on the corners
A = math.pi / 4; er, et = V(math.sin(A), 0, math.cos(A)), V(math.cos(A), 0, -math.sin(A))
Q = lambda r, y, t=0.0: er * r + V(0, y, 0) + et * t
SEC = [(-.5, -.28), (-.3, -.5), (.3, -.5), (.5, -.28), (.5, .16), (.24, .5), (-.24, .5), (-.5, .16)]
def sweep(kind, st, bevel=.009, sec=SEC, off=0.0, tier=0):
    p = [V(s[0], s[1]) for s in st]; rings = []
    for k, s in enumerate(st):
        d0 = unit(p[k] - p[k - 1]) if k else unit(p[1] - p[0]); d1 = unit(p[k + 1] - p[k]) if k + 1 < len(p) else d0
        d = unit(d0 + d1); n = V(d[1], -d[0]); n = n if n[0] > 0 or abs(n[0]) < 1e-9 else -n; m = 1 / max(.6, d @ d1)
        rings.append([Q(p[k][0] + n[0] * (b * s[3] + off) * m, p[k][1] + n[1] * (b * s[3] + off) * m, a * s[2]) for a, b in sec])
    return solid(kind, rings, bevel=bevel, seg=3, angle=18, tier=tier)
ARM = [(.40, .74, .38, .32), (.50, 1.06, .33, .28), (.86, 1.50, .28, .24), (1.13, 1.78, .25, .21), (1.24, 2.34, .17, .14), (1.225, 2.54, .08, .07)]
sweep('steel', ARM)
# armour over the elbow: two overlapping plates with light between
sweep('steel', [(.55, 1.13, .20, .07), (.88, 1.53, .19, .075), (1.10, 1.76, .15, .05)], off=.135, bevel=.006)
sweep('steel', [(1.05, 1.66, .16, .055), (1.165, 1.81, .16, .06), (1.225, 2.14, .10, .035)], off=.125, bevel=.005)
sweep('glow', [(.60, 1.19, .11, .03), (.88, 1.53, .11, .03), (1.13, 1.78, .10, .03), (1.20, 2.10, .07, .02)], off=.10, bevel=0)
for s in (-1, 1):  # a lit seam down each flank
    fl = [(s * .505, -.05), (s * .525, -.05), (s * .525, .03), (s * .505, .03)]; sweep('glow', ARM[1:5], sec=fl, bevel=0)
# feet that clamp the arm to the base
hull('steel', [Q(r, y, t) for r, y, w in ((.30, .84, .25), (.74, .70, .25), (.66, .98, .17), (.34, 1.06, .17)) for t in (-w, w)], .012)
hull('opal', [Q(r, y, t) for r, y, w in ((.735, .76, .075), (.765, .76, .045), (.675, 1.00, .055), (.70, .985, .03)) for t in (-w, w)], .006)

def shard(a, b, w, d, belt=(.30, .46), kind='opal', side=None, bevel=.007, tier=0):
    """a long crystal: two points, a belt that sits higher on one side than the other"""
    a, b = np.array(a), np.array(b); ax = b - a; side = unit(np.cross(et, ax)) if side is None else side; side = unit(side - ax * (side @ ax) / (ax @ ax)); n = unit(np.cross(ax, side))
    m = (belt[0] + belt[1]) / 2; return hull(kind, [a, b, a + ax * belt[0] + side * w, a + ax * belt[1] - side * w, a + ax * m + n * d, a + ax * m - n * d], bevel, tier)
# blades: one crowning each arm, three swept back along its spine, two rising inside
shard(Q(1.285, 2.04), Q(1.10, 3.36), .185, .115, (.38, .24)); shard(Q(1.31, 1.88), Q(1.56, 2.84), .135, .085, (.40, .28)); shard(Q(1.13, 1.52), Q(1.60, 2.26), .13, .08, (.42, .30)); shard(Q(.80, 1.16), Q(1.31, 1.72), .115, .075, (.44, .32))
shard(Q(.34, .80), Q(.50, 1.86), .115, .085, (.36, .50)); shard(Q(.50, 1.08), Q(.84, 1.86), .08, .06, (.36, .50))

# ---------- the mark in the round: three chevrons on each side, each smaller and higher than the last
def chevron(tier, ap, peak, drop, H, th, X, lean):
    def pt(x, h, l): y = peak - drop * abs(x) / X + h; return V(x, y, ap - lean * (y - peak) + l)
    def bar(kind, sec, bev, cut=.55, seg=2): return solid(kind, [[pt(sx * (X + (h + H * .5) * cut * (sx != 0)), h, l) for h, l in sec] for sx in (-1, 0, 1)], bevel=bev, seg=seg, angle=8, tier=tier)
    bar('opal', [(-.5 * H, -.35 * th), (-.36 * H, .42 * th), (.10 * H, .62 * th), (.5 * H, .05 * th), (.34 * H, -.55 * th), (-.2 * H, -.6 * th)], .009, seg=1)
    h0 = -.5 * H; bar('steel', [(h0 - .062, -.42 * th), (h0 - .052, .30 * th), (h0 - .012, .46 * th), (h0 - .004, .36 * th), (h0 - .004, -.45 * th)], .006)
    bar('glow', [(-.30 * H, -.78 * th), (-.30 * H, -.68 * th), (.12 * H, -.68 * th), (.12 * H, -.78 * th)], 0, cut=0)
chevron(1, .72, 2.58, .60, .40, .19, .60, .22); chevron(2, .54, 3.13, .47, .33, .16, .455, .22); chevron(3, .375, 3.59, .335, .265, .13, .315, .22)
# the spire they climb: six-sided, narrow at the foot, widest at the heart
def six(r, y, o=0): return [V(r * math.sin((k + o) / 6 * TAU), y, r * math.cos((k + o) / 6 * TAU)) for k in range(6)]
hull('spire', [V(0, 1.56, 0), V(0, 4.42, 0), *six(.265, 2.40), *six(.31, 2.74), *six(.225, 3.46, .5)], .012, 4)
hull('float', [V(0, -.5, 0), V(0, .5, 0), *[V(.17 * math.sin(k / 4 * TAU), -.06 + .08 * (k % 2), .17 * math.cos(k / 4 * TAU)) for k in range(4)]], .012)

# ---------- read the finished meshes
dg = bpy.context.evaluated_depsgraph_get()
def flat(items):
    P, Nn, E, T = [], [], [], []
    for ob, tier in items:
        me = ob.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); nt = len(me.loop_triangles)
        co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); cn = np.zeros(len(me.loops) * 3); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
        lt = np.zeros(nt * 3, int); me.loop_triangles.foreach_get('loops', lt); lv = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); mi = np.zeros(nt, int); me.loop_triangles.foreach_get('material_index', mi)
        P.append(co[lv[lt]]); Nn.append(cn[lt]); E.append(np.repeat(mi, 3)); T.append(np.full(nt * 3, tier)); ob.to_mesh_clear()
    return [np.concatenate(a) for a in (P, Nn, E, T)]
parts = {k: flat(v) for k, v in bucket.items()}
for ob in list(sc.objects): bpy.data.objects.remove(ob)
def turn(P, k): a = k / N * TAU; c, s = math.cos(a), math.sin(a); return P @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
def mesh(name, P, Nn, mat):
    n = len(P); me = bpy.data.meshes.new(name); me.vertices.add(n); me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.loops.add(n); me.loops.foreach_set('vertex_index', np.arange(n, dtype=np.int32)); me.polygons.add(n // 3); me.polygons.foreach_set('loop_start', np.arange(0, n, 3, dtype=np.int32))
    me.update(calc_edges=True); me.normals_split_custom_set(Nn.tolist()); me.materials.append(mat); ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob
def mat(rgb, rough=.5, metal=0, emit=0):
    m = bpy.data.materials.new('x'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit; return m
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background']
if PREV:
    M = {'steel': mat((.16, .16, .19), .28, 1), 'body': mat((.12, .12, .15), .3, 1), 'opal': mat((.62, .55, .95), .2, 0, .35), 'spire': mat((.95, .62, .75), .2, 0, .4), 'glow': mat((.35, .5, 1), .5, 0, 3), 'float': mat((.6, .6, 1), .3)}
    for q in ('steel', 'opal', 'glow'):
        for k in range(N): mesh(f'{q}{k}', turn(parts[q][0], k), turn(parts[q][1], k), M[q])
    for q in ('body', 'spire'): mesh(q, *parts[q][:2], M[q])
    bg.inputs[0].default_value = (.05, .055, .09, 1); bg.inputs[1].default_value = 1
    def look(at, to): f = (mathutils.Vector(at) - mathutils.Vector(to)).normalized(); r = mathutils.Vector((0, 1, 0)).cross(f).normalized(); return mathutils.Matrix((r, f.cross(r), f)).transposed().to_euler()
    for at, size, rgb, k in (((-5, 6, 5), 3, (1, 1, 1), 700), ((5, 3, 4), 3, (.6, .75, 1), 350), ((4, 5, -5), 2, (.5, .7, 1), 700), ((-5, 3, -4), 2, (1, .4, .9), 500)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = k; l.size = size; l.color = rgb; o = bpy.data.objects.new('l', l); o.location = at; o.rotation_euler = look(at, (0, 2, 0)); sc.collection.objects.link(o)
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.lens = 60; sc.cycles.samples = 20; sc.render.resolution_x, sc.render.resolution_y = 700, 900; sc.view_settings.view_transform = 'Standard'
    for k, (at, to) in enumerate([((0, 2.5, 9.6), (0, 2.15, 0)), ((5.2, 3.6, 8.0), (0, 2.15, 0)), ((0, 1.2, 4.6), (0, .75, 0))]): co.location = at; co.rotation_euler = look(at, to); sc.render.filepath = f'{PREV}{k}.png'; bpy.ops.render.render(write_still=True)
    if OUT == '-': print({k: len(v[0]) // 3 for k, v in parts.items()}); sys.exit()
    for ob in list(sc.objects): bpy.data.objects.remove(ob)
bg.inputs[0].default_value = (0, 0, 0, 1); sc.world.light_settings.distance = .5
W, L = mat((.6, .6, .6), 1), mat((1, 1, 1), 1, 0, 1.0); obs = {}
for q in ('steel', 'opal', 'glow'):
    for k in range(N): o = mesh(f'{q}{k}', turn(parts[q][0], k), turn(parts[q][1], k), W if q == 'steel' else L); obs.setdefault(q, o)
for q in ('body', 'spire'): obs[q] = mesh(q, *parts[q][:2], W if q == 'body' else L)
vl = sc.view_layers[0]
def bake(ob, kind, samples, **kw):
    ca = ob.data.color_attributes.new(kind, 'FLOAT_COLOR', 'CORNER'); ob.data.color_attributes.active_color = ca; vl.update()
    for o in vl.objects: o.select_set(o == ob, view_layer=vl)
    vl.objects.active = ob; sc.cycles.samples = samples
    with bpy.context.temp_override(scene=sc, view_layer=vl, object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]): bpy.ops.object.bake(type=kind, target='VERTEX_COLORS', **kw)
    c = np.zeros(len(ob.data.loops) * 4, np.float32); ca.data.foreach_get('color', c); return c.reshape(-1, 4)[:, 0]
def share(P, Nn, x): key = np.round(np.concatenate([P * 4000, Nn * 6], 1)).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); return (np.bincount(inv, x) / np.bincount(inv))[inv]
blob, head = [], {'tips': [Q(1.10, 3.36).tolist(), Q(1.56, 2.84).tolist(), Q(1.60, 2.26).tolist()], 'plate': [G1(0, .5, .0268).tolist(), (G1(1, .5) - G1(0, .5)).tolist(), (G1(0, 1) - G1(0, 0)).tolist()], 'parts': {}}
for q, (P, Nn, E, T) in parts.items():
    ao = share(P, Nn, bake(obs[q], 'AO', 128)) if q in obs and q != 'glow' else np.ones(len(P))
    li = share(P, Nn, bake(obs[q], 'DIFFUSE', 128, pass_filter={'DIRECT', 'INDIRECT'})) if q in ('steel', 'body') else np.zeros(len(P))
    pi = np.round(P / 5 * 32767).astype(np.int16); ni = np.round(Nn / np.linalg.norm(Nn, axis=1, keepdims=True).clip(1e-6) * 32767).astype(np.int16)
    ci = np.stack([np.clip(ao * 255, 0, 255), np.clip(li * 160, 0, 255), E * 255, T], 1).astype(np.uint8)
    rec = np.concatenate([pi.view(np.uint8).reshape(-1, 6), ni.view(np.uint8).reshape(-1, 6), ci], 1)
    k2 = np.concatenate([np.round(P * 20000), np.round(Nn * 300), E[:, None], T[:, None]], 1).astype(np.int64); _, first, inv = np.unique(k2, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order)); idx = rank[inv]; rec = rec[first[order]]
    t = idx.reshape(-1, 3); idx = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].ravel().astype(np.uint16); assert len(rec) < 65536
    head['parts'][q] = [len(rec), len(idx)]; blob += [rec[:, :6].tobytes(), rec[:, 6:12].tobytes(), rec[:, 12:].tobytes(), idx.tobytes()]
    print(q, 'verts', len(rec), 'tris', len(idx) // 3, 'open %.2f..%.2f' % (ao.min(), ao.max()), 'light %.2f..%.2f' % (li.min(), li.max()), flush=True)
h = json.dumps(head).encode(); raw = struct.pack('<I', len(h)) + h + b''.join(blob); open(OUT, 'w').write(base64.b64encode(raw).decode()); print('bytes', len(raw))
