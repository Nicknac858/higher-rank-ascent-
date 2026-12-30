// The people nearest the walkway, modelled in code: each figure is a sum of soft shapes (a signed distance
// field), meshed finely, thinned out, and saved with shading baked per point. No scans, no downloads.
// usage: node tools/build_figures.mjs <out dir>   (needs `npm i meshoptimizer` somewhere node can find it)
// Writes figures-hi.bin and figures-lo.bin; src/figures.js reads them. Figures face +z, metres, feet at 0.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(process.env.MESHOPT_FROM || import.meta.url);
const { MeshoptSimplifier } = await import(req.resolve('meshoptimizer/simplifier'));
await MeshoptSimplifier.ready;

const V = (x, y, z) => [x, y, z];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
const cl = (x) => Math.min(1, Math.max(0, x));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
// value noise for cloth
const hs = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hs(i, j, k), hs(i + 1, j, k), u), L(hs(i, j + 1, k), hs(i + 1, j + 1, k), u), v), L(L(hs(i, j, k + 1), hs(i + 1, j, k + 1), u), L(hs(i, j + 1, k + 1), hs(i + 1, j + 1, k + 1), u), v), w); };
// shapes
const limb = (a, b, r0, r1) => { const d = sub(b, a), dd = dot(d, d); return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], R: len(d) / 2 + Math.max(r0, r1), f: (p) => { const q = sub(p, a), h = cl(dot(q, d) / dd); return Math.hypot(q[0] - d[0] * h, q[1] - d[1] * h, q[2] - d[2] * h) - (r0 + (r1 - r0) * h); } }; };
const ell = (c, r, rx = 0, rz = 0) => { const m = Math.min(...r), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz); return { c, R: Math.max(...r), f: (p) => { let [x, y, z] = sub(p, c); [y, z] = [y * cx + z * sx, -y * sx + z * cx]; [x, y] = [x * cz + y * sz, -x * sz + y * cz]; const k0 = Math.hypot(x / r[0], y / r[1], z / r[2]), k1 = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2])); return k1 < 1e-9 ? -m : (k0 * (k0 - 1)) / k1; } }; };

const TOP = 0, PANTS = 1, SKIN = 2, HAIR = 3, SHOE = 4, LIP = 5;
// a hand: palm, four fingers, a thumb. wrist w, pointing along d, palm facing n; curl 0 open .. 1 fist
function hand(g, w, d, n, curl, side, spread = 1) {
  const nd = (a) => { const l = len(a); return a.map((x) => x / l); }, X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  d = nd(d); const s = nd(X(d, n)).map((x) => x * side); n = nd(X(s, d)).map((x) => x * side);
  const P = (a, b, c) => [0, 1, 2].map((i) => w[i] + d[i] * a + s[i] * b + n[i] * c);
  g(SKIN, limb(P(-0.03, 0, 0), P(0.02, 0, 0), 0.025, 0.027));
  for (const o of [-0.026, -0.009, 0.009, 0.025]) g(SKIN, limb(P(0.02, o * 0.6, 0), P(0.088, o, 0), 0.016, 0.0125), 0.02);
  [-0.028, -0.0095, 0.0095, 0.027].forEach((o, i) => {
    const L = [0.034, 0.043, 0.04, 0.029][i], a1 = curl * 1.45 + 0.12, a2 = a1 + curl * 1.6 + 0.12, sp = o * 0.9 * spread * (1 - curl);
    const k0 = P(0.09, o, 0), k1 = P(0.09 + Math.cos(a1) * L, o + sp * 0.5, Math.sin(a1) * L), k2 = P(0.09 + Math.cos(a1) * L + Math.cos(a2) * L * 0.95, o + sp, Math.sin(a1) * L + Math.sin(a2) * L * 0.95);
    g(SKIN, limb(k0, k1, 0.0108, 0.0098), 0.008); g(SKIN, limb(k1, k2, 0.0098, 0.0082), 0.006);
  });
  const t0 = P(0.022, -0.022, 0.006), t1 = P(0.055, -0.052, 0.02 + curl * 0.012), t2 = P(0.088 - curl * 0.012, -0.058 + curl * 0.035, 0.026 + curl * 0.024);
  g(SKIN, limb(t0, t1, 0.0145, 0.012), 0.014); g(SKIN, limb(t1, t2, 0.0118, 0.0092), 0.008);
}
// o: { up: how far the hips drop, lean, legs, arms: [{ e, w, d, n, curl }], hair, sleeve, build }
function person(o) {
  const parts = [], g = (m, s, k = 0.045) => parts.push({ m, ...s, k });
  const D = o.drop || 0, W = o.build || 1, lean = o.lean || 0;
  // torso, leaning from the hips
  const hy = 0.96 - D, up = (x, y, z) => { const h = y - 0.96, c = Math.cos(lean), s = Math.sin(lean); return [x * W, hy + h * c - z * s, z * c + h * s]; };
  const E = (m, c, r, k) => g(m, ell(up(...c), [r[0] * W, r[1], r[2] * W], lean), k);
  E(PANTS, [0, 0.9, 0], [0.16, 0.1, 0.12], 0.06);
  E(TOP, [0, 1.02, 0.002], [0.172, 0.13, 0.13], 0.07); E(TOP, [0, 1.17, 0.006], [0.162, 0.17, 0.12], 0.08);
  E(TOP, [0, 1.33, 0.0], [0.178, 0.17, 0.128], 0.08); E(TOP, [0.075, 1.37, 0.055], [0.095, 0.085, 0.075], 0.06); E(TOP, [-0.075, 1.37, 0.055], [0.095, 0.085, 0.075], 0.06);
  g(TOP, limb(up(-0.075, 1.47, -0.018), up(-0.175, 1.435, -0.008), 0.06, 0.062)); g(TOP, limb(up(0.075, 1.47, -0.018), up(0.175, 1.435, -0.008), 0.06, 0.062));
  E(TOP, [0, 0.93, 0.0], [0.192, 0.075, 0.148], 0.05); // the hem of the jacket, hanging clear of the trousers
  if (o.hood !== false) for (let i = 0; i < 6; i++) { const a = -0.5 + (i / 5) * (Math.PI + 1), b = a + (Math.PI + 1) / 5; if (i < 5) g(TOP, limb(up(Math.cos(a) * 0.092, 1.5 - Math.sin(a) * 0.014, -0.035 - Math.sin(a) * 0.075), up(Math.cos(b) * 0.092, 1.5 - Math.sin(b) * 0.014, -0.035 - Math.sin(b) * 0.075), 0.034, 0.034), 0.035); }
  // neck and head
  const ht = o.head || { x: 0, y: 0 }, H0 = up(0, 1.6, 0.012), cy = Math.cos(ht.y), sy = Math.sin(ht.y), cx = Math.cos(ht.x), sx = Math.sin(ht.x);
  const hd = (x, y, z) => { [y, z] = [y * cx - z * sx, y * sx + z * cx]; [x, z] = [x * cy + z * sy, -x * sy + z * cy]; return [H0[0] + x, H0[1] + y, H0[2] + z]; };
  const he = (m, c, r, k = 0.03) => g(m, ell(hd(...c), r, -ht.x), k);
  g(SKIN, limb(up(0, 1.45, -0.012), hd(0, 0.02, -0.012), 0.062, 0.056), 0.03);
  he(SKIN, [0, 0.105, 0.0], [0.075, 0.098, 0.096]); he(SKIN, [0, 0.03, 0.036], [0.052, 0.054, 0.058], 0.045); he(SKIN, [0, 0.008, 0.068], [0.026, 0.02, 0.02], 0.03);
  he(SKIN, [0.04, 0.062, 0.058], [0.03, 0.026, 0.026], 0.03); he(SKIN, [-0.04, 0.062, 0.058], [0.03, 0.026, 0.026], 0.03);
  he(SKIN, [0, 0.112, 0.082], [0.052, 0.013, 0.016], 0.022); // the brow
  g(SKIN, limb(hd(0, 0.098, 0.092), hd(0, 0.064, 0.112), 0.0085, 0.0125), 0.014); he(SKIN, [0.013, 0.06, 0.1], [0.009, 0.007, 0.01], 0.01); he(SKIN, [-0.013, 0.06, 0.1], [0.009, 0.007, 0.01], 0.01);
  he(LIP, [0, 0.0375, 0.088], [0.023, 0.0062, 0.01], 0.006); he(LIP, [0, 0.028, 0.087], [0.019, 0.0066, 0.01], 0.006);
  for (const s of [-1, 1]) { he(SKIN, [s * 0.078, 0.085, 0.0], [0.011, 0.031, 0.019], 0.012); he(SKIN, [s * 0.031, 0.093, 0.076], [0.014, 0.0105, 0.012], 0.006); }
  const hair = o.hair || 'short';
  if (hair === 'cap' || hair === 'capback') { const s = hair === 'cap' ? 1 : -1; he(HAIR, [0, 0.137, -0.004], [0.088, 0.078, 0.106]); g(HAIR, limb(hd(-0.03, 0.135, s * 0.105), hd(-0.026, 0.126, s * 0.155), 0.012, 0.007), 0.03); g(HAIR, limb(hd(0.03, 0.135, s * 0.105), hd(0.026, 0.126, s * 0.155), 0.012, 0.007), 0.03); g(HAIR, limb(hd(0, 0.135, s * 0.105), hd(0, 0.127, s * 0.165), 0.012, 0.007), 0.03); }
  else if (hair === 'beanie') { he(HAIR, [0, 0.14, -0.01], [0.089, 0.088, 0.106]); he(HAIR, [0, 0.112, -0.008], [0.093, 0.026, 0.108], 0.012); }
  else { he(HAIR, [0, 0.135, -0.018], [0.086, 0.084, 0.101]); he(HAIR, [0, 0.08, -0.05], [0.074, 0.075, 0.066]); he(HAIR, [0, 0.175, 0.05], [0.058, 0.026, 0.045], 0.03);
    if (hair === 'long') for (const s of [-1, 1]) { g(HAIR, limb(hd(s * 0.07, 0.1, -0.02), hd(s * 0.085, -0.13, -0.015), 0.034, 0.03), 0.04); g(HAIR, limb(hd(s * 0.03, 0.08, -0.07), hd(s * 0.04, -0.17, -0.075), 0.05, 0.036), 0.05); }
    if (hair === 'tail') { g(HAIR, limb(hd(0, 0.14, -0.105), hd(0, 0.09, -0.155), 0.026, 0.032), 0.02); g(HAIR, limb(hd(0, 0.09, -0.155), hd(0, -0.06, -0.15), 0.031, 0.014), 0.02); } }
  // legs
  for (const [k, l] of (o.legs || [{ s: 1 }, { s: -1 }]).entries()) {
    const s = l.s, hip = up(s * 0.088, 0.9, 0), kn = l.k || V(s * 0.105, 0.5, 0.025), an = l.a || V(s * 0.115, 0.1, -0.02), ft = l.f || V(an[0] + s * 0.03, 0.045, an[2] + 0.15);
    g(PANTS, limb(hip, kn, 0.09 * W, 0.064), 0.05); g(PANTS, limb(kn, an, 0.064, 0.052), 0.03);
    g(SHOE, limb(V(an[0], an[1] - 0.045, an[2] - 0.025), ft, 0.043, 0.036), 0.02); g(SHOE, limb(V(an[0], an[1] - 0.01, an[2]), V(an[0], an[1] - 0.05, an[2] + 0.02), 0.046, 0.046), 0.03);
  }
  // arms
  for (const a of o.arms) {
    const s = a.s, sh = up(s * 0.192, 1.425, -0.006);
    g(TOP, limb(sh, a.e, 0.062, 0.05), 0.06);
    if (o.sleeve === 'short') { parts.pop(); const m = [0, 1, 2].map((i) => sh[i] + (a.e[i] - sh[i]) * 0.62); g(TOP, limb(sh, m, 0.064, 0.062), 0.06); g(SKIN, limb(m, a.e, 0.044, 0.04), 0.02); g(SKIN, limb(a.e, a.w, 0.041, 0.027), 0.03); }
    else { g(TOP, limb(a.e, a.w, 0.05, 0.037), 0.035); }
    hand((m, sp, k = 0.012) => g(m, sp, k), a.w, a.d, a.n, a.curl || 0, s, a.spread ?? 1);
  }
  const groups = [TOP, PANTS, SKIN, HAIR, SHOE, LIP];
  const eye = [-1, 1].map((s) => hd(s * 0.031, 0.092, 0.098));
  const f = (p, wantMat) => {
    const d = [9, 9, 9, 9, 9, 9];
    for (const q of parts) {
      const far = Math.hypot(p[0] - q.c[0], p[1] - q.c[1], p[2] - q.c[2]) - q.R;
      if (far > 0.14 && far > Math.min(...d) + 0.09) { continue; }
      d[q.m] = smin(d[q.m], q.f(p), q.k);
    }
    // eye sockets
    for (const e of eye) { const r = Math.hypot((p[0] - e[0]) * 0.8, (p[1] - e[1]) * 1.25, p[2] - e[2]) - 0.0165; d[SKIN] = -smin(-d[SKIN], r, 0.012); }
    if (Math.min(d[TOP], d[PANTS]) < 0.05) { // cloth: long folds, tighter toward the joints
      const n = (noise(p[0] * 9 + 3, p[1] * 5, p[2] * 9) - 0.5) * 0.017 + (noise(p[0] * 21, p[1] * 13 + 7, p[2] * 21) - 0.5) * 0.009;
      const r = Math.abs(noise(p[0] * 7 + p[1] * 9, p[1] * 15 - p[0] * 6, p[2] * 7 + 11) - 0.5) * -0.012;
      d[TOP] += n + r; d[PANTS] += n * 0.9 + r;
    }
    if (d[HAIR] < 0.03 && !/cap|beanie/.test(hair)) d[HAIR] += (noise(p[0] * 90, p[1] * 22, p[2] * 90) - 0.5) * 0.007;
    d[PANTS] -= 0; // the jacket hangs over the trousers: a clean step at the hem
    let m = 0, v = 9; for (const i of groups) if (d[i] < v) { v = d[i]; m = i; }
    return wantMat ? m : v;
  };
  return { f, parts };
}

// naive surface nets on a grid, only where the surface is
function mesh(fig, h) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of fig.parts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.c[i] - p.R - 0.03); hi[i] = Math.max(hi[i], p.c[i] + p.R + 0.03); }
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), id = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const val = new Float32Array(n[0] * n[1] * n[2]).fill(1), B = 6, at = (i, j, k) => [lo[0] + i * h, lo[1] + j * h, lo[2] + k * h];
  for (let k0 = 0; k0 < n[2]; k0 += B) for (let j0 = 0; j0 < n[1]; j0 += B) for (let i0 = 0; i0 < n[0]; i0 += B) {
    if (Math.abs(fig.f(at(i0 + B / 2, j0 + B / 2, k0 + B / 2))) > h * B * 1.25 + 0.03) { const s = fig.f(at(i0 + B / 2, j0 + B / 2, k0 + B / 2)) < 0 ? -1 : 1; if (s < 0) for (let k = k0; k < Math.min(k0 + B, n[2]); k++) for (let j = j0; j < Math.min(j0 + B, n[1]); j++) for (let i = i0; i < Math.min(i0 + B, n[0]); i++) val[id(i, j, k)] = -1; continue; }
    for (let k = k0; k < Math.min(k0 + B, n[2]); k++) for (let j = j0; j < Math.min(j0 + B, n[1]); j++) for (let i = i0; i < Math.min(i0 + B, n[0]); i++) val[id(i, j, k)] = fig.f(at(i, j, k));
  }
  const vid = new Int32Array(val.length).fill(-1), pos = [];
  for (let k = 0; k + 1 < n[2]; k++) for (let j = 0; j + 1 < n[1]; j++) for (let i = 0; i + 1 < n[0]; i++) {
    let c = 0, s = [0, 0, 0];
    const q = (a, b, d) => val[id(i + a, j + b, k + d)];
    for (const [a, b] of EDGES) { const va = q(...a), vb = q(...b); if (va < 0 === vb < 0) continue; const t = va / (va - vb); for (let x = 0; x < 3; x++) s[x] += a[x] + (b[x] - a[x]) * t; c++; }
    if (c) { vid[id(i, j, k)] = pos.length / 3; const P = at(i, j, k); pos.push(P[0] + (s[0] / c) * h, P[1] + (s[1] / c) * h, P[2] + (s[2] / c) * h); }
  }
  const idx = [], quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k + 1 < n[2]; k++) for (let j = 1; j + 1 < n[1]; j++) for (let i = 1; i + 1 < n[0]; i++) {
    const v = val[id(i, j, k)] < 0;
    if (v !== val[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !v);
    if (v !== val[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !v);
    if (v !== val[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !v);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
const EDGES = (() => { const l = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) l.push([[a & 1, (a >> 1) & 1, a >> 2], [(a | b) & 1, ((a | b) >> 1) & 1, (a | b) >> 2]]); return l; })();

// ---------- the poses ----------
const shootArms = (y, z = 0) => [ // a camera at the eye: one hand on the grip, one under the lens
  { s: -1, e: V(-0.245, 1.27 + y, 0.1 + z), w: V(-0.118, 1.6 + y, 0.135 + z), d: V(0.35, 0.62, 0.5), n: V(0.9, -0.2, 0.1), curl: 0.6 },
  { s: 1, e: V(0.17, 1.25 + y, 0.2 + z), w: V(0.05, 1.53 + y, 0.25 + z), d: V(-0.35, 0.7, 0.5), n: V(-0.4, 0.8, -0.3), curl: 0.62 },
];
export const POSES = {
  shootA: person({ arms: shootArms(0), hair: 'capback', head: { x: 0.02, y: 0 }, legs: [{ s: 1, a: V(0.16, 0.1, 0.12), k: V(0.13, 0.5, 0.1) }, { s: -1, a: V(-0.15, 0.1, -0.14), k: V(-0.12, 0.5, -0.02) }] }),
  shootB: person({ drop: 0.43, arms: shootArms(-0.43), hair: 'tail', build: 0.94, hood: true, legs: [{ s: 1, k: V(0.14, 0.5, 0.4), a: V(0.14, 0.1, 0.36) }, { s: -1, k: V(-0.12, 0.075, 0.06), a: V(-0.13, 0.1, -0.33), f: V(-0.13, 0.05, -0.42) }] }),
  shootC: person({ drop: 0.0, build: 1.07, arms: shootArms(0), hair: 'beanie', hood: false, legs: [{ s: 1, a: V(0.13, 0.1, 0.02) }, { s: -1, a: V(-0.17, 0.1, -0.05) }] }),
  cheer: person({ sleeve: 'short', hair: 'short', head: { x: -0.1, y: 0 }, hood: false, arms: [{ s: 1, e: V(0.33, 1.63, 0.05), w: V(0.3, 1.89, 0.08), d: V(0.05, 1, 0.05), n: V(0, 0, 1) }, { s: -1, e: V(-0.34, 1.6, 0.05), w: V(-0.35, 1.87, 0.1), d: V(-0.1, 1, 0.1), n: V(0, 0, 1) }] }),
  fist: person({ hair: 'long', build: 0.92, head: { x: -0.06, y: 0.15 }, arms: [{ s: 1, e: V(0.31, 1.6, 0.1), w: V(0.25, 1.86, 0.13), d: V(-0.05, 1, 0), n: V(0, 0.1, 1), curl: 1 }, { s: -1, e: V(-0.26, 1.15, 0.03), w: V(-0.2, 1.0, 0.24), d: V(0.1, -0.1, 1), n: V(0, -1, 0), curl: 0.45 }] }),
  phone: person({ hair: 'cap', head: { x: -0.08, y: 0 }, arms: [{ s: 1, e: V(0.22, 1.36, 0.24), w: V(0.085, 1.66, 0.35), d: V(-0.15, 0.9, 0.1), n: V(-1, 0, 0.1), curl: 0.42 }, { s: -1, e: V(-0.22, 1.36, 0.24), w: V(-0.085, 1.66, 0.35), d: V(0.15, 0.9, 0.1), n: V(1, 0, 0.1), curl: 0.42 }] }),
  clap: person({ sleeve: 'short', hair: 'tail', build: 0.96, hood: false, arms: [{ s: 1, e: V(0.29, 1.2, 0.14), w: V(0.1, 1.36, 0.33), d: V(-0.3, 0.8, 0.35), n: V(-1, -0.1, 0) }, { s: -1, e: V(-0.29, 1.2, 0.14), w: V(-0.1, 1.36, 0.33), d: V(0.3, 0.8, 0.35), n: V(1, -0.1, 0) }] }),
};

function build(target, out) {
  const list = [], chunks = []; let off = 0;
  const push = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); const o = off; chunks.push(b); off += b.length; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; };
  for (const [name, fig] of Object.entries(POSES)) {
    const m = cache[name] || (cache[name] = mesh(fig, 0.0085)), e = 0.003;
    const nv = m.pos.length / 3, nrm = new Float32Array(nv * 3), mat = new Uint8Array(nv), ao = new Uint8Array(nv), attr = new Float32Array(nv * 4);
    if (!m.nrm) {
      for (let i = 0; i < nv; i++) {
        const p = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], g = [0, 1, 2].map((a) => { const u = p.slice(), w = p.slice(); u[a] += e; w[a] -= e; return fig.f(u) - fig.f(w); }), l = len(g) || 1;
        for (let a = 0; a < 3; a++) nrm[i * 3 + a] = g[a] / l;
        mat[i] = fig.f(p, true);
        let occ = 0; for (const [s, w] of [[0.012, 0.35], [0.03, 0.3], [0.07, 0.22], [0.14, 0.13]]) occ += w * cl(1 - fig.f([0, 1, 2].map((a) => p[a] + nrm[i * 3 + a] * s)) / s);
        ao[i] = Math.round(255 * cl(1 - occ * 1.15));
      }
      Object.assign(m, { nrm, mat, ao });
    }
    for (let i = 0; i < nv; i++) { for (let a = 0; a < 3; a++) attr[i * 4 + a] = m.nrm[i * 3 + a]; attr[i * 4 + 3] = m.mat[i] * 4; }
    const [ix] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, attr, 4, [0.35, 0.35, 0.35, 1.0], null, target * 3, 0.05);
    const map = new Int32Array(nv).fill(-1), keep = []; for (const i of ix) if (map[i] < 0) { map[i] = keep.length; keep.push(i); }
    const P = new Int16Array(keep.length * 4), N = new Int8Array(keep.length * 4), I = new Uint16Array(ix.length);
    keep.forEach((i, j) => { for (let a = 0; a < 3; a++) { P[j * 4 + a] = Math.round(m.pos[i * 3 + a] * 10000); N[j * 4 + a] = Math.round(m.nrm[i * 3 + a] * 127); } P[j * 4 + 3] = m.mat[i] * 256 + m.ao[i]; });
    ix.forEach((v, j) => { I[j] = map[v]; });
    list.push({ name, verts: keep.length, tris: ix.length / 3, p: push(P), n: push(N), i: push(I) });
  }
  const head = Buffer.from(JSON.stringify(list)), pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32), size = Buffer.alloc(4); size.writeUInt32LE(head.length + pad.length);
  const all = Buffer.concat([size, head, pad, ...chunks]); writeFileSync(out, all);
  console.log(out, (all.length / 1024).toFixed(0) + ' KB', list.map((l) => `${l.name}:${l.tris}`).join(' '));
}
const cache = {}, dir = process.argv[2] || '.';
build(9000, `${dir}/figures-hi.bin`);
build(2200, `${dir}/figures-lo.bin`);
