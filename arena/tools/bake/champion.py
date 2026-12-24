"""Sculpt the Higher Rank champion (an original character) and light him in Blender.

usage: python champion.py <out.b64.txt> [preview.png]     (python with `pip install bpy numpy scipy scikit-image fast-simplification`)
Every piece is a distance field turned into a mesh; Cycles then traces the studio light on him and stores it per vertex.
Metres, y up, he faces +z. Arms are modelled raised, holding the cup's base at y = 2.0; a few bones let the page lower them.
"""
import base64, json, struct, sys, math, time
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification
OUT = sys.argv[1]; PREV = sys.argv[2] if len(sys.argv) > 2 else None
A = lambda *a: np.array(a, np.float32)
F = np.float32

# ---------- distance fields: every function takes points (..., 3)
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def U(k, *f):
    def g(P):
        d = f[0](P)
        for q in f[1:]: d = smin(d, q(P), k)
        return d
    return g
def cone(a, b, r1, r2):
    a, b = A(*a), A(*b); ba = b - a; L = float(ba @ ba)
    def g(P): h = np.clip(((P - a) @ ba) / L, 0, 1); return np.linalg.norm(P - a - h[..., None] * ba, axis=-1) - (r1 + (r2 - r1) * h)
    return g
def ell(c, r, R=None):
    c, r = A(*c), A(*r)
    def g(P):
        q = P - c
        if R is not None: q = q @ R
        k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    return g
def box(c, h, rad=0.01, R=None):
    c, h = A(*c), A(*h) - rad
    def g(P):
        q = P - c
        if R is not None: q = q @ R
        q = np.abs(q) - h; return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - rad
    return g
def rot(ax, deg):
    t = math.radians(deg); c, s = math.cos(t), math.sin(t)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax], F)
def frame(a, b, up=(0, 0, 1)):  # columns: side, along, front
    a, b = A(*a), A(*b); y = (b - a) / np.linalg.norm(b - a); x = np.cross(y, A(*up)); x /= np.linalg.norm(x); return np.stack([x, y, np.cross(x, y)], 1).astype(F)
def loc(P, a, R): return (P - A(*a)) @ R
def shell(base, region, t0, t1, k=0.006): return lambda P: smax(smax(base(P) - t1, -(base(P) - t0), 0.003), region(P), k)
def cut(f, g, k=0.004): return lambda P: smax(f(P), -g(P), k)
def groove(f, line, depth=0.005, w=0.0035): return lambda P: np.maximum(f(P), -np.maximum(np.abs(line(P)) - w, -(f(P) + depth)))  # a panel line
mir = lambda p: (-p[0], p[1], p[2])
def both(f): return lambda P: f(np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1))

# ---------- the pose
HIP, KN, AN = (0.092, 0.985, 0.0), (0.178, 0.545, 0.055), (0.245, 0.115, -0.025)
SH, EL, WR = (0.226, 1.500, -0.005), (0.372, 1.746, 0.05), (0.196, 1.965, 0.02)
fT, fS, fU, fF = frame(HIP, KN), frame(KN, AN), frame(SH, EL), frame(EL, WR)

def folds(P, c, R, n, amp, L):  # cloth gathered at a joint
    q = loc(P, c, R); m = np.exp(-(q[..., 1] / L) ** 2); return amp * m * np.sin(q[..., 1] * n + 3.0 * q[..., 0] / L + 1.3 * np.sin(q[..., 2] * 40))
torso = U(0.05, ell((0, 0.985, -0.005), (0.128, 0.10, 0.102)), ell((0, 1.12, 0.0), (0.118, 0.13, 0.092)), ell((0, 1.37, -0.005), (0.190, 0.165, 0.122)), ell((0.085, 1.415, 0.055), (0.105, 0.082, 0.064)), ell((-0.085, 1.415, 0.055), (0.105, 0.082, 0.064)),
          both(ell((0.115, 1.355, -0.045), (0.10, 0.15, 0.078))))
neck = cone((0, 1.48, -0.02), (0, 1.66, 0.0), 0.066, 0.056)
arm = both(U(0.028, cone((0.14, 1.505, -0.01), SH, 0.072, 0.078), cone(SH, EL, 0.068, 0.047), ell(tuple(A(*SH) * .52 + A(*EL) * .48 + A(0, 0, .014)), (0.05, 0.095, 0.054), fU), cone(EL, WR, 0.05, 0.035), ell(tuple(A(*EL) * .68 + A(*WR) * .32), (0.05, 0.085, 0.048), fF)))
leg = both(U(0.035, cone(HIP, KN, 0.090, 0.060), ell(tuple(A(*HIP) * .6 + A(*KN) * .4 + A(.01, 0, .02)), (0.082, 0.17, 0.088), fT), cone(KN, AN, 0.058, 0.044), ell(tuple(A(*KN) * .66 + A(*AN) * .34 + A(0, 0, -.026)), (0.056, 0.12, 0.056), fS)))
def suit(P):
    d = smin(smin(torso(P), leg(P), 0.045), smin(neck(P), arm(P), 0.03), 0.04)
    Q = np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1)
    return d + folds(Q, KN, fT, 95, .0045, .1) + folds(Q, EL, fU, 120, .0035, .07) + folds(Q, HIP, fT, 70, .004, .09) + folds(Q, (0.2, 1.42, 0), fU, 90, .003, .08) + folds(P, (0, 1.12, 0), np.eye(3, dtype=F), 85, .003, .08)
bodyf = lambda P: smin(torso(P), leg(P), 0.045)

parts = []  # name, material, bone rule, field, box lo, box hi, cell, triangles
def add(name, mat, bone, f, lo, hi, cell=0.005, tris=1000): parts.append((name, mat, bone, f, lo, hi, cell, tris))
X, Y, Z = (lambda P: P[..., 0]), (lambda P: P[..., 1]), (lambda P: P[..., 2])
ax = lambda P: np.abs(P[..., 0])

add('suit', 'suit', 'skin', suit, (-.49, .05, -.17), (.49, 2.03, .19), .0052, 7000)

# chest: a broad plate cut like the Higher Rank chevron, split down the middle, with collar bones and a back plate
def chestR(P): x, y = ax(P), Y(P); return np.maximum.reduce([y - (1.515 - 0.32 * x), (1.275 + 0.30 * x) - y, x - 0.188, -(Z(P) + 0.02)])
chest = shell(torso, chestR, 0.006, 0.034, 0.012)
chest = groove(chest, lambda P: Y(P) - (1.33 + 0.30 * ax(P)), .008, .004); chest = groove(chest, lambda P: X(P), .006, .003)
chest = groove(chest, lambda P: ax(P) - 0.118 - 0.25 * (Y(P) - 1.42), .006, .003)
add('chest', 'white', 'chest', chest, (-.25, 1.22, -.06), (.25, 1.56, .2), .0036, 2600)
def backR(P): x, y = ax(P), Y(P); return np.maximum.reduce([y - (1.53 - 0.25 * x), (1.20 + 0.45 * x) - y, x - 0.185, Z(P) + 0.03])
add('back', 'white', 'chest', groove(shell(torso, backR, 0.006, 0.03, 0.01), lambda P: Y(P) - 1.36, .008, .004), (-.24, 1.16, -.2), (.24, 1.57, 0.0), .0045, 900)
# the mark on the chest: two stacked chevrons, lit
def chev(P, y0, w=0.066, th=0.021, sl=0.62): x, y = ax(P), Y(P); t = y - (y0 - sl * x); return np.maximum.reduce([np.abs(t) - th / 2 * 1.18, x - w])
mark = lambda P: smax(np.maximum(np.minimum(chev(P, 1.462), chev(P, 1.425)), -(Z(P) - 0.05)), np.maximum(torso(P) - 0.0395, -(torso(P) - 0.02)), 0.002)
add('mark', 'glow', 'chest', mark, (-.08, 1.36, .05), (.08, 1.49, .2), .0024, 700)
# belly: three soft plates; the belt with pouches and a lit buckle
def bellyR(P): x, y = ax(P), Y(P); return np.maximum.reduce([x - 0.088 - 0.15 * (y - 1.1), np.abs((y - 1.158 - 0.18 * x + 0.02) % 0.062 - 0.031) - 0.026, 1.068 - y, y - (1.262 + 0.30 * x), -Z(P)])
add('belly', 'rubber', 'chest', shell(torso, bellyR, 0.0, 0.017, 0.006), (-.13, 1.05, 0), (.13, 1.31, .15), .0038, 1100)
belt = shell(bodyf, lambda P: np.abs(Y(P) - 1.018 + 0.10 * ax(P) * (Z(P) > 0)) - 0.024, 0.0, 0.017, 0.006)
pouch = lambda s, z, w=.03: box((s * 0.142, 0.985, z), (w, .042, .03), .008, rot('y', s * (35 if z > 0 else 145)))
add('belt', 'strap', 'hips', lambda P: np.minimum.reduce([belt(P), pouch(1, .066)(P), pouch(-1, .066)(P), pouch(1, -.075)(P), pouch(-1, -.075)(P)]), (-.24, .91, -.17), (.24, 1.07, .17), .004, 1700)
add('buckle', 'glow', 'hips', lambda P: smax(np.maximum(chev(P, 1.034, .03, .016, .6), -Z(P)), np.maximum(torso(P) - .03, -torso(P)), .002), (-.05, .99, .05), (.05, 1.05, .16), .0024, 200)
# faulds: hip plates over the thighs
def hipR(P): q = loc(np.stack([ax(P), Y(P), Z(P)], -1), HIP, fT); return np.maximum.reduce([np.abs(q[..., 1] - 0.10 - .12 * np.abs(q[..., 2])) - 0.075, -(P[..., 0] * np.sign(P[..., 0]) - 0.075 - 0.02)])
add('hip', 'violet', 'hips', shell(leg, hipR, 0.012, 0.034, 0.01), (-.25, .76, -.17), (.25, 1.02, .17), .0045, 1300)

# legs
def onlimb(a, R, lo, hi, front, spread, taper=0.0):
    def g(P):
        q = loc(np.stack([ax(P), Y(P), Z(P)], -1), a, R); ang_ = np.abs(np.arctan2(q[..., 0] * np.sign(R[0, 0] + 1e-9), q[..., 2] * front))
        return np.maximum.reduce([lo - q[..., 1], q[..., 1] - hi, (ang_ - spread + taper * np.maximum(q[..., 1] - lo, 0)) * 0.055])
    return g
Lq = lambda P, a, R: loc(np.stack([ax(P), Y(P), Z(P)], -1), a, R)
thigh = shell(leg, onlimb(HIP, fT, 0.20, 0.355, 1, 1.15), 0.004, 0.026, 0.009); thigh = groove(thigh, lambda P: Lq(P, HIP, fT)[..., 1] - 0.30 - 0.35 * np.abs(Lq(P, HIP, fT)[..., 0]), .008, .0035)
add('thigh', 'white', 'hips', thigh, (-.31, .58, -.1), (.31, .84, .2), .0042, 1700)
knee = both(U(0.012, box(tuple(A(*KN) + A(.004, .012, .058)), (.047, .052, .026), .02, fT), box(tuple(A(*KN) + A(.004, .055, .062)), (.032, .03, .018), .012, fT)))
add('knee', 'violet', 'hips', knee, (-.27, .45, .03), (.27, .66, .17), .004, 1100)
add('kneeglow', 'glow', 'hips', both(box(tuple(A(*KN) + A(.004, .006, .083)), (.020, .006, .006), .003, fT)), (-.24, .52, .11), (.24, .58, .17), .0026, 220)
shin = shell(leg, onlimb(KN, fS, 0.075, 0.385, 1, 1.45, 1.1), 0.004, 0.028, 0.01); shin = groove(shin, lambda P: Lq(P, KN, fS)[..., 1] - 0.16 - 0.5 * np.abs(Lq(P, KN, fS)[..., 0]), .008, .0035); shin = groove(shin, lambda P: Lq(P, KN, fS)[..., 0], .005, .003)
add('shin', 'white', 'hips', shin, (-.33, .13, -.08), (.33, .52, .15), .0042, 2300)
add('shinline', 'glow', 'hips', shell(leg, lambda P: np.maximum(np.abs(np.abs(Lq(P, KN, fS)[..., 0]) - .026) - .0035, np.maximum(.19 - Lq(P, KN, fS)[..., 1], Lq(P, KN, fS)[..., 1] - .33) * 1) + 0 * (Z(P)) + 9 * (Lq(P, KN, fS)[..., 2] < 0), .02, .032, .002), (-.33, .17, 0), (.33, .40, .15), .003, 700)
fB = rot('y', 17)
ankle = both(cone((0.243, .20, -.028), (0.248, .09, -.02), .058, .056))
shoe = both(U(.03, box((.249, .065, -.03), (.047, .05, .062), .03, fB), box((.272, .052, .065), (.05, .037, .085), .03, fB), ell((.288, .05, .125), (.054, .04, .056), fB)))
boot = lambda P: np.maximum(smin(ankle(P), shoe(P), .03), .022 - Y(P))
add('boot', 'rubber', 'hips', groove(boot, lambda P: Y(P) - .135, .006, .004), (-.37, .015, -.12), (.37, .27, .22), .0046, 2000)
add('sole', 'white', 'hips', both(U(.03, box((.249, .016, -.03), (.056, .016, .07), .01, fB), box((.274, .016, .07), (.058, .016, .10), .012, fB), ell((.29, .016, .135), (.056, .018, .056), fB))), (-.38, -.005, -.13), (.38, .045, .22), .0046, 700)
toe = lambda P: smax(shoe(P) - .006, np.maximum(-(shoe(P) + .004), .176 - (Z(P) * math.cos(.297) + ax(P) * math.sin(.297))), .008)
add('toecap', 'white', 'hips', lambda P: np.maximum(toe(P), .03 - Y(P)), (-.38, .02, .02), (.38, .12, .23), .0042, 700)

# shoulders: layered plates; his left one is the big one, with the chevrons
def pad(c, R, r, n, k): 
    c = A(*c)
    def g(P):
        q = (P - c) @ R; d = 9.0
        for j in range(n):
            s = 1 - j * .10; e = np.linalg.norm((q - A(0, -.034 * j, 0)) / (A(*r) * s), axis=-1); e = (e - 1) * min(r) * s
            d = np.minimum(d, smax(smax(e, -(e + .017), .003), -(q[..., 1] + .034 * j - .018 + .25 * np.abs(q[..., 2])), k))
        return d
    return g
RL, RR = rot('z', -34), rot('z', 34)
add('padL', 'white', 'padL', pad((.262, 1.52, .0), RL, (.118, .102, .118), 3, .006), (.10, 1.40, -.15), (.45, 1.71, .15), .0038, 2600)
add('padR', 'violet', 'padR', pad((-.252, 1.52, .0), RR, (.098, .086, .10), 2, .006), (-.40, 1.41, -.13), (-.11, 1.68, .13), .004, 1300)
def padmark(P):
    q = (P - A(.262, 1.52, .0)) @ RL; e = (np.linalg.norm(q / A(.118, .102, .118), axis=-1) - 1) * .102; x, y = np.abs(q[..., 0] + 0.01), q[..., 1]
    m = np.minimum(np.abs(y - (.078 - .6 * x)) - .007, np.abs(y - (.052 - .6 * x)) - .007); return np.maximum.reduce([m, x - .036, np.abs(e) - .005, .02 - q[..., 2]])
add('padmark', 'glow', 'padL', padmark, (.17, 1.50, .02), (.42, 1.69, .15), .0024, 420)

bic = shell(arm, onlimb(SH, fU, .115, .215, 1, 1.5), .003, .019, .008)
add('biceps', 'white', 'upper', bic, (-.45, 1.55, -.1), (.45, 1.76, .16), .004, 900)
# forearms and gloves
def gaunt(P):
    Q = np.stack([ax(P), Y(P), Z(P)], -1); q = loc(Q, EL, fF); reg = np.maximum(.055 - q[..., 1] + .25 * np.minimum(q[..., 2], 0), q[..., 1] - .245)
    d = smax(smax(arm(P) - .024, -(arm(P) - .002), .003), reg, .008)
    fin = np.maximum.reduce([np.abs(q[..., 0] * 0 + q[..., 2]) - .008, np.hypot((q[..., 0] + .0) , 0 * q[..., 1]) - (.092 - .22 * np.abs(q[..., 1] - .10)), np.abs(q[..., 1] - .12) - .075, .0 + .02 - np.abs(q[..., 0])])
    out = np.sign((A(*EL) - A(0, 1.75, 0))[0]); return smin(d, np.where((q @ np.linalg.inv(fF.T).T[0]) * 0 + (Q[..., 0] - (EL[0] + (WR[0] - EL[0]) * np.clip(q[..., 1] / .29, 0, 1))) * out > 0, fin, 9), .006)
g2 = groove(gaunt, lambda P: Lq(P, EL, fF)[..., 1] - .085, .007, .0035); g2 = groove(g2, lambda P: Lq(P, EL, fF)[..., 1] - .205, .007, .0035)
add('gaunt', 'white', 'fore', g2, (-.49, 1.70, -.09), (.49, 2.0, .14), .0042, 2300)
add('gauntline', 'glow', 'fore', lambda P: np.maximum.reduce([np.abs(arm(P) - .0245) - .0035, np.abs(np.abs(Lq(P, EL, fF)[..., 1] - .145) - .022) - .0035, -(Z(P) - .03)]), (-.47, 1.76, .02), (.47, 1.95, .14), .003, 420)
def hand(P):
    Q = np.stack([ax(P), Y(P), Z(P)], -1)
    d = U(.018, cone(WR, (.197, 2.0, .015), .036, .036), box((.205, 2.032, .008), (.02, .042, .046), .017, rot('z', 6)))(Q)
    for j in range(4):
        z = -.031 + .026 * j; d = smin(d, cone((.205, 2.06, z), (.203, 2.10 + .006 * (j in (1, 2)), z * 1.05), .0145, .0135)(Q), .006); d = smin(d, cone((.203, 2.10 + .006 * (j in (1, 2)), z * 1.05), (.186, 2.128 + .008 * (j in (1, 2)), z * 1.02), .0135, .0115)(Q), .005)
    d = smin(d, cone((.20, 2.02, .045), (.178, 2.052, .078), .0165, .015)(Q), .012); return smin(d, cone((.178, 2.052, .078), (.158, 2.083, .098), .015, .0125)(Q), .006)
add('hand', 'rubber', 'hand', hand, (-.25, 1.93, -.07), (.25, 2.16, .13), .0036, 2600)
add('knuckle', 'violet', 'hand', both(box((.229, 2.045, .008), (.007, .026, .04), .005, rot('z', 6))), (-.25, 2.0, -.05), (.25, 2.09, .06), .0036, 400)

# the head: a smooth helmet, a chevron visor, a gaming headset over it, two swept fins
RH = rot('x', 12); HC = (0, 1.742, 0.014); HS = .93
hl = lambda P: ((P - A(*HC)) @ RH) / HS
def skull(q):  # a rounded crown, cheeks drawn in to a narrow chin, a brow that leans over the visor
    d = smin(smin(ell((0, .016, -.014), (.116, .138, .148))(q), ell((0, -.078, .040), (.062, .070, .088))(q), .055), ell((0, .0, .055), (.094, .078, .092))(q), .04)
    x, y, z = np.abs(q[..., 0]), q[..., 1], q[..., 2]
    return smax(d, np.maximum((x * .86 - y * .42 + z * .22) - .118, (x * .80 + z * .60 - y * .05) - .128), .014)
def visR(q): x, y, z = np.abs(q[..., 0]), q[..., 1], q[..., 2]; m = y - (-.010 + .34 * x); return np.maximum.reduce([np.abs(m) - (.041 - .16 * x), x - .112, -(z - .0)])
def jawR(q): x, y, z = np.abs(q[..., 0]), q[..., 1], q[..., 2]; return np.maximum.reduce([y - (-.062 + .42 * x), x - .060, -(z - .045)])
def jaw(P):
    q = hl(P); d = smax(skull(q) - .001, jawR(q), .004)
    for k in range(3): d = np.maximum(d, -np.maximum(np.abs(q[..., 1] + .088 + .019 * k - .42 * np.abs(q[..., 0])) - .0042, -(d + .007)))
    return d
def helm(P):
    q = hl(P); d = skull(q); d = np.maximum(d, -np.maximum(visR(q) - .004, -(d + .014)))  # the visor's recess
    d = np.maximum(d, -np.maximum(np.abs(np.abs(q[..., 0]) - .034 - .10 * np.maximum(q[..., 1], 0)) - .0028, np.maximum(-(d + .006), .045 - q[..., 1])))
    d = np.maximum(d, -np.maximum(np.abs(q[..., 1] + .058 - .35 * np.abs(q[..., 0])) - .003, np.maximum(-(d + .006), -(q[..., 2] - .03))))
    return np.maximum(d, -np.maximum(jawR(q) - .003, -(d + .012)))
add('helmet', 'white', 'head', helm, (-.15, 1.55, -.18), (.15, 1.92, .20), .0034, 4200)
add('jaw', 'strap', 'head', jaw, (-.09, 1.56, .02), (.09, 1.74, .20), .003, 900)
add('visor', 'visor', 'head', lambda P: (lambda q: smax(np.maximum(skull(q) + .003, -(skull(q) + .016)), visR(q) + .001, .003))(hl(P)), (-.13, 1.67, -.02), (.13, 1.84, .20), .003, 1000)
add('visorline', 'glow', 'head', lambda P: (lambda q: np.maximum.reduce([np.abs(skull(q) + .002) - .003, np.abs(q[..., 1] - (-.012 + .34 * np.abs(q[..., 0]))) - .0052, np.abs(q[..., 0]) - .098, -(q[..., 2] - .01)]))(hl(P)), (-.12, 1.69, 0), (.12, 1.81, .20), .0024, 600)
crest = lambda P: (lambda q: smax(smax(skull(q) - .016, -(skull(q) + .002), .003), np.maximum.reduce([np.abs(q[..., 0]) - (.020 + .05 * np.maximum(-q[..., 2], 0)), .05 - q[..., 1] + .5 * np.minimum(q[..., 2], 0)]), .006))(hl(P))
add('crest', 'violet', 'head', crest, (-.05, 1.72, -.19), (.05, 1.93, .16), .0036, 700)
def cup_(q, r0, r1, x0, x1): r = np.hypot(q[..., 1] + .004, q[..., 2] + .012); x = np.abs(q[..., 0]); return smax(np.abs(r - (r0 + r1) / 2) - (r1 - r0) / 2, np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2, .008)
def phones(P):
    q = hl(P); d = cup_(q, -.06, .056, .108, .152)
    bandr = np.hypot(q[..., 0] / .148, (q[..., 1] - .02) / .150); d = np.minimum(d, smax(np.abs(bandr - 1) * .148 - .0085, np.maximum(np.abs(q[..., 2] + .016) - .017, -q[..., 1] + .02), .005))
    x, y, z = np.abs(q[..., 0]), q[..., 1], q[..., 2]  # swept fins behind the cups
    u = -(z + .02); fin = np.maximum.reduce([np.abs(x - .142 - .10 * np.maximum(u, 0)) - .0055, np.abs(y - .035 - .75 * u) - (.030 - .13 * u), -u, u - .20]); return np.minimum(d, fin)
add('headset', 'strap', 'head', phones, (-.20, 1.66, -.26), (.20, 1.94, .08), .0038, 2600)
add('headglow', 'glow', 'head', lambda P: cup_(hl(P), .030, .040, .146, .1555), (-.17, 1.69, -.08), (.17, 1.81, .07), .0028, 700)
mic = lambda P: (lambda q: np.minimum(cone((-.142, -.035, .02), (-.118, -.085, .10), .005, .005)(q), cone((-.118, -.085, .10), (-.074, -.094, .137), .005, .0105)(q)))(hl(P))
add('mic', 'strap', 'head', mic, (-.17, 1.60, 0), (-.04, 1.75, .19), .003, 350)
collar = lambda P: smax(np.abs(np.hypot(X(P) / 1.12, Z(P) + .012 + .12 * (Y(P) - 1.55)) - (.094 + .2 * np.maximum(Y(P) - 1.53, 0))) - .009, np.maximum(1.488 - Y(P), Y(P) - (1.612 - .55 * np.maximum(Z(P), 0) - .1 * np.maximum(-Z(P), 0))), .008)
add('collar', 'violet', 'chest', collar, (-.16, 1.47, -.15), (.16, 1.63, .15), .004, 1300)

# ---------- fields to meshes
def build(p):
    name, mat, bone, f, lo, hi, h, tris = p
    lo, hi = np.array(lo, F), np.array(hi, F); n = np.ceil((hi - lo) / h).astype(int) + 1
    g = [lo[k] + np.arange(n[k], dtype=F) * h for k in range(3)]
    D = np.empty(n, F)
    for a in range(0, n[0], 24):
        P = np.stack(np.meshgrid(g[0][a:a + 24], g[1], g[2], indexing='ij'), -1); D[a:a + 24] = f(P)
    if D.min() > 0: raise SystemExit(f'{name}: empty')
    D = np.pad(D, 1, constant_values=h)
    v, t, _, _ = marching_cubes(D, 0.0); v = (v - 1) * h + lo; t = t[:, ::-1]
    n0 = len(t); tris = int(tris * (.62 if tris > 500 else .8))
    if len(t) > tris: v, t = fast_simplification.simplify(v.astype(F), t.astype(np.int32), target_count=tris, agg=3)
    v = v.astype(F); e = 0.0016
    N = np.stack([f(v + A(*d)) - f(v - A(*d)) for d in ((e, 0, 0), (0, e, 0), (0, 0, e))], -1); N /= np.linalg.norm(N, axis=1, keepdims=True).clip(1e-6)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (np.einsum('ij,ij->i', fn, N[t[:, 0]]) < 0).mean() > .5: t = t[:, ::-1]
    # split hard edges: a corner whose face looks far away from the field's slope gets its own normal
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True).clip(1e-12)
    CN = N[t]; far = np.einsum('ijk,ik->ij', CN, fn) < .3; CN = np.where(far[..., None], np.repeat(fn[:, None], 3, 1), CN)
    print(f'{name:10s} {n0:7d} -> {len(t)}', flush=True)
    return v[t].reshape(-1, 3), CN.reshape(-1, 3)

def smooth(a, b, x): u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
B = dict(hips=0, chest=1, head=2, uaL=3, faL=4, uaR=5, faR=6, hand=7, cape=8)
def bones(rule, P):
    n = len(P); a = np.zeros(n, np.uint8); b = np.zeros(n, np.uint8); w = np.zeros(n)
    L = P[:, 0] > 0; ua, fa = np.where(L, B['uaL'], B['uaR']), np.where(L, B['faL'], B['faR'])
    if rule in B: a[:] = b[:] = B[rule]
    elif rule == 'hand': a[:] = b[:] = B['hand']
    elif rule == 'upper': a[:] = b[:] = ua
    elif rule == 'fore': a[:] = b[:] = fa
    elif rule in ('padL', 'padR'): a[:] = B['chest']; b[:] = ua; w[:] = .6
    else:  # the suit: hips to chest, chest to upper arm, upper arm to forearm to hand
        Q = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], -1).astype(F); qu, qf = loc(Q, SH, fU)[:, 1], loc(Q, EL, fF)[:, 1]
        a[:] = B['hips']; b[:] = B['chest']; w[:] = smooth(1.04, 1.24, P[:, 1])
        s = (Q[:, 0] > .12) & (Q[:, 1] > 1.40) & (qu > -.05); a[s] = B['chest']; b[s] = ua[s]; w[s] = smooth(-.04, .06, qu[s])
        s = s & (qu > .2); a[s] = ua[s]; b[s] = fa[s]; w[s] = smooth(.235, .325, qu[s]) 
        s2 = s & (qf > .06); w[s2] = 1; s3 = s & (qf > .25); a[s3] = fa[s3]; b[s3] = B['hand']; w[s3] = smooth(.26, .30, qf[s3])
        s = P[:, 1] > 1.58; s &= Q[:, 0] < .09; a[s] = B['chest']; b[s] = B['head']; w[s] = smooth(1.58, 1.66, P[s, 1])
    return a, b, w

t0 = time.time(); M = []
for p in parts: P, N = build(p); M.append([p[0], p[1], P, N, *bones(p[2], P)])
# the cape: hung from both shoulders, blown back to his right
nu, nv = 34, 26; u, v = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv), indexing='ij')
wid = .175 + .30 * v ** 1.15
fold = (np.sin(u * 9.5 + v * 1.5) * .032 + np.sin(u * 17 + 2.0 + v * 3) * .010) * (0.25 + v * 1.25)
cx_ = u * wid - .16 * v ** 1.8; cy_ = 1.505 - .02 * u * u - 1.12 * v + .16 * v ** 2.2 - .05 * v * np.abs(u); cz_ = -.128 - .055 * (1 - u * u) - .30 * v ** 1.3 + fold - .06 * np.sin(v * 7 + u) * v
C = np.stack([cx_, cy_, cz_], -1).astype(F); du, dv = np.gradient(C, axis=0), np.gradient(C, axis=1); CNn = np.cross(du, dv); CNn /= np.linalg.norm(CNn, axis=-1, keepdims=True)
q = [(i, j) for i in range(nu - 1) for j in range(nv - 1)]
tri = np.array([[(i, j), (i + 1, j), (i + 1, j + 1), (i, j), (i + 1, j + 1), (i, j + 1)] for i, j in q]).reshape(-1, 2)
Pc, Nc, Vc = C[tri[:, 0], tri[:, 1]], CNn[tri[:, 0], tri[:, 1]], v[tri[:, 0], tri[:, 1]]
if (Nc[:, 2].mean() > 0): Nc = -Nc
rev = np.arange(len(Pc)).reshape(-1, 3)[:, ::-1].ravel(); fnc = np.cross(Pc[1] - Pc[0], Pc[2] - Pc[0])
outw = Pc if fnc @ Nc[0] > 0 else Pc[rev]; o2, i2 = (np.arange(len(Pc)), rev) if fnc @ Nc[0] > 0 else (rev, np.arange(len(Pc)))
for nm, ix, sg in (('capeout', o2, 1), ('capein', i2, -1)):
    P = Pc[ix] + Nc[ix] * sg * .003; M.append([nm, nm, P, Nc[ix] * sg, np.full(len(P), 8, np.uint8), np.full(len(P), 8, np.uint8), Vc[ix]])
def pose(P):
    x, y, z = P[:, 0].copy(), P[:, 1], P[:, 2].copy(); leg_ = np.clip((.95 - y) / .95, 0, 1); side = np.tanh(x / .06)
    z = z + leg_ * np.where(side > 0, .13, -.12) * np.abs(side); x = x + leg_ * side * .035
    x = x + .030 * np.sin(np.clip(y / 1.5, 0, 1) * math.pi); y2 = y - .016 * leg_ * 0
    y2 = y2 + smooth(.55, .95, y) * (1 - smooth(1.05, 1.3, y)) * x * .10 - smooth(1.2, 1.5, y) * (1 - smooth(1.55, 1.66, y)) * x * .07 * (1 - smooth(.22, .34, np.abs(x)))
    a = smooth(.5, 1.0, y) * .14 - smooth(1.02, 1.5, y) * .42 + smooth(1.56, 1.68, y) * (np.abs(x) < .20) * (1 - smooth(1.90, 1.96, y)) * .24; c_, s_ = np.cos(a), np.sin(a)
    x, z = x * c_ + z * s_, -x * s_ + z * c_
    z = z - .10 * smooth(1.0, 1.9, y) * (y - 1.0) + .035 * smooth(.7, 1.15, y) - .0
    return np.stack([x, y2, z], -1)
REST = [m[2] for m in M]
for m in M:
    P, N = m[2].astype(np.float64), m[3].astype(np.float64); e = 1e-3; J = np.stack([(pose(P + d) - pose(P - d)) / (2 * e) for d in np.eye(3) * e], -1)  # columns: how each axis moves
    Nn = np.einsum('nij,nj->ni', np.linalg.inv(np.transpose(J, (0, 2, 1))), N); m[2] = pose(P).astype(F); m[3] = (Nn / np.linalg.norm(Nn, axis=1, keepdims=True).clip(1e-9)).astype(F)
at_ = lambda q: pose(np.array([q], float))[0]
JNT = {k: at_(q).round(4).tolist() for k, q in dict(SHL=SH, ELL=EL, WRL=WR, SHR=mir(SH), ELR=mir(EL), WRR=mir(WR), HEAD=(0, 1.6, 0), CHEST=(0, 1.1, 0), CUP=(0, 2.0, 0), CUPX=(.1, 2.0, 0)).items()}
print(JNT)
print('modelled in', round(time.time() - t0), 's; triangles', sum(len(m[2]) for m in M) // 3, flush=True)

# ---------- paint and light
import bpy
PAL = {'suit': (.020, .020, .080), 'white': (.60, .63, .74), 'violet': (.26, .03, .86), 'rubber': (.022, .022, .034), 'strap': (.045, .045, .075), 'visor': (.05, .0, .16), 'glow': (.10, .85, 1.0), 'capeout': (.78, .03, .42), 'capein': (.62, .03, .42)}
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.20, .24, .42, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = .26
import mathutils
def light(at, size, rgb, k):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = k; l.size = size; l.color = rgb; o = bpy.data.objects.new('l', l); o.location = at; o.rotation_euler = (mathutils.Vector((0, 1.3, 0)) - mathutils.Vector(at)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)
light((-2.0, 3.0, 2.6), 1.2, (1, .97, .92), 135); light((2.6, 1.7, 1.6), 1.6, (.55, .72, 1), 22); light((2.4, 2.4, -2.4), 1.0, (.2, .75, 1), 190); light((-2.6, 1.6, -2.0), 1.0, (1, .15, .75), 150); light((0, -.6, 1.6), 1.4, (.35, .3, 1), 26)
obs = []
for nm, mat, P, N, *_ in M:
    n = len(P); me = bpy.data.meshes.new(nm); me.vertices.add(n); me.vertices.foreach_set('co', P.astype(F).ravel()); me.loops.add(n); me.loops.foreach_set('vertex_index', np.arange(n, dtype=np.int32)); me.polygons.add(n // 3); me.polygons.foreach_set('loop_start', np.arange(0, n, 3, dtype=np.int32))
    me.update(calc_edges=True); me.normals_split_custom_set(N.tolist()); m = bpy.data.materials.new(nm); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*PAL[mat], 1); b.inputs['Roughness'].default_value = {'white': .32, 'visor': .12, 'violet': .35, 'rubber': .45, 'strap': .4}.get(mat, .75)
    if mat == 'violet': b.inputs['Metallic'].default_value = .35
    if mat == 'glow': b.inputs['Emission Color'].default_value = (*PAL[mat], 1); b.inputs['Emission Strength'].default_value = 2.2
    me.materials.append(m); ob = bpy.data.objects.new(nm, me); sc.collection.objects.link(ob); obs.append(ob)
def look(at, to):
    f = mathutils.Vector(at) - mathutils.Vector(to); f.normalize(); r_ = mathutils.Vector((0, 1, 0)).cross(f); r_.normalize(); u_ = f.cross(r_); return mathutils.Matrix((r_, u_, f)).transposed().to_euler()
if PREV:
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.lens = 62; sc.cycles.samples = 24; sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 560, 900; sc.view_settings.view_transform = 'Standard'
    for k, (at, to) in enumerate([((0, .7, 4.4), (0, 1.06, 0)), ((2.6, .6, 3.5), (0, 1.06, 0)), ((-2.0, 1.4, -3.9), (0, 1.06, 0)), ((.25, 1.5, 1.7), (0, 1.62, 0))]):
        co.location = at; co.rotation_euler = look(at, to); sc.render.filepath = f'{PREV}{k}.png'; bpy.ops.render.render(write_still=True)
    if OUT == '-': sys.exit()
vl = sc.view_layers[0]; sc.cycles.samples = 72
rec, idx, off = [], [], 0
for (nm, mat, P, N, a, b, w), ob in zip(M, obs):
    ca = ob.data.color_attributes.new('c', 'FLOAT_COLOR', 'CORNER'); ob.data.color_attributes.active_color = ca; vl.update()
    for o in vl.objects: o.select_set(o == ob, view_layer=vl)
    vl.objects.active = ob
    with bpy.context.temp_override(scene=sc, view_layer=vl, object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]): bpy.ops.object.bake(type='COMBINED', target='VERTEX_COLORS')
    c = np.zeros(len(P) * 4, np.float32); ca.data.foreach_get('color', c); c = c.reshape(-1, 4)[:, :3]
    key = np.round(np.concatenate([P * 5000, N * 5], 1)).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); cnt = np.bincount(inv)
    c = np.stack([np.bincount(inv, c[:, k]) / cnt for k in range(3)], 1)
    P2, N2 = P[first], N[first]; n = len(first)
    if mat == 'glow': c[:] = A(*PAL['glow'])
    c = np.clip(c / 1.6, 0, 1) ** (1 / 2.2)
    pi = np.round(P2 / 2.5 * 32767).astype(np.int16); ni = np.round(N2 * 127).astype(np.int8)
    rec.append((pi, ni, np.round(c * 255).astype(np.uint8), np.stack([a[first], b[first], np.round(w[first] * 255).astype(np.uint8), np.full(n, {'glow': 255, 'visor': 120, 'white': 60}.get(mat, 0), np.uint8)], 1)))
    t = inv.reshape(-1, 3); t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]; idx.append(t + off); off += n
cat = [np.concatenate([r[k] for r in rec]) for k in range(4)]; I = np.concatenate(idx).astype(np.uint16); assert off < 65536
head = json.dumps({'verts': off, 'index': int(I.size), 'joints': JNT}).encode(); head += b' ' * (-(len(head) + 4) % 4)
raw = struct.pack('<I', len(head)) + head + cat[0].tobytes() + cat[1].tobytes() + cat[2].tobytes() + cat[3].tobytes() + I.tobytes()
open(OUT, 'w').write(base64.b64encode(raw).decode()); print('verts', off, 'tris', I.size // 3, 'bytes', len(raw))
