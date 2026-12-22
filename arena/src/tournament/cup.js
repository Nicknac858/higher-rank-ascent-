// The championship cup (v2.2): the trophy from the owner's own proposal artwork, built in 3D.
// A faceted blue crystal held in polished chrome: six blade ribs rising into horns, chevron bands down
// every face, crossed bands at the waist, on a black marble base. It turns slowly; light crawls
// through veins inside the crystal and fires like lightning.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIM } from '../arena.js';
import { shockMaterial, nameplate } from './trophy.js';
import { worn } from './real.js';

const PED_TOP = DIM.stageH + 0.32;
const SCALE = 1.0;
const N = 6; // faces of the cup
const LIFT = 0.16; // the marble block is this much taller than the first build
const Y0 = 1.02 + LIFT; // where the crystal starts (above the stem collar)
const Y1 = 3.3 + LIFT; // the rim
const HORN = 0.6; // how far the ribs rise above the rim
const H_TOTAL = Y1 + HORN;
const TAU = Math.PI * 2;

// the cup's outline: [height 0..1, radius at the ribs]
const PROF = [[-0.1, 0.33], [0, 0.3], [0.1, 0.215], [0.22, 0.25], [0.42, 0.45], [0.62, 0.7], [0.82, 0.93], [1.0, 1.06], [1.1, 1.12]];
function rAt(t) {
  let i = 1;
  while (i < PROF.length - 3 && t > PROF[i + 1][0]) i++;
  const [p0, p1, p2, p3] = [PROF[i - 1], PROF[i], PROF[i + 1], PROF[i + 2]];
  const u = (t - p1[0]) / (p2[0] - p1[0]);
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * (p2[0] - p1[0]);
  const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * (p2[0] - p1[0]);
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * m2;
}
const yAt = (t) => Y0 + t * (Y1 - Y0);
const ang = (i) => ((i + 0.5) / N) * TAU; // rib i
const vertexPt = (i, t, scale = 1, out = 0) => {
  const r = rAt(t) * scale + out;
  return new THREE.Vector3(r * Math.sin(ang(i)), yAt(t), r * Math.cos(ang(i)));
};
const faceNormal = (i) => new THREE.Vector3(Math.sin(((i + 1) / N) * TAU), 0, Math.cos(((i + 1) / N) * TAU));
// a point on face i (between ribs i and i+1): s across, t up, lift = out of the face
const facePt = (i, s, t, lift = 0, scale = 1) => vertexPt(i, t, scale).lerp(vertexPt(i + 1, t, scale), s).addScaledVector(faceNormal(i), lift);

// collects triangles; every face is turned to look away from its `inside` point
function mesher() {
  const pos = [];
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), c = new THREE.Vector3();
  const put = (p) => pos.push(p.x, p.y, p.z);
  const api = {
    tri(a, b, c3, inside) {
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c3, a));
      c.copy(a).add(b).add(c3).multiplyScalar(1 / 3).sub(inside);
      if (n.dot(c) < 0) { put(a); put(c3); put(b); } else { put(a); put(b); put(c3); }
    },
    quad(a, b, c4, d, inside) { api.tri(a, b, c4, inside); api.tri(a, c4, d, inside); },
    build(crease = 0.5) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return crease ? toCreasedNormals(g, crease) : g;
    },
  };
  return api;
}

// a raised chrome band on face i: a ridge with two sloped sides, following path(u) = [s, t]
function band(m, i, path, segs, bw, h, lift = 0) {
  const at = (u) => {
    const [s, t] = path(u);
    return {
      b: facePt(i, s, t - bw / 2, lift), t: facePt(i, s, t + bw / 2, lift), r: facePt(i, s, t, lift + h),
      bi: facePt(i, s, t - bw / 2, -0.07), ti: facePt(i, s, t + bw / 2, -0.07), in: facePt(i, s, t, -0.3),
    };
  };
  let p = at(0);
  for (let k = 1; k <= segs; k++) {
    const q = at(k / segs);
    m.quad(p.b, q.b, q.r, p.r, p.in);
    m.quad(p.r, q.r, q.t, p.t, p.in);
    m.quad(p.bi, q.bi, q.b, p.b, p.r);
    m.quad(p.t, q.t, q.ti, p.ti, p.r);
    p = q;
  }
}

// v4: the shield on every face (slide 1 of the proposal): a peaked frame rising above the rim with a
// ridged pane of the same crystal in it. Points are [across the face 0..1, metres above the rim].
const SHIELD = [[0.5, 0.4], [0.84, 0.17], [0.8, -0.2], [0.5, -0.56], [0.2, -0.2], [0.16, 0.17]];
function shieldPt(i, s, y, lift) {
  const t = 1 + y / (Y1 - Y0);
  if (t <= 1) return facePt(i, s, t, lift);
  const out = (rAt(1) - rAt(0.94)) / (0.06 * (Y1 - Y0)); // carry on at the slope the face has at the rim
  return facePt(i, s, 1, lift + y * out * 0.8).add(new THREE.Vector3(0, y, 0));
}
function cupGeometry(fine, v4 = false) {
  const L = fine ? 22 : 14;
  // ---- the crystal: a six-sided stone following the outline, with a cut crown on top ----
  const cm = mesher();
  const CS = 0.955; // the stone sits just inside the chrome
  const axis = (y) => new THREE.Vector3(0, y, 0);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < L; k++) {
      const t0 = -0.02 + (k / L) * 1.02, t1 = -0.02 + ((k + 1) / L) * 1.02;
      cm.quad(vertexPt(i, t0, CS), vertexPt(i + 1, t0, CS), vertexPt(i + 1, t1, CS), vertexPt(i, t1, CS), axis(yAt((t0 + t1) / 2)));
    }
  }
  const capR = 0.6, capY = Y1 + 0.2;
  const cap = (i) => new THREE.Vector3(capR * Math.sin(ang(i)), capY, capR * Math.cos(ang(i)));
  const apex = new THREE.Vector3(0, capY + 0.07, 0);
  for (let i = 0; i < N; i++) {
    cm.quad(vertexPt(i, 1, CS), vertexPt(i + 1, 1, CS), cap(i + 1), cap(i), axis(Y1 - 0.4));
    cm.tri(cap(i), cap(i + 1), apex, axis(Y1 - 0.4));
  }
  if (v4) {
    for (let i = 0; i < N; i++) {
      const inner = SHIELD.map(([x, y]) => [0.5 + (x - 0.5) * 0.84, -0.06 + (y + 0.06) * 0.86]);
      const rim = inner.map(([x, y]) => shieldPt(i, x, y, 0.065));
      const top = shieldPt(i, 0.5, inner[0][1] - 0.13, 0.15), low = shieldPt(i, 0.5, inner[3][1] + 0.2, 0.15);
      const deep = shieldPt(i, 0.5, -0.05, -0.6);
      cm.tri(rim[0], rim[1], top, deep); cm.quad(rim[1], rim[2], low, top, deep); cm.tri(rim[2], rim[3], low, deep);
      cm.tri(rim[3], rim[4], low, deep); cm.quad(rim[4], rim[5], top, low, deep); cm.tri(rim[5], rim[0], top, deep);
    }
  }
  const crystal = cm.build(v4 ? 0.2 : 0.5);

  // ---- the chrome ----
  const m = mesher();
  const tips = [];
  for (let i = 0; i < N; i++) {
    const er = new THREE.Vector3(Math.sin(ang(i)), 0, Math.cos(ang(i)));
    const et = new THREE.Vector3(Math.cos(ang(i)), 0, -Math.sin(ang(i)));
    // blade rib up the edge, then the horn above the rim
    const ring = (C, w, p) => ({
      C,
      inn: C.clone().addScaledVector(er, -0.04), l: C.clone().addScaledVector(et, -w / 2), r: C.clone().addScaledVector(et, w / 2), out: C.clone().addScaledVector(er, p),
    });
    const rings = [];
    for (let k = 0; k <= L; k++) {
      const t = -0.03 + (k / L) * 1.03;
      const w = Math.max(0, t);
      rings.push(v4 ? ring(vertexPt(i, t), 0.1 + 0.17 * w * w, 0.06 + 0.2 * w * w) : ring(vertexPt(i, t), 0.1 + 0.16 * w, 0.055 + 0.1 * w));
    }
    const HL = fine ? 7 : 5;
    const top = vertexPt(i, 1);
    for (let k = 1; k < HL; k++) {
      const u = k / HL;
      const C = top.clone().addScaledVector(er, 0.3 * Math.pow(u, 1.5)).add(new THREE.Vector3(0, u * HORN, 0));
      const taper = Math.pow(1 - u, 0.9);
      rings.push(v4 ? ring(C, 0.27 * taper, 0.26 * Math.pow(1 - u, 0.8)) : ring(C, 0.26 * taper, 0.155 * taper));
    }
    for (let k = 1; k < rings.length; k++) {
      const a = rings[k - 1], b = rings[k];
      const mid = a.C.clone().lerp(b.C, 0.5);
      m.quad(a.l, a.out, b.out, b.l, mid);
      m.quad(a.out, a.r, b.r, b.out, mid);
      m.quad(a.r, a.inn, b.inn, b.r, mid);
      m.quad(a.inn, a.l, b.l, b.inn, mid);
    }
    const last = rings[rings.length - 1];
    const tip = top.clone().addScaledVector(er, 0.3).add(new THREE.Vector3(0, HORN, 0));
    m.tri(last.l, last.out, tip, last.C); m.tri(last.out, last.r, tip, last.C); m.tri(last.r, last.inn, tip, last.C); m.tri(last.inn, last.l, tip, last.C);
    tips.push(tip);

    if (v4) {
      // the shield's frame: a bevelled bar round the pane, closed at the back
      const cx = 0.5, cy = -0.06;
      const grow = ([x, y], k) => [cx + (x - cx) * k, cy + (y - cy) * k];
      const inside = shieldPt(i, 0.5, -0.06, -0.5);
      for (let k = 0; k < SHIELD.length; k++) {
        const a = SHIELD[k], b = SHIELD[(k + 1) % SHIELD.length];
        const P = (q, g2, l) => shieldPt(i, ...grow(q, g2), l);
        const mid = P([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0.95, 0.03);
        m.quad(P(a, 1.06, 0.02), P(b, 1.06, 0.02), P(b, 1.0, 0.125), P(a, 1.0, 0.125), mid);
        m.quad(P(a, 1.0, 0.125), P(b, 1.0, 0.125), P(b, 0.93, 0.13), P(a, 0.93, 0.13), inside);
        m.quad(P(a, 0.93, 0.13), P(b, 0.93, 0.13), P(b, 0.84, 0.055), P(a, 0.84, 0.055), P([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 1.1, 0.0));
        m.quad(P(a, 1.06, 0.02), P(b, 1.06, 0.02), P(b, 1.02, -0.05), P(a, 1.02, -0.05), mid);
      }
      const back = SHIELD.map((q) => shieldPt(i, ...grow(q, 1.02), -0.05));
      const bc = shieldPt(i, 0.5, 0.0, -0.05), front = shieldPt(i, 0.5, 0, 0.5);
      for (let k = 0; k < 6; k++) m.tri(back[k], back[(k + 1) % 6], bc, front);
    }
    // chevrons down the face: four V bands, apex at the middle of the face
    const S = fine ? 6 : 4;
    for (const tk of v4 ? [0.36, 0.52, 0.68] : [0.4, 0.55, 0.7, 0.85]) {
      const dip = v4 ? 0.1 : 0.085;
      band(m, i, (u) => [0.03 + 0.47 * u, tk + dip - 2 * dip * u], S, 0.072, 0.06);
      band(m, i, (u) => [0.5 + 0.47 * u, tk - dip + 2 * dip * u], S, 0.072, 0.06);
    }
    // crossed bands at the waist
    band(m, i, (u) => [0.04 + 0.92 * u, 0.02 + 0.26 * u], S + 2, 0.05, 0.04);
    band(m, i, (u) => [0.96 - 0.92 * u, 0.02 + 0.26 * u], S + 2, 0.05, 0.04, 0.008);
    // the rim (v4: the shields stand in front of it)
    if (!v4) band(m, i, (u) => [0.03 + 0.94 * u, 0.985], 2, 0.05, 0.04);
    // the frame round the crown's table
    const c0 = cap(i), c1 = cap(i + 1);
    const o = (p, dr, dy) => new THREE.Vector3(p.x * (1 + dr / capR), p.y + dy, p.z * (1 + dr / capR));
    m.quad(o(c0, 0.045, -0.03), o(c1, 0.045, -0.03), o(c1, 0, 0.03), o(c0, 0, 0.03), axis(capY - 0.3));
    m.quad(o(c0, 0, 0.03), o(c1, 0, 0.03), o(c1, -0.05, 0.008), o(c0, -0.05, 0.008), axis(capY - 0.3));
  }
  const chrome = m.build(v4 ? 0.3 : 0.42);
  return { crystal, chrome, tips, capY };
}

// black marble: a dark stone with thin pale veins that wrap round seamlessly
function marbleTexture() {
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#07080b';
  g.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 14; k++) { // faint clouds in the stone
    const x = rnd() * W, y = rnd() * H, r = 60 + rnd() * 160;
    for (const dx of [-W, 0, W]) {
      const grd = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      grd.addColorStop(0, 'rgba(120,130,160,0.07)');
      grd.addColorStop(1, 'rgba(120,130,160,0)');
      g.fillStyle = grd;
      g.fillRect(x + dx - r, y - r, r * 2, r * 2);
    }
  }
  const vein = (x, y, dir, len, width, alpha, depth) => {
    const pts = [[x, y]];
    for (let s = 0; s < len; s++) {
      dir += (rnd() - 0.5) * 0.7;
      x += Math.cos(dir) * 14; y += Math.sin(dir) * 14;
      pts.push([x, y]);
      if (depth < 2 && rnd() < 0.07) vein(x, y, dir + (rnd() < 0.5 ? 0.9 : -0.9), 6 + rnd() * 14, width * 0.6, alpha * 0.7, depth + 1);
    }
    for (const dx of [-W, 0, W]) {
      g.beginPath();
      pts.forEach(([px, py], j) => (j ? g.lineTo(px + dx, py) : g.moveTo(px + dx, py)));
      g.strokeStyle = `rgba(232,238,255,${alpha})`;
      g.lineWidth = width;
      g.stroke();
    }
  };
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let k = 0; k < 20; k++) vein(rnd() * W, rnd() * H, rnd() * TAU, 18 + rnd() * 40, 0.6 + rnd() * 1.9, 0.12 + rnd() * 0.5, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// the base: a chrome foot, an eight-sided block of black marble, a chrome cap
function baseGeometry() {
  const M = 8;
  const a8 = (i) => ((i + 0.5) / M) * TAU;
  const P = (i, r, y) => new THREE.Vector3(r * Math.sin(a8(i)), y, r * Math.cos(a8(i)));
  const axis = (y) => new THREE.Vector3(0, y, 0);
  const pos = [], uv = [];
  const put = (p, u, v) => { pos.push(p.x, p.y, p.z); uv.push(u, v); };
  const TOP = 0.6 + LIFT;
  const marbleLevels = [[1.0, 0.085], [0.99, 0.17], [0.84, TOP]];
  for (let i = 0; i < M; i++) {
    for (let k = 0; k < marbleLevels.length - 1; k++) {
      const [r0, y0] = marbleLevels[k], [r1, y1] = marbleLevels[k + 1];
      const a = P(i, r0, y0), b = P(i + 1, r0, y0), c = P(i + 1, r1, y1), d = P(i, r1, y1);
      const u0 = (i / M) * 2, u1 = ((i + 1) / M) * 2;
      // (winding: counter-clockwise seen from outside)
      put(a, u0, y0); put(b, u1, y0); put(c, u1, y1); put(a, u0, y0); put(c, u1, y1); put(d, u0, y1);
    }
  }
  const marble = new THREE.BufferGeometry();
  marble.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  marble.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  marble.computeVertexNormals();
  const m = mesher();
  const levels = (ls) => {
    for (let i = 0; i < M; i++) for (let k = 0; k < ls.length - 1; k++) m.quad(P(i, ls[k][0], ls[k][1]), P(i + 1, ls[k][0], ls[k][1]), P(i + 1, ls[k + 1][0], ls[k + 1][1]), P(i, ls[k + 1][0], ls[k + 1][1]), axis((ls[k][1] + ls[k + 1][1]) / 2 - 0.2));
  };
  levels([[1.06, 0], [1.06, 0.045], [1.005, 0.085]]); // foot
  levels([[0.88, TOP], [0.88, TOP + 0.045], [0.72, TOP + 0.09]]); // cap
  // underside of the cap's lip, so no gap shows above the marble
  levels([[0.8, TOP - 0.002], [0.88, TOP]]);
  const metal = m.build(0.3);
  return { marble, metal };
}

// what the chrome sees: soft boxes overhead, a ring of blue truss lights, magenta and blue strips at
// the horizon, points of crowd light. Sharp (no blur), so the facets show clean, bright reflections.
function cupEnvironment(renderer, hall = null) {
  const env = new THREE.Scene();
  const lit = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide });
  env.add(new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(vec3(0.02,0.024,0.04), vec3(0.06,0.07,0.1), smoothstep(-0.25, 0.3, h)); c = mix(c, vec3(0.02,0.022,0.035), smoothstep(0.45, 1.0, h)); gl_FragColor = vec4(c, 1.0); }',
  })));
  if (hall) {
    // v4: the real arena, seen from where the cup stands (screens, light rings, desks, stands), with a
    // few soft boxes kept: silverware is always lit with big soft sources, or it photographs black
    env.children[0].material.dispose();
    env.children[0].material = new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { tHall: { value: hall } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform samplerCube tHall; varying vec3 vP; void main(){ vec3 d = normalize(vP); vec3 c = min(textureCube(tHall, vec3(-d.x, d.yz)).rgb, vec3(5.0)); gl_FragColor = vec4(c * 1.5 + vec3(0.008, 0.01, 0.018), 1.0); }',
    });
  }
  const box = (w, h, x, y, z, hex, k) => { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lit(hex, k)); b.position.set(x, y, z); b.lookAt(0, 2, 0); env.add(b); };
  // overhead soft boxes
  box(34, 12, -16, 34, 22, 0xffffff, 2.0);
  box(26, 10, 28, 30, 6, 0xf2f6ff, 1.8);
  box(24, 9, 2, 34, -28, 0xeef3ff, 1.6);
  // tall panels round the horizon: every blade catches a long white streak next to a dark gap
  const SOFT = [[0.35, 0xffffff, 1.5, 15], [1.9, 0x3f8cff, 1.2, 8], [2.75, 0xf2f6ff, 1.2, 12], [3.75, 0xff46ad, 0.5, 4], [4.6, 0xffffff, 1.5, 15]];
  const PANELS = [[0.15, 0xffffff, 1.7, 17], [1.1, 0xdfe9ff, 1.0, 9], [1.75, 0x3f8cff, 1.1, 7], [2.5, 0xffffff, 1.45, 15], [3.4, 0xff46ad, 0.65, 6], [4.1, 0xffffff, 1.6, 17], [5.0, 0xd6e4ff, 0.95, 9], [5.65, 0x4a7dff, 1.0, 7]];
  for (const [a, hex, k, w] of hall ? SOFT : PANELS) box(w, 46, Math.sin(a) * 52, 10, Math.cos(a) * 52, hex, k);
  if (!hall) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(26, 1.0, 8, 96), lit(0x2f8bff, 2.2));
  ring.rotation.x = Math.PI / 2; ring.position.y = 22; env.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(15, 0.7, 8, 96), lit(0xff3da8, 1.8));
  ring2.rotation.x = Math.PI / 2; ring2.position.y = 28; env.add(ring2);
  // the stage below: a lit, glossy floor. The cup flares outward, so most of its chrome looks down
  // at this: rings of white and blue light and the glow of the desks give it bright streaks.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 48), lit(0x5a6c9c, 0.2));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -14; env.add(floor);
  for (const [r, tube, hex, k] of [[9, 0.9, 0xffffff, 1.5], [19, 1.1, 0x3f8cff, 1.5], [31, 1.3, 0xf2f6ff, 1.25], [46, 1.6, 0xff46ad, 0.6]]) {
    const fr = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 96), lit(hex, k));
    fr.rotation.x = Math.PI / 2; fr.position.y = -12; env.add(fr);
  }
  for (let i = 0; i < 10; i++) { // the ten desks' screens and light lines
    const a = (i / 10) * TAU + 0.2;
    const d = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 2.2), lit(i % 3 ? 0xffffff : 0x7fb0ff, 1.6));
    d.position.set(Math.sin(a) * 25, -11, Math.cos(a) * 25); d.rotation.y = a; env.add(d);
  }
  let s = 11;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const dot = new THREE.SphereGeometry(0.5, 6, 4);
  for (let i = 0; i < 90; i++) {
    const a = rnd() * TAU, y = 1 + rnd() * 14, r = 55;
    const d = new THREE.Mesh(dot, lit([0x9fc8ff, 0xffffff, 0xff7ac8, 0x5a8bff][i % 4], 1.5 + rnd() * 2));
    d.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    env.add(d);
  }
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0).texture;
  pmrem.dispose();
  return tex;
}

// the crystal: a physically shaded stone (it reflects the arena) with light inside it
function crystalMaterial(envMap, fine, v4 = false) {
  const u = { uCamObj: { value: new THREE.Vector3() }, uTime: { value: 0 }, uIgnite: { value: 0 }, uSurge: { value: 0 } };
  const opts = { color: 0x010a30, metalness: 0.0, roughness: 0.05, envMap, envMapIntensity: 0.4 };
  const mat = fine ? new THREE.MeshPhysicalMaterial({ ...opts, clearcoat: 1, clearcoatRoughness: 0.03 }) : new THREE.MeshStandardMaterial(opts);
  mat.defines = { ...(mat.defines || {}), CUP_LAYERS: fine ? 2 : 1, CUP_NORM: fine ? '1.5' : '1.0', ...(v4 ? { CUP_V4: 1 } : {}) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      // stage spotlights would put white glare on the stone and wash its colour out: keep their highlights small
      .replace('vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;', 'vec3 totalSpecular = min(reflectedLight.directSpecular, vec3(0.35)) + min(reflectedLight.indirectSpecular, vec3(0.9));')
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vObj;
        uniform vec3 uCamObj;
        uniform float uTime, uIgnite, uSurge;
        float cupHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float cupNoise(vec3 x){
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(cupHash(i), cupHash(i + vec3(1,0,0)), f.x), mix(cupHash(i + vec3(0,1,0)), cupHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(cupHash(i + vec3(0,0,1)), cupHash(i + vec3(1,0,1)), f.x), mix(cupHash(i + vec3(0,1,1)), cupHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        vec3 cupHash3(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
        // the stone is made of shards: returns (distance to the nearest crack, this shard's own number)
        vec2 cupShards(vec3 x){
          vec3 n = floor(x), f = fract(x);
          float f1 = 8.0, f2 = 8.0, id = 0.0;
          for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec3 g = vec3(float(i), float(j), float(k));
            vec3 o = cupHash3(n + g);
            vec3 r = g + o - f;
            float d = dot(r, r);
            if (d < f1) { f2 = f1; f1 = d; id = dot(o, vec3(0.5, 0.3, 0.2)); } else if (d < f2) { f2 = d; }
          }
          return vec2(sqrt(f2) - sqrt(f1), id);
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 vd = normalize(vObj - uCamObj); // the line of sight, in the stone's own space
          // lit from within: brightest where the line of sight passes close to the stone's axis
          vec2 o = vObj.xz; vec2 d2 = vd.xz / max(length(vd.xz), 1e-3);
          float miss = abs(o.x * d2.y - o.y * d2.x);
          float heart = exp(-miss * miss * 3.2 / max(dot(o, o), 0.02));
          vec3 cracks = vec3(0.0);
          float shade = 0.0;
          for (int k = 0; k < CUP_LAYERS; k++) {
            float fk = float(k);
            vec3 p = vObj + vd * (0.03 + 0.2 * fk); // two depths: fine cracks near the surface, big shards deeper; they slide past each other as it turns
            // bend the space a little so the cracks run jagged, not as a honeycomb
            p += 0.16 * (vec3(cupNoise(p * 2.7), cupNoise(p * 2.7 + 7.1), cupNoise(p * 2.7 + 13.3)) - 0.5);
            vec2 sh = cupShards(p * (k == 0 ? vec3(5.2, 2.6, 5.2) : vec3(2.4, 1.5, 2.4)) + fk * 5.7);
            float crack = 1.0 - smoothstep(0.0, k == 0 ? 0.03 : 0.07, sh.x);
            // not every edge is cracked: fractures run for a while and stop, like real stone
            crack *= smoothstep(0.3, 0.62, cupNoise(p * 1.9 + 3.0 + fk * 9.0));
            // lightning: a shard's cracks fire now and then, each at its own moment, with a fast flicker
            float fire = smoothstep(0.6, 0.88, cupNoise(vec3(sh.y * 23.0 + fk * 3.1, uTime * 1.5 + fk * 5.0, p.y * 0.8)));
            float flick = 0.7 + 0.3 * sin(uTime * 41.0 + sh.y * 60.0);
            shade += (0.4 + 1.2 * sh.y) / (1.0 + fk);
            cracks += mix(vec3(0.03, 0.3, 1.0), vec3(0.7, 0.9, 1.0), fire) * crack * (0.5 + 3.2 * fire * flick) / (1.0 + fk * 0.6);
          }
          shade /= CUP_NORM;
          float rimF = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.5);
          // deep blue at the edges of each face, electric blue toward the heart. Kept saturated: almost no
          // red or green and not too bright, because the film-style tone curve turns bright blue pale.
          vec3 body = mix(vec3(0.0, 0.006, 0.11), vec3(0.0, 0.11, 0.8), heart * heart) * (0.4 + 1.0 * shade) + vec3(0.0, 0.08, 0.45) * rimF * 0.3;
          #ifdef CUP_V4
            // slide 1: brightest down the middle of every face, where the two halves meet, falling to deep
            // blue at the frame; finer lightning so the glow carries it
            float fa = atan(vObj.x, vObj.z) / 1.0471976; // six faces, 60 degrees each
            float mid = abs(fract(fa) - 0.5) * 2.0;       // 0 at the middle of a face, 1 at its ribs
            float spine = exp(-(1.0 - mid) * (1.0 - mid) * 5.5);
            float col = exp(-(1.0 - mid) * 9.0);
            float facing = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
            body = vec3(0.0, 0.012, 0.13) + vec3(0.0, 0.1, 0.85) * spine * (0.3 + 0.8 * shade) + vec3(0.0, 0.42, 1.2) * col * (0.4 + 0.7 * shade);
            body *= 0.45 + 0.75 * facing;
            cracks *= 1.15;
          #endif
          totalEmissiveRadiance += (body + cracks) * (0.1 + 0.9 * uIgnite + 0.5 * uSurge);
        }`);
  };
  mat.customProgramCacheKey = () => `cup-crystal-b-${fine ? 2 : 1}${v4 ? '-v4' : ''}`;
  mat.userData.u = u;
  return mat;
}

const _p = new THREE.Vector3();

export function buildCup({ accent, renderer, detail = 1, v4 = false }) {
  const fine = detail > 0;
  const root = new THREE.Group();
  const body = new THREE.Group(); // everything that rises out of the pedestal
  root.add(body);
  const turn = new THREE.Group(); // everything that turns
  body.add(turn);

  const envMap = cupEnvironment(renderer);
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1.0, roughness: 0.06, envMap, envMapIntensity: 1.15 });
  chromeMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;',
      'vec3 totalSpecular = min(reflectedLight.directSpecular, vec3(0.6)) + min(reflectedLight.indirectSpecular, vec3(1.02));',
    );
  };
  chromeMat.customProgramCacheKey = () => 'cup-chrome';
  const marbleMat = fine
    ? new THREE.MeshPhysicalMaterial({ map: marbleTexture(), metalness: 0.0, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, envMap, envMapIntensity: 1.0 })
    : new THREE.MeshStandardMaterial({ map: marbleTexture(), metalness: 0.0, roughness: 0.14, envMap, envMapIntensity: 1.0 });
  const gemMat = crystalMaterial(envMap, fine, v4);
  if (v4) {
    // silver that has been held and polished: finger smudges, fine wipe marks, a soft satin in places
    chromeMat.roughness = 0.09;
    chromeMat.envMapIntensity = 1.3;
    worn(chromeMat, { scale: 0.9, smudge: 0.9, scratch: 0.28, tint: 0.06, light: false, local: true });
    worn(marbleMat, { scale: 0.8, smudge: 0.7, scratch: 0.15, dust: 0.1, light: false, local: true });
  }

  const geo = cupGeometry(fine, v4);
  const base = baseGeometry();
  const crystal = new THREE.Mesh(geo.crystal, gemMat);
  turn.add(crystal, new THREE.Mesh(geo.chrome, chromeMat), new THREE.Mesh(base.marble, marbleMat), new THREE.Mesh(base.metal, chromeMat));
  crystal.onBeforeRender = (r, s, camera) => {
    gemMat.userData.u.uCamObj.value.copy(camera.position);
    crystal.worldToLocal(gemMat.userData.u.uCamObj.value);
  };
  // the turned chrome stem between base and cup
  const stem = new THREE.LatheGeometry([[0.69, 0.83], [0.71, 0.845], [0.71, 0.865], [0.6, 0.89], [0.43, 0.935], [0.35, 0.99], [0.372, 1.03], [0.34, 1.07], [0.315, 1.1]].map(([r, y]) => new THREE.Vector2(r, y + LIFT)), fine ? 64 : 40);
  turn.add(new THREE.Mesh(stem, chromeMat));

  // the name collar under the stem: the name four times round; the nearest one turns to face the camera
  const bandMap = nameplate();
  bandMap.wrapS = THREE.RepeatWrapping;
  bandMap.repeat.x = 4;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.69, 0.69, 0.14, 96, 1, true, -Math.PI, TAU), new THREE.MeshBasicMaterial({ map: bandMap, color: new THREE.Color(0.7, 0.7, 0.7), toneMapped: false }));
  plate.position.y = 0.76 + LIFT;
  body.add(plate);

  const keyLight = new THREE.PointLight(0xeaf1ff, 0, 10, 1.4);
  keyLight.position.set(2.6, 4.4, 3.0);
  const stoneLight = new THREE.PointLight(0x3a8bff, 0, 8, 1.4); // the crystal's light on the stage and the desks
  root.add(keyLight, stoneLight);

  const shock = new THREE.Mesh(new THREE.CircleGeometry(DIM.stageR, 128), shockMaterial(0x4aa0ff));
  shock.rotation.x = -Math.PI / 2;
  shock.position.y = DIM.stageH + 0.012;
  shock.visible = false;
  shock.renderOrder = 2;
  root.add(shock);

  let shockAt = -10;
  let spin = 0.26;

  return {
    root,
    top: new THREE.Vector3(0, PED_TOP + H_TOTAL * SCALE, 0),
    arcRate: 0.7,
    // v4: swap the studio reflections for the arena itself (a cube picture taken from the cup's place)
    reflectHall(cube) {
      const e = cupEnvironment(renderer, cube);
      for (const m of [chromeMat, marbleMat, gemMat]) m.envMap = e;
      envMap.dispose();
    },
    pulse(time) { shockAt = time; },
    // where the lightning jumps: from the tip of one horn across the crown to another
    sample(from, to) {
      const i = (Math.random() * N) | 0;
      from.copy(geo.tips[i]);
      turn.localToWorld(from);
      if (to) {
        if (Math.random() < 0.45) to.set((Math.random() - 0.5) * 0.5, geo.capY + 0.08, (Math.random() - 0.5) * 0.5);
        else to.copy(geo.tips[(i + 2 + ((Math.random() * 3) | 0)) % N]);
        turn.localToWorld(to);
      }
    },
    faceName(camera, dt, motion) {
      plate.getWorldPosition(_p);
      const az = Math.atan2(camera.position.x - _p.x, camera.position.z - _p.z) - root.rotation.y - body.rotation.y;
      const step = TAU / 4;
      let d = az - plate.rotation.y;
      d -= Math.round(d / step) * step;
      plate.rotation.y += motion ? d * Math.min(1, dt * 3) : d;
    },
    update({ time, dt, rise, ignite, surge, motion }) {
      const k = 1 - Math.pow(1 - rise, 3);
      body.visible = rise > 0.001;
      body.position.y = PED_TOP - (1 - k) * (H_TOTAL * SCALE + 0.1);
      body.scale.setScalar(SCALE);
      // it turns, slowly; the Drop in whips it round
      spin += dt * motion * (0.2 + 6.5 * surge);
      turn.rotation.y = spin;
      const u = gemMat.userData.u;
      u.uTime.value = motion ? time : 3.0;
      u.uIgnite.value = ignite;
      u.uSurge.value = surge;
      keyLight.intensity = 7 * rise;
      stoneLight.position.set(0, body.position.y + 2.5 * SCALE, 0);
      stoneLight.intensity = 9 * ignite + 20 * surge;
      const s = (time - shockAt) / 1.5;
      shock.visible = s >= 0 && s < 1 && !!motion;
      shock.material.uniforms.uK.value = Math.min(1, Math.max(0, s));
    },
  };
}
