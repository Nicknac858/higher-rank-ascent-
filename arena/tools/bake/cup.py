"""Model the championship cup (Blender): bevelled chrome, a cut stone, a marble block; trace how the parts shade
each other and how the stone's blue light falls on the chrome.

usage: python cup.py <out.b64.txt> [preview.png]      (python with `pip install bpy numpy`)
One sixth of the cup is stored and turned six times by the page. Axes and sizes are the page's (y up, metres).
"""
import base64, json, struct, sys, math
import bpy, bmesh, numpy as np
OUT = sys.argv[1]
N, LIFT, TAU = 6, 0.16, math.tau
Y0, Y1, HORN = 1.02 + LIFT, 3.3 + LIFT, 0.66
PROF = [[-0.1, 0.33], [0, 0.3], [0.1, 0.215], [0.22, 0.25], [0.42, 0.45], [0.62, 0.7], [0.82, 0.93], [1.0, 1.06], [1.1, 1.12]]
V = lambda *a: np.array(a, float)

def r_at(t):
    i = 1
    while i < len(PROF) - 3 and t > PROF[i + 1][0]: i += 1
    p0, p1, p2, p3 = PROF[i - 1:i + 3]
    h = p2[0] - p1[0]; u = (t - p1[0]) / h
    m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * h; m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * h
    return (2*u**3 - 3*u*u + 1)*p1[1] + (u**3 - 2*u*u + u)*m1 + (3*u*u - 2*u**3)*p2[1] + (u**3 - u*u)*m2
y_at = lambda t: Y0 + t * (Y1 - Y0)
ang = lambda i: (i + 0.5) / N * TAU
def vert(i, t, k=1.0): r = r_at(t) * k; return V(r * math.sin(ang(i)), y_at(t), r * math.cos(ang(i)))
def fnorm(i): a = (i + 1) / N * TAU; return V(math.sin(a), 0, math.cos(a))
def face(i, s, t, lift=0.0, k=1.0): return vert(i, t, k) * (1 - s) + vert(i + 1, t, k) * s + fnorm(i) * lift
def shield(i, s, y, lift):
    t = 1 + y / (Y1 - Y0)
    if t <= 1: return face(i, s, t, lift)
    out = (r_at(1) - r_at(0.94)) / (0.06 * (Y1 - Y0))
    return face(i, s, 1, lift + y * out * 0.8) + V(0, y, 0)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def solid(name, rings, closed_path=False, bevel=0.0, seg=2, smooth=28, caps=True):
    """rings: list of loops of points (same count). Skinned, capped, bevelled."""
    bm = bmesh.new(); vs = [[bm.verts.new(p) for p in r] for r in rings]; n = len(rings[0]); m = len(rings)
    for a in range(m if closed_path else m - 1):
        b = (a + 1) % m
        for k in range(n): bm.faces.new((vs[a][k], vs[a][(k + 1) % n], vs[b][(k + 1) % n], vs[b][k]))
    if caps and not closed_path: bm.faces.new(vs[0]); bm.faces.new(vs[-1][::-1])
    return finish(name, bm, bevel, seg, smooth)
def finish(name, bm, bevel, seg, smooth):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = True
    if bevel:
        b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(smooth)
        b.harden_normals = True; b.use_clamp_overlap = True; b.miter_outer = 'MITER_ARC'
    return ob

chrome, stone, marble, metal = [], [], [], []
SH = [(0.5, 0.42), (0.84, 0.17), (0.8, -0.2), (0.5, -0.56), (0.2, -0.2), (0.16, 0.17)]
cx, cy = 0.5, -0.06
grow = lambda q, k: (cx + (q[0] - cx) * k, cy + (q[1] - cy) * k)

SL = (r_at(1) - r_at(0.95)) / (0.05 * (Y1 - Y0))
# ---- blades: a flat spine, hollow-ground sides, thin edges, sweeping up into the horns
def blade(i):
    er = V(math.sin(ang(i)), 0, math.cos(ang(i))); et = V(math.cos(ang(i)), 0, -math.sin(ang(i)))
    def ring(C, w, p):
        half = [(0.13 * w, p)]
        for u in (0.3, 0.55, 0.8): half.append((w * (0.13 + 0.37 * u), 0.014 + (p - 0.014) * (1 - u) ** 1.9))
        half += [(0.5 * w, 0.010), (0.5 * w, -0.012), (0.24 * w, -0.05)]
        pts = half + [(-a, b) for a, b in half[::-1]]
        return [C + et * a + er * b for a, b in pts]
    R, L = [], 26
    for k in range(L + 1):
        t = -0.03 + k / L * 1.03; w = max(0, t)
        R.append(ring(vert(i, t), 0.105 + 0.175 * w * w, 0.065 + 0.17 * w * w))
    top = vert(i, 1); HL = 12
    for k in range(1, HL + 1):
        u = k / HL * 0.985
        # leaves the rim in the direction the blade was already going, straightens, then flares to a point
        C = top + er * (SL * HORN * (u - 1.35 * u * u + 0.72 * u ** 3) + 0.1 * u ** 3) + V(0, u * HORN, 0)
        f = (1 - u ** 1.35) ** 0.95
        R.append(ring(C, 0.28 * f, 0.235 * f))
    return R, top + er * (SL * HORN * 0.37 + 0.1) + V(0, HORN, 0)
R, tip = blade(0)
chrome.append(solid('blade', R, bevel=0.012, seg=3, smooth=32))

# ---- the shield: a stepped frame round a pane
sec = [(1.07, -0.05), (1.09, 0.02), (1.075, 0.085), (1.02, 0.135), (0.955, 0.135), (0.93, 0.10), (0.885, 0.095), (0.85, 0.03), (0.85, -0.05)]
chrome.append(solid('frame', [[shield(0, *grow(q, k), l) for k, l in sec] for q in SH], closed_path=True, bevel=0.011, smooth=20))

# ---- chevrons and the crossed bands: flat-topped bars with a groove down the middle
def bar(name, path, segs, bw, h, lift=0.0, bev=0.008):
    sec = [(-0.5, -0.06), (-0.5, h * 0.45), (-0.3, h), (0.3, h), (0.5, h * 0.45), (0.5, -0.06)]
    rings = []
    for k in range(segs + 1):
        s, t = path(k / segs)
        rings.append([face(0, s, t + a * bw, lift + b) for a, b in sec])
    chrome.append(solid(name, rings, bevel=bev, smooth=24))
DIP = 0.1
CH = [0.36, 0.52, 0.68]
for j, tk in enumerate(CH): bar(f'chev{j}', lambda u: (0.02 + 0.96 * u, tk - DIP + 2 * DIP * abs(2 * u - 1)), 8, 0.074, 0.062)
bar('x0', lambda u: (0.03 + 0.94 * u, 0.02 + 0.26 * u), 10, 0.05, 0.04)
bar('x1', lambda u: (0.97 - 0.94 * u, 0.02 + 0.26 * u), 10, 0.05, 0.04, 0.012)
# the rim, and the frame round the crown's table
chrome.append(solid('rim', [[face(0, s, 1 + a, b) for a, b in ((-0.02, -0.06), (-0.02, 0.03), (-0.008, 0.045), (0.012, 0.045), (0.022, 0.03), (0.022, -0.06))] for s in np.linspace(0.02, 0.98, 5)], bevel=0.005))
capR, capY = 0.6, Y1 + 0.2
def capp(i, r, y): return V(r * math.sin(ang(i)), y, r * math.cos(ang(i)))
chrome.append(solid('table', [[capp(i, capR + a, capY + b) for a, b in ((0.05, -0.05), (0.05, -0.005), (0.025, 0.03), (-0.02, 0.03), (-0.05, 0.0), (-0.05, -0.05))] for i in (0, 1)], bevel=0.005))

# ---- the stone: between the bands every half face is cut into low pyramids
CS = 0.955
bm = bmesh.new()
def tri(a, b, c, inside=V(0, 0, 0)):
    n = np.cross(b - a, c - a); m = (a + b + c) / 3
    if np.dot(n, m - V(0, m[1], 0) if inside is None else m - inside) < 0: b, c = c, b
    bm.faces.new([bm.verts.new(p) for p in (a, b, c)])
rows = [(-0.03, 0.0), (0.09, 0.02), (0.2, 0.06), (0.36, DIP), (0.52, DIP), (0.68, DIP), (0.86, 0.06), (1.0, 0.0)]
T = lambda k, s: rows[k][0] - rows[k][1] + 2 * rows[k][1] * abs(2 * s - 1)
ridge = lambda t: 0.012 + 0.05 * max(0, min(1, t))
def P(k, s): t = T(k, s); return face(0, s, t, ridge(t) * (1 - abs(2 * s - 1)), CS)
for k in range(len(rows) - 1):
    for s0, s1 in ((0.0, 0.5), (0.5, 1.0)):
        a, b, c, d = P(k, s0), P(k, s1), P(k + 1, s1), P(k + 1, s0)
        tm = (T(k, (s0 + s1) / 2) + T(k + 1, (s0 + s1) / 2)) / 2
        o = (a + b + c + d) / 4 + fnorm(0) * (0.012 + 0.036 * max(0, tm)); ins = V(0, y_at(tm), 0)
        for p, q in ((a, b), (b, c), (c, d), (d, a)): tri(p, q, o, ins)
top0, top1, c0, c1 = vert(0, 1, CS), vert(1, 1, CS), capp(0, capR, capY), capp(1, capR, capY); apex = V(0, capY + 0.07, 0); ins = V(0, Y1 - 0.5, 0)
mid = (top0 + top1 + c0 + c1) / 4 + V(0, 0.03, 0)
for p, q in ((top0, top1), (top1, c1), (c1, c0), (c0, top0)): tri(p, q, mid, ins)
m2 = (c0 + c1) / 2 * V(0.55, 1, 0.55) + V(0, 0.045, 0)
for p, q in ((c0, c1), (c1, apex), (apex, c0)): tri(p, q, m2, ins)
stone.append(finish('stone', bm, 0.0, 1, 1))
# the pane in the shield: a brilliant, eighteen facets round a small table
bm = bmesh.new()
o6 = [shield(0, *grow(q, 0.875), 0.055) for q in SH]
i6 = [shield(0, *grow(((SH[k][0] + SH[(k + 1) % 6][0]) / 2, (SH[k][1] + SH[(k + 1) % 6][1]) / 2), 0.5), 0.15) for k in range(6)]
ce = shield(0, cx, cy, 0.165); ins = shield(0, cx, cy, -0.8)
for k in range(6):
    tri(o6[k], o6[(k + 1) % 6], i6[k], ins); tri(i6[k], i6[k - 1], o6[k], ins); tri(i6[k], i6[(k + 1) % 6], ce, ins)
stone.append(finish('pane', bm, 0.0, 1, 1))
for ob in stone:
    for p in ob.data.polygons: p.use_smooth = False

# ---- the base: chrome foot, marble block, chrome cap, turned stem
a8 = lambda i: (i + 0.5) / 8 * TAU
def oct_(name, levels, bev, seg=2): return solid(name, [[V(r * math.sin(a8(i)), y, r * math.cos(a8(i))) for i in range(8)] for r, y in levels], bevel=bev, seg=seg, smooth=12)
TOP = 0.6 + LIFT
metal.append(oct_('foot', [(1.075, 0.0), (1.075, 0.04), (1.02, 0.085), (0.9, 0.085)], 0.010))
marble.append(oct_('block', [(0.995, 0.08), (0.985, 0.17), (0.845, TOP)], 0.012, 3))
metal.append(oct_('cap', [(0.78, TOP - 0.004), (0.89, TOP - 0.004), (0.89, TOP + 0.04), (0.78, TOP + 0.075), (0.74, TOP + 0.092), (0.3, TOP + 0.092)], 0.008))
prof = [(0.68, .985), (0.708, .99), (0.72, 1.004), (0.722, 1.02), (0.712, 1.034), (0.69, 1.042), (0.62, 1.052), (0.55, 1.066), (0.49, 1.086), (0.44, 1.114), (0.405, 1.14), (0.385, 1.156), (0.392, 1.166), (0.408, 1.178), (0.412, 1.19), (0.404, 1.202), (0.386, 1.212), (0.36, 1.217), (0.345, 1.228), (0.336, 1.25), (0.33, 1.275), (0.2, 1.275)]
M = 96
metal.append(solid('stem', [[V(r * math.sin(k / M * TAU), y, r * math.cos(k / M * TAU)) for k in range(M)] for r, y in prof]))

# ---- bake the modifiers in, then trace the light with the whole cup standing there
dg = bpy.context.evaluated_depsgraph_get()
def flat(objs):
    Ps, Ns = [], []
    for ob in objs:
        me = ob.evaluated_get(dg).to_mesh(); me.calc_loop_triangles()
        co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        cn = np.zeros(len(me.loops) * 3); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
        lt = np.zeros(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('loops', lt)
        lv = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lv)
        Ps.append(co[lv[lt]]); Ns.append(cn[lt]); ob.to_mesh_clear()
    return np.concatenate(Ps), np.concatenate(Ns)
parts = {'chrome': flat(chrome), 'stone': flat(stone), 'marble': flat(marble), 'metal': flat(metal)}
for ob in list(sc.objects): bpy.data.objects.remove(ob)
def turn(P, k): a = k / N * TAU; c, s = math.cos(a), math.sin(a); return P @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
def mesh(name, P, Nn, mat):
    n = len(P); me = bpy.data.meshes.new(name)
    me.vertices.add(n); me.vertices.foreach_set('co', P.astype(np.float32).ravel())
    me.loops.add(n); me.loops.foreach_set('vertex_index', np.arange(n, dtype=np.int32))
    me.polygons.add(n // 3); me.polygons.foreach_set('loop_start', np.arange(0, n, 3, dtype=np.int32))
    me.update(calc_edges=True); me.normals_split_custom_set(Nn.tolist()); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob
def emit(rgb, k):
    m = bpy.data.materials.new('e'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*rgb, 1); e.inputs[1].default_value = k
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0]); return m
def white():
    m = bpy.data.materials.new('w'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.6, .6, .6, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1; return m
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 0.55
glow, W = emit((1, 1, 1), 1.0), white()
obs = {'chrome0': mesh('chrome0', *parts['chrome'], W), 'stone0': mesh('stone0', *parts['stone'], glow), 'marble': mesh('marble', *parts['marble'], W), 'metal': mesh('metal', *parts['metal'], W)}
for k in range(1, N):
    for q, m in (('chrome', W), ('stone', glow)): mesh(f'{q}{k}', turn(parts[q][0], k), turn(parts[q][1], k), m)
vl = sc.view_layers[0]
def bake(ob, kind, samples, **kw):
    ca = ob.data.color_attributes.new(kind, 'FLOAT_COLOR', 'CORNER'); ob.data.color_attributes.active_color = ca
    vl.update()
    for o in vl.objects: o.select_set(o == ob, view_layer=vl)
    vl.objects.active = ob; sc.cycles.samples = samples
    with bpy.context.temp_override(scene=sc, view_layer=vl, object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        bpy.ops.object.bake(type=kind, target='VERTEX_COLORS', **kw)
    c = np.zeros(len(ob.data.loops) * 4, np.float32); ca.data.foreach_get('color', c); return c.reshape(-1, 4)[:, 0]
def share(P, Nn, x):
    key = np.round(np.concatenate([P * 4000, Nn * 6], 1)).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    return (np.bincount(inv, x) / np.bincount(inv))[inv]
blob, head = [], {'tip': tip.tolist(), 'parts': {}}
for q in ('chrome', 'stone', 'marble', 'metal'):
    P_, N_ = parts[q]; ob = obs[q + '0'] if q in ('chrome', 'stone') else obs[q]
    ao = share(P_, N_, bake(ob, 'AO', 160))
    bl = share(P_, N_, bake(ob, 'DIFFUSE', 128, pass_filter={'DIRECT', 'INDIRECT'})) if q != 'stone' else np.zeros(len(P_))
    pi = np.round(P_ / 5 * 32767).astype(np.int16); ni = np.round(N_ / np.linalg.norm(N_, axis=1, keepdims=True).clip(1e-6) * 32767).astype(np.int16)
    ci = np.stack([np.clip(ao * 255, 0, 255), np.clip(bl * 255, 0, 255)], 1).astype(np.uint8)
    rec = np.concatenate([pi.view(np.uint8).reshape(-1, 6), ni.view(np.uint8).reshape(-1, 6), ci], 1)
    # weld corners that match on everything
    k2 = np.concatenate([np.round(P_ * 20000), np.round(N_ * 300)], 1).astype(np.int64)
    _, first, inv = np.unique(k2, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order))
    idx = rank[inv]; rec = rec[first[order]]
    t = idx.reshape(-1, 3); idx = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].ravel().astype(np.uint16)
    assert len(rec) < 65536
    head['parts'][q] = [len(rec), len(idx)]
    blob += [rec[:, :6].tobytes(), rec[:, 6:12].tobytes(), rec[:, 12:].tobytes(), idx.tobytes()]
    print(q, 'verts', len(rec), 'tris', len(idx) // 3, 'ao %.2f..%.2f' % (ao.min(), ao.max()), 'blue %.2f..%.2f' % (bl.min(), bl.max()), flush=True)
h = json.dumps(head).encode(); raw = struct.pack('<I', len(h)) + h + b''.join(blob)
open(OUT, 'w').write(base64.b64encode(raw).decode()); print('bytes', len(raw))
