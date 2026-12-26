// Esports hardware modelled on the real thing: a racing-style gaming chair, a thin-bezel gaming monitor,
// a tenkeyless keyboard with real keycaps over a lit plate, an ergonomic mouse and a stitched desk mat.
// Each builder returns geometry lists per material in a local frame (the same pattern as the stage's
// chair() and deskSet()), so the main site can merge them, the tournament can instance them and the
// booth can wrap them in meshes. `detail` 1 = PC, 0 = phones and built-in graphics.
//
// Materials, by key:
//   L  black leather          Pn  leather side panels (team colour)   A  stitching and RGB (lit)
//   P  satin black plastic    Mt  dark metal                          Kc keycaps
//   S  monitor screen (uv 0..1, same size as before)   K  lit keyboard plate   Pd desk mat
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const rb = (w, h, d, r, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
const mv = (g, x, y, z, rx = 0, ry = 0, rz = 0) => {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
};
const cyl = (r0, r1, h, seg) => new THREE.CylinderGeometry(r0, r1, h, seg);

// narrow one end of a part along an axis (legs that thin toward the caster, keycaps that narrow at the top)
function taper(g, axis, a0, a1, s0, s1, scaleAxes) {
  const p = g.attributes.position;
  const ai = { x: 0, y: 1, z: 2 }[axis];
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getComponent(i, ai) - a0) / (a1 - a0)));
    const s = s0 + (s1 - s0) * t;
    for (const ax of scaleAxes) p.setComponent(i, { x: 0, y: 1, z: 2 }[ax], p.getComponent(i, { x: 0, y: 1, z: 2 }[ax]) * s);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

// box-projected uvs in metres, so one leather grain texture reads the same on every part
export function boxUV(g, size = 0.06) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / size;
    uv[i * 2 + 1] = v / size;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// a smooth outline from (x, y) points mirrored about x = 0 (right half given, bottom to top)
function mirroredShape(half, count = 32) {
  const right = half.map(([x, y]) => new THREE.Vector2(x, y));
  const left = half.slice().reverse().map(([x, y]) => new THREE.Vector2(-x, y));
  const pts = new THREE.SplineCurve([...right, ...left.slice(1)]).getSpacedPoints(count);
  pts.pop(); // the spline ends where it starts
  const s = new THREE.Shape();
  s.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i].x, pts[i].y);
  s.closePath();
  return s;
}
function slot(cx, cy, w, h) {
  const p = new THREE.Path();
  const r = w / 2;
  p.moveTo(cx - r, cy - h / 2 + r);
  p.lineTo(cx - r, cy + h / 2 - r);
  p.absarc(cx, cy + h / 2 - r, r, Math.PI, 0, true);
  p.lineTo(cx + r, cy - h / 2 + r);
  p.absarc(cx, cy - h / 2 + r, r, 0, Math.PI, true);
  return p;
}
function extrude(shape, depth, bevel, detail) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.85,
    bevelSegments: detail ? 2 : 1, curveSegments: detail ? 6 : 3, steps: 1,
  });
  g.translate(0, 0, -depth / 2);
  // smooth shading across the cushion's curves and bevels, hard only at real corners
  return toCreasedNormals(g, 0.9);
}
// stitching: a fine thread line along points, a touch proud of the surface
function seam(points, r, detail) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return new THREE.TubeGeometry(curve, detail ? Math.max(12, points.length * 4) : Math.max(6, points.length * 2), r, 3, false);
}

// ---------------------------------------------------------------- chair
// Racing-style: black centre column with harness slots, team-colour side bolsters angled in like a
// bucket seat, contrast stitching, neck and lumbar pillows, 4D armrests, gas lift in a sleeve, a
// five-star base with tapered legs and twin-wheel casters. +z faces the desk; seat top ~0.5 m.
export function gamingChair({ detail = 1 } = {}) {
  const L = [], Pn = [], A = [], P = [], Mt = [];
  const rs = detail ? 2 : 1; // rounding segments on the cushions
  const n = detail ? 48 : 22; // outline points

  // ---- base: five tapered legs, hub, casters
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + 0.3;
    const leg = taper(rb(0.054, 0.046, 0.3, 0.014, 1), 'z', -0.15, 0.15, 1, 0.62, ['x', 'y']);
    leg.translate(0, 0, 0.15);
    mv(leg, 0, 0, 0, 0.11, 0, 0); // sloping down toward the caster
    leg.translate(0, 0.095, 0.035);
    leg.rotateY(a);
    Mt.push(leg);
    const tip = new THREE.Vector3(Math.sin(a) * 0.335, 0, Math.cos(a) * 0.335);
    // caster: stem, hood, twin wheels
    Mt.push(mv(cyl(0.006, 0.006, 0.03, 8), tip.x, 0.06, tip.z));
    const hood = new THREE.SphereGeometry(0.03, detail ? 10 : 6, detail ? 4 : 2, 0, Math.PI, 0, Math.PI / 2);
    hood.scale(1, 0.75, 1.15);
    P.push(mv(hood, tip.x, 0.03, tip.z, 0, a + Math.PI / 2, 0));
    for (const s of [-1, 1]) {
      const w = cyl(0.024, 0.024, 0.012, detail ? 14 : 8);
      w.rotateZ(Math.PI / 2);
      w.rotateY(a + Math.PI / 2);
      w.translate(tip.x + Math.cos(a) * s * 0.011, 0.024, tip.z - Math.sin(a) * s * 0.011);
      P.push(w);
    }
  }
  Mt.push(mv(cyl(0.055, 0.064, 0.07, detail ? 24 : 12), 0, 0.105, 0));
  // gas lift: chrome rod, telescopic sleeve
  Mt.push(mv(cyl(0.014, 0.014, 0.16, 12), 0, 0.36, 0));
  P.push(mv(cyl(0.028, 0.034, 0.08, detail ? 20 : 10), 0, 0.18, 0));
  P.push(mv(cyl(0.025, 0.029, 0.07, detail ? 20 : 10), 0, 0.255, 0));
  // tilt mechanism and its levers
  Mt.push(mv(rb(0.24, 0.045, 0.26, 0.012, 1), 0, 0.44, 0));
  Mt.push(mv(cyl(0.006, 0.006, 0.16, 8), 0.16, 0.43, 0.06, 0, 0, Math.PI / 2));
  P.push(mv(rb(0.03, 0.022, 0.03, 0.008, 1), 0.245, 0.43, 0.06));

  // ---- seat: black centre cushion, team-colour thigh bolsters, shell underneath
  P.push(mv(rb(0.5, 0.04, 0.5, 0.016, rs), 0, 0.475, 0.0));
  L.push(mv(rb(0.32, 0.075, 0.47, 0.03, rs), 0, 0.525, 0.015));
  for (const s of [-1, 1]) {
    const b = rb(0.1, 0.11, 0.5, 0.04, rs);
    b.rotateZ(-s * 0.32);
    b.rotateX(-0.06);
    Pn.push(mv(b, s * 0.205, 0.545, 0.01));
  }
  // seat stitching: two lines along the centre cushion, one across the front
  const seatTop = 0.5625 + 0.002;
  for (const s of [-1, 1]) A.push(seam([[s * 0.135, seatTop, -0.2], [s * 0.138, seatTop, 0.0], [s * 0.135, seatTop, 0.2]], 0.0022, detail));
  A.push(seam([[-0.13, seatTop, 0.2], [0, seatTop + 0.001, 0.205], [0.13, seatTop, 0.2]], 0.0022, detail));

  // ---- armrests: post, cover, soft pad
  for (const s of [-1, 1]) {
    Mt.push(mv(rb(0.03, 0.012, 0.14, 0.004, 1), s * 0.2, 0.452, 0.0));
    P.push(mv(rb(0.042, 0.21, 0.065, 0.014, 1), s * 0.29, 0.56, -0.02));
    L.push(mv(rb(0.095, 0.03, 0.27, 0.014, rs), s * 0.29, 0.675, 0.0));
  }

  // ---- backrest: shell, centre column with harness slots, bolsters with shoulder wings, pillows
  const back = { L: [], Pn: [], A: [], P: [] };
  const centre = mirroredShape([[0.0, 0.0], [0.14, 0.0], [0.155, 0.14], [0.145, 0.34], [0.155, 0.56], [0.135, 0.66], [0.13, 0.77], [0.12, 0.835], [0.085, 0.868], [0.0, 0.878]], n);
  centre.holes.push(slot(-0.082, 0.735, 0.034, 0.075), slot(0.082, 0.735, 0.034, 0.075));
  back.L.push(mv(extrude(centre, 0.05, 0.02, detail), 0, 0, 0.0));
  // shell behind it, a little larger, with the same slots
  const shell = mirroredShape([[0.0, -0.01], [0.25, -0.01], [0.27, 0.12], [0.23, 0.33], [0.29, 0.55], [0.25, 0.63], [0.16, 0.67], [0.15, 0.78], [0.135, 0.855], [0.09, 0.89], [0.0, 0.898]], n);
  shell.holes.push(slot(-0.082, 0.735, 0.034, 0.075), slot(0.082, 0.735, 0.034, 0.075));
  back.P.push(mv(extrude(shell, 0.014, 0.006, detail), 0, 0, -0.052));
  // side bolsters: hinge on the centre column's edge, angled forward; the top flares into the wing
  for (const s of [-1, 1]) {
    const half = [[0, 0.02], [0.1, 0.03], [0.12, 0.13], [0.085, 0.32], [0.13, 0.52], [0.11, 0.6], [0.04, 0.635], [0, 0.63]];
    const sh = new THREE.Shape();
    const pts = new THREE.SplineCurve(half.map(([x, y]) => new THREE.Vector2(s * x, y))).getSpacedPoints(detail ? 26 : 14);
    sh.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i].x, pts[i].y);
    sh.closePath(); // (ExtrudeGeometry fixes the winding of either side)
    const b = extrude(sh, 0.075, 0.028, detail);
    b.rotateY(-s * 0.46);
    back.Pn.push(mv(b, s * 0.15, 0, 0.012));
  }
  // stitching: down both sides of the centre column, across at the shoulders
  const zf = 0.025 + 0.02 + 0.002;
  for (const s of [-1, 1]) back.A.push(seam([[s * 0.118, 0.04, zf], [s * 0.128, 0.2, zf], [s * 0.12, 0.38, zf], [s * 0.126, 0.56, zf]], 0.0022, detail));
  back.A.push(seam([[-0.12, 0.6, zf], [0, 0.606, zf], [0.12, 0.6, zf]], 0.0022, detail));
  // pillows: neck (below the slots) and lumbar
  back.L.push(mv(rb(0.22, 0.095, 0.07, 0.035, rs + 1), 0, 0.64, 0.068));
  back.L.push(mv(rb(0.28, 0.15, 0.075, 0.04, rs + 1), 0, 0.17, 0.07));
  // lean back about the seat's rear edge
  for (const key of ['L', 'Pn', 'A', 'P']) {
    for (const g of back[key]) { g.rotateX(-0.17); g.translate(0, 0.52, -0.215); }
  }
  L.push(...back.L); Pn.push(...back.Pn); A.push(...back.A); P.push(...back.P);
  // the backrest's mounting bracket down to the mechanism
  Mt.push(mv(rb(0.07, 0.2, 0.025, 0.008, 1), 0, 0.5, -0.25, -0.17));

  for (const g of [...L, ...Pn]) boxUV(g, 0.07);
  return { L, Pn, A, P, Mt };
}

// ---------------------------------------------------------------- monitor
// 27-inch gaming monitor: three thin bezels and a chin with a small light, an angular back housing with
// vents and an RGB ring, a height column on a V-shaped base. The screen keeps the old size (0.604 x
// 0.344) and orientation so the stations' screen textures still fit. `curved` bends it to 1500R.
const SCR_W = 0.604, SCR_H = 0.344;
function bend(g, R) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, p.getZ(i) + (x * x) / (2 * R));
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}
export function gamingMonitor({ curved = false, detail = 1 } = {}) {
  const P = [], Mt = [], S = [], A = [];
  const head = { P: [], Mt: [], S: [], A: [] };
  const segX = curved ? (detail ? 24 : 12) : 1;
  // front frame: bezels 6 mm, chin 18 mm
  const fw = SCR_W + 0.012, fh = SCR_H + 0.006 + 0.018;
  const frame = curved ? new THREE.BoxGeometry(fw, fh, 0.012, segX, 1, 1) : rb(fw, fh, 0.012, 0.004);
  frame.translate(0, -0.006, 0);
  head.P.push(frame);
  const scr = new THREE.PlaneGeometry(SCR_W, SCR_H, segX, 1);
  scr.translate(0, 0.0, 0.0062);
  head.S.push(scr);
  // chin light
  head.A.push(mv(new THREE.BoxGeometry(0.03, 0.0022, 0.001), 0, -SCR_H / 2 - 0.0095, 0.0064));
  // thin back panel tapering into the housing
  const bp = curved ? new THREE.BoxGeometry(SCR_W - 0.03, SCR_H - 0.03, 0.012, segX, 1, 1) : rb(SCR_W - 0.03, SCR_H - 0.03, 0.012, 0.006);
  bp.translate(0, -0.004, -0.011);
  head.P.push(bp);
  // angular housing (a flattened hexagon) with vents and the ring
  const hx = new THREE.Shape();
  [[-0.17, -0.11], [0.17, -0.11], [0.2, -0.02], [0.15, 0.1], [-0.15, 0.1], [-0.2, -0.02]].forEach(([x, y], i) => (i ? hx.lineTo(x, y) : hx.moveTo(x, y)));
  hx.closePath();
  const housing = extrude(hx, 0.022, 0.008, detail);
  housing.translate(0, -0.02, -0.032);
  head.P.push(housing);
  for (let i = 0; i < 7; i++) head.Mt.push(mv(new THREE.BoxGeometry(0.028, 0.004, 0.002), -0.105 + i * 0.035, 0.055, -0.0515));
  const ring = new THREE.TorusGeometry(0.058, 0.0045, detail ? 6 : 4, detail ? 40 : 20);
  head.A.push(mv(ring, 0, -0.025, -0.0545));
  if (curved) for (const key of ['P', 'S', 'A']) head[key].forEach((g) => { if (g.attributes.position.count > 8) bend(g, 1.5); });
  for (const key of ['P', 'Mt', 'S', 'A']) {
    for (const g of head[key]) { g.rotateX(-0.06); g.translate(0, 0.37, -0.02); }
  }
  P.push(...head.P); Mt.push(...head.Mt); S.push(...head.S); A.push(...head.A);
  // stand: column with a cable hole, mount, V-shaped base
  Mt.push(mv(rb(0.055, 0.3, 0.028, 0.01), 0, 0.2, -0.105, -0.12));
  P.push(mv(rb(0.026, 0.05, 0.004, 0.002), 0, 0.16, -0.0885, -0.12)); // cable hole trim
  Mt.push(mv(rb(0.09, 0.07, 0.02, 0.008), 0, 0.345, -0.085, -0.06));
  for (const s of [-1, 1]) {
    const leg = taper(rb(0.05, 0.014, 0.22, 0.006), 'z', -0.11, 0.11, 1.15, 0.75, ['x']);
    leg.translate(0, 0, 0.11);
    leg.rotateY(s * 0.62);
    Mt.push(mv(leg, 0, 0.007, -0.12));
  }
  Mt.push(mv(cyl(0.035, 0.04, 0.016, detail ? 20 : 10), 0, 0.008, -0.12));
  return { P, Mt, S, A };
}

// ---------------------------------------------------------------- keyboard
// Tenkeyless: aluminium-look top case, real keycaps (tapered, sculpted rows) over the lit plate; the
// plate shows between the keys. Keyboard centre at the origin, top of case at y ~0.022.
const U = 0.0191;
const ROWS = [
  // [row z (towards the player is +), keys as [width in units, gap before]]
  [-0.048, [[1, 0], [1, 1], [1, 0], [1, 0], [1, 0], [1, 0.5], [1, 0], [1, 0], [1, 0], [1, 0.5], [1, 0], [1, 0], [1, 0], [1, 0.25], [1, 0], [1, 0]]],
  [-0.026, [[1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [2, 0], [1, 0.25], [1, 0], [1, 0]]],
  [-0.007, [[1.5, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1.5, 0], [1, 0.25], [1, 0], [1, 0]]],
  [0.012, [[1.75, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [2.25, 0]]],
  [0.031, [[2.25, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [2.75, 0], [1, 1.25]]],
  [0.05, [[1.25, 0], [1.25, 0], [1.25, 0], [6.25, 0], [1.25, 0], [1.25, 0], [1.25, 0], [1.25, 0], [1, 0.25], [1, 0], [1, 0]]],
];
export function gamingKeyboard({ detail = 1 } = {}) {
  const P = [], Kc = [], K = [], A = [];
  const W = 0.36, D = 0.128;
  P.push(mv(rb(W, 0.02, D, 0.007, detail ? 2 : 1), 0, 0.01, 0));
  // lit plate just under the keycaps
  const plate = new THREE.PlaneGeometry(W - 0.014, D - 0.014);
  plate.rotateX(-Math.PI / 2);
  plate.translate(0, 0.0205, 0);
  K.push(plate);
  // underglow along the front edge
  A.push(mv(new THREE.BoxGeometry(W - 0.03, 0.002, 0.002), 0, 0.003, D / 2 + 0.0008));
  const x0 = -(18.25 * U) / 2; // a tenkeyless row is 18.25 units wide
  ROWS.forEach(([z, keys], r) => {
    let x = x0;
    for (const [w, gap] of keys) {
      x += gap * U;
      const kw = w * U - 0.0028, kd = U - 0.0028;
      const cap = new THREE.BoxGeometry(kw, 0.0085, kd);
      taper(cap, 'y', -0.00425, 0.00425, 1, 0.78, ['x', 'z']);
      // sculpted rows: the cap tops tilt toward the typist on the near rows and away on the far ones
      cap.rotateX((r - 3) * 0.05);
      cap.translate(x + (w * U) / 2, 0.0245 + Math.abs(r - 3) * 0.0006, z);
      Kc.push(cap);
      x += w * U;
    }
  });
  return { P, Kc, K, A };
}

// What is printed on the caps, laid out over the whole board seen from above (white on black).
const LEGENDS = [
  'Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Prt Scr Pau', '` 1 2 3 4 5 6 7 8 9 0 - = Back Ins Hm PgU', 'Tab Q W E R T Y U I O P [ ] \\ Del End PgD',
  "Caps A S D F G H J K L ; ' Enter", 'Shift Z X C V B N M , . / Shift \u2191', 'Ctrl Win Alt _ Alt Fn Menu Ctrl \u2190 \u2193 \u2192',
].map((r) => r.split(' '));
export const KEYBOARD = { w: 0.36, d: 0.128 };
export function keyLegends() {
  const c = document.createElement('canvas'), k = 2048 / KEYBOARD.w;
  c.width = 2048; c.height = 728;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  ROWS.forEach(([z, keys], r) => {
    let x = -(18.25 * U) / 2;
    keys.forEach(([w, gap], i) => {
      x += gap * U;
      const t = LEGENDS[r][i];
      g.font = `700 ${t.length > 1 ? 24 : 46}px "Archivo HR", sans-serif`;
      if (t !== '_') g.fillText(t, (x + (w * U) / 2 + KEYBOARD.w / 2) * k, (z + KEYBOARD.d / 2) * k);
      x += w * U;
    });
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- mouse
// Ergonomic right-handed shape (humped toward the back, flat base), split buttons, scroll wheel, side
// buttons and a light at the back. Centre at the origin, +z toward the cable end (away from the player).
export function gamingMouse({ detail = 1 } = {}) {
  const P = [], Mt = [], A = [];
  const body = new THREE.SphereGeometry(1, detail ? 22 : 12, detail ? 12 : 7);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    y = Math.max(y, -0.15);
    // hump behind the middle, slimmer waist, a slight right-hand lean
    const hump = 1 + 0.28 * Math.exp(-((z + 0.25) ** 2) * 3);
    x *= 0.033 * (1 - 0.12 * Math.exp(-(z * z) * 6));
    y = (y + 0.15) * 0.026 * hump;
    z *= 0.062;
    x -= y * 0.12;
    p.setXYZ(i, x, y, z);
  }
  p.needsUpdate = true;
  body.computeVertexNormals();
  P.push(body);
  // button split and wheel
  Mt.push(mv(new THREE.BoxGeometry(0.0016, 0.004, 0.034), 0, 0.0255, 0.034));
  const wheel = cyl(0.0075, 0.0075, 0.0055, 16);
  wheel.rotateZ(Math.PI / 2);
  Mt.push(mv(wheel, 0, 0.026, 0.036));
  for (const z of [-0.0, 0.016]) P.push(mv(rb(0.004, 0.009, 0.013, 0.002), -0.034, 0.02, z));
  A.push(mv(new THREE.BoxGeometry(0.018, 0.0035, 0.0015), 0, 0.016, -0.061));
  // the whole mouse faces the player: its buttons toward -z in the desk frame
  for (const g of [...P, ...Mt, ...A]) g.rotateY(Math.PI);
  return { P, Mt, A };
}

// ---------------------------------------------------------------- headset
// Closed-back gaming headset lying on the desk: padded band, yokes, cups with leatherette cushions and
// an RGB ring on each cup. Centre at the origin, band toward -z.
export function gamingHeadset({ detail = 1 } = {}) {
  const P = [], L = [], Mt = [], A = [];
  const seg = detail ? 20 : 10;
  for (const s of [-1, 1]) {
    // cup lying with its outer face up
    P.push(mv(cyl(0.045, 0.047, 0.032, seg), s * 0.075, 0.016, 0.0));
    const cushion = new THREE.TorusGeometry(0.036, 0.012, detail ? 6 : 4, seg);
    cushion.rotateX(Math.PI / 2);
    L.push(mv(cushion, s * 0.075, 0.004, 0.0));
    const ring = new THREE.TorusGeometry(0.03, 0.0025, 3, seg);
    ring.rotateX(Math.PI / 2);
    A.push(mv(ring, s * 0.075, 0.0325, 0.0));
    // yoke up to the band
    Mt.push(mv(rb(0.008, 0.05, 0.012, 0.003, 1), s * 0.075, 0.017, -0.055, -1.5));
  }
  // the band lies back on the desk behind the cups, the way a headset is put down
  const band = new THREE.TorusGeometry(0.075, 0.009, detail ? 6 : 4, detail ? 24 : 12, Math.PI);
  band.rotateX(-1.5);
  P.push(mv(band, 0, 0.013, -0.07));
  const pad = new THREE.TorusGeometry(0.068, 0.007, 4, detail ? 18 : 10, Math.PI * 0.6);
  pad.rotateZ(Math.PI * 0.2);
  pad.rotateX(-1.5);
  L.push(mv(pad, 0, 0.013, -0.07));
  return { P, L, Mt, A };
}

// ---------------------------------------------------------------- desk set
// One seat's desk top: monitor, keyboard, mouse on a stitched desk mat. Desk surface at y = 0; +z toward
// the player. Same footprint and screen placement as the old deskSet().
export function gamingDeskSet({ detail = 1, curved = false, headset = true } = {}) {
  const out = { P: [], Mt: [], S: [], K: [], Kc: [], A: [], Pd: [], L: [] };
  const push = (src, dx, dy, dz, ry = 0) => {
    for (const key of Object.keys(src)) {
      for (const g of src[key]) { if (ry) g.rotateY(ry); g.translate(dx, dy, dz); out[key].push(g); }
    }
  };
  push(gamingMonitor({ curved, detail }), 0, 0, 0.0);
  push(gamingKeyboard({ detail }), -0.06, 0.003, 0.27, 0.03);
  push(gamingMouse({ detail }), 0.29, 0.003, 0.28, -0.08);
  if (headset) push(gamingHeadset({ detail }), -0.37, 0, 0.17, 0.5);
  // desk mat with a stitched edge
  out.Pd.push(mv(rb(0.86, 0.003, 0.3, 0.0015, 1), 0.08, 0.0015, 0.27));
  const e = 0.006, y = 0.0032, x0 = 0.08 - 0.43 + e, x1 = 0.08 + 0.43 - e, z0 = 0.27 - 0.15 + e, z1 = 0.27 + 0.15 - e;
  out.A.push(mv(new THREE.BoxGeometry(x1 - x0, 0.0006, 0.0018), (x0 + x1) / 2, y, z0));
  out.A.push(mv(new THREE.BoxGeometry(x1 - x0, 0.0006, 0.0018), (x0 + x1) / 2, y, z1));
  out.A.push(mv(new THREE.BoxGeometry(0.0018, 0.0006, z1 - z0), x0, y, (z0 + z1) / 2));
  out.A.push(mv(new THREE.BoxGeometry(0.0018, 0.0006, z1 - z0), x1, y, (z0 + z1) / 2));
  return out;
}

// ---------------------------------------------------------------- materials
// Leather grain as a normal map (fine pores and creases), drawn once.
let grainTex = null;
export function leatherGrain() {
  if (grainTex) return grainTex;
  const N = 256;
  const h = new Float32Array(N * N);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // pores: many small soft dimples; creases: a few long soft lines
  for (let k = 0; k < 2600; k++) {
    const cx = rnd() * N, cy = rnd() * N, r = 1.2 + rnd() * 2.6, d = 0.4 + rnd() * 0.6;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const q = (x * x + y * y) / (r * r);
      if (q < 1) { const ix = (Math.floor(cx + x) + N) % N, iy = (Math.floor(cy + y) + N) % N; h[iy * N + ix] -= d * (1 - q) * (1 - q); }
    }
  }
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const hx = h[y * N + ((x + 1) % N)] - h[y * N + ((x - 1 + N) % N)];
    const hy = h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x];
    const nx = -hx * 0.9, ny = -hy * 0.9, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    const i = (y * N + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255;
    img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grainTex = new THREE.CanvasTexture(c);
  grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping;
  grainTex.repeat.set(3.2, 3.2); // real grain is a millimetre or two, not a hammered dent
  grainTex.anisotropy = 8;
  return grainTex;
}

// team colours for the duo stations: hardware lights, stitching and chair bolsters
export const TEAM_KITS = [
  0x9d00ff, 0x2f7dff, 0x22e3c7, 0xff3d9a, 0xffb02e,
  0xff2a40, 0x21e07a, 0xd7defc, 0xff7a1a, 0x3fd0ff,
];
// keycaps per team: dark, light or tinted
export const TEAM_KEYCAPS = [0x15161c, 0x15161c, 0xd9dde8, 0x15161c, 0x2a2416, 0x15161c, 0xd9dde8, 0x1d2233, 0x15161c, 0xd9dde8];
