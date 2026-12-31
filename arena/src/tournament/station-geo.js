// The geometry of one duo station, in two pieces that are placed separately: a chair (two per desk,
// each pushed back and turned its own way) and the desk with everything on it. Kept free of page
// code so tools/bake can load the very same vertices and calculate how light reaches each one.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gamingChair, gamingDeskSet } from '../gear/esports.js';

export const SEATS = [-0.5, 0.4]; // local x of the two seats at a desk
export const DESK_Y = 0.74;

const rbox = (w, h, d, r, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  return g.translate(x, y, z);
};
const shift = (geos, x, y, z) => geos.map((g) => g.clone().translate(x, y, z));

// one plain triangle list per material: vertex order must stay the same between the bake and the page
function soup(geos) {
  return mergeGeometries(geos.map((g0) => {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.clearGroups();
    return g;
  }));
}
const all = (o) => Object.fromEntries(Object.entries(o).filter(([, l]) => l.length).map(([k, l]) => [k, soup(l)]));

// chair at the origin, facing the desk (-z)
export function chairGeos(detail) {
  const c = gamingChair({ detail });
  for (const l of Object.values(c)) l.forEach((g) => g.rotateY(Math.PI));
  return all({ leather: c.L, panels: c.Pn, metal: c.Mt, plastic: c.P });
}
export function chairPiping(detail) {
  const c = gamingChair({ detail });
  c.A.forEach((g) => g.rotateY(Math.PI));
  return soup(c.A);
}

// a cable hanging along points
const cable = (pts, r, detail) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), detail ? pts.length * 7 : pts.length * 3, r, detail ? 7 : 4, false);
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// large flat panels are cut into a grid, so the calculated shading has somewhere to live
function slab(w, h, d, nx, ny, nz) { return new THREE.BoxGeometry(w, h, d, nx, ny, nz); }

export function deskGeos(detail) {
  const k = detail ? 1 : 0.5;
  const n = (v) => Math.max(1, Math.round(v * k));
  const set = gamingDeskSet({ detail });
  const both = (l) => SEATS.flatMap((x) => shift(l, x, DESK_Y, -0.08));
  const body = [], metal = both(set.Mt), plastic = both(set.P), leather = both(set.L);
  // the top: a 40 mm slab with a rolled edge; front panel; steel T-legs; cable tray
  body.push(at(slab(1.976, 0.038, 0.716, n(40), 1, n(16)), 0, 0.72, 0));
  for (const s of [-1, 1]) {
    body.push(at(new THREE.CylinderGeometry(0.019, 0.019, 1.976, detail ? 12 : 6, n(40)), 0, 0.72, s * 0.358, 0, 0, Math.PI / 2));
    body.push(at(new THREE.CylinderGeometry(0.019, 0.019, 0.716, detail ? 12 : 6, n(16)), s * 0.988, 0.72, 0, Math.PI / 2));
  }
  body.push(at(slab(1.86, 0.5, 0.036, n(36), n(12), 1), 0, 0.42, -0.31));
  for (const s of [-1, 1]) {
    metal.push(at(rbox(0.07, 0.66, 0.05, 0.01, 1), s * 0.86, 0.36, -0.02));
    metal.push(at(rbox(0.08, 0.03, 0.68, 0.01, 1), s * 0.86, 0.015, 0));
    metal.push(at(rbox(0.06, 0.03, 0.6, 0.008, 1), s * 0.86, 0.685, 0));
    for (const z of [-0.29, 0.29]) plastic.push(at(new THREE.CylinderGeometry(0.022, 0.024, 0.012, 12), s * 0.86, 0.004, z)); // levelling feet
  }
  metal.push(at(rbox(1.66, 0.03, 0.05, 0.008, 1), 0, 0.685, 0.27));
  metal.push(at(rbox(1.4, 0.05, 0.12, 0.006, 1), 0, 0.64, -0.18));
  // the machines: a mid-tower for each player on the floor under the desk, feet, front mesh, top vent
  for (const [x, turn] of [[-0.1, 0.03], [0.71, -0.05]]) {
    const t = [];
    t.push(at(slab(0.21, 0.44, 0.43, n(4), n(8), n(8)), 0, 0.245, 0));
    t.push(at(rbox(0.215, 0.012, 0.435, 0.005, 1), 0, 0.468, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.push(at(rbox(0.035, 0.026, 0.05, 0.006, 1), sx * 0.075, 0.012, sz * 0.16));
    plastic.push(...t.map((g) => at(g, x, 0, -0.03, 0, turn)));
  }
  // cabling: monitor and keyboard leads drop off the back of the desk into the tray and on to the floor
  const cab = [];
  SEATS.forEach((x, i) => {
    cab.push(cable([[x, 0.93, -0.2], [x + 0.03, 0.8, -0.24], [x + 0.02, 0.7, -0.27], [x + 0.06, 0.66, -0.2]], 0.0045, detail));
    cab.push(cable([[x + 0.02, 0.752, 0.12], [x + 0.05, 0.748, -0.04], [x + 0.03, 0.749, -0.34], [x + 0.03, 0.69, -0.395]], 0.003, detail));
    cab.push(cable([[x + 0.28, 0.752, 0.13], [x + 0.25, 0.748, -0.02], [x + 0.17, 0.749, -0.34], [x + 0.17, 0.69, -0.395]], 0.0022, detail));
    const tx = i ? 0.71 : -0.1;
    cab.push(cable([[x + 0.1, 0.64, -0.2], [tx + 0.02, 0.5, -0.29], [tx, 0.3, -0.29], [tx + 0.02, 0.2, -0.25]], 0.006, detail));
  });
  cab.push(cable([[0.3, 0.64, -0.2], [0.34, 0.4, -0.26], [0.3, 0.12, -0.24], [0.38, 0.012, -0.1], [0.36, 0.01, 0.3], [0.45, 0.01, 0.8], [0.38, 0.01, 1.3], [0.42, 0.01, 2.0]], 0.011, detail));
  plastic.push(...cab);
  return all({ leather, metal, plastic, keycaps: both(set.Kc), pad: both(set.Pd), body });
}
export function deskLit(detail) {
  const set = gamingDeskSet({ detail });
  const both = (l) => SEATS.flatMap((x) => shift(l, x, DESK_Y, -0.08));
  return { screen: soup(both(set.S)), keys: soup(both(set.K)), piping: soup(both(set.A)) };
}

// things people leave on a desk: a sports bottle, a tall can, a folded towel. Placed per station.
export function propGeos(detail) {
  const s = detail ? 28 : 14;
  return {
    bottle: soup([lathe([[0, 0], [0.034, 0], [0.036, 0.004], [0.036, 0.06], [0.033, 0.075], [0.033, 0.1], [0.036, 0.115], [0.036, 0.155], [0.03, 0.172], [0.02, 0.18]], s)]),
    cap: soup([lathe([[0.021, 0.176], [0.024, 0.178], [0.024, 0.2], [0.02, 0.206], [0.011, 0.208], [0.01, 0.226], [0.006, 0.23], [0, 0.23]], s)]),
    can: soup([lathe([[0, 0.004], [0.022, 0.0], [0.0265, 0.008], [0.0265, 0.15], [0.022, 0.16], [0.0225, 0.164], [0.0205, 0.161], [0, 0.16]], s)]),
    towel: soup([at(rbox(0.2, 0.018, 0.13, 0.009, detail ? 3 : 1), 0, 0.009, 0), at(rbox(0.196, 0.018, 0.124, 0.009, detail ? 3 : 1), 0.003, 0.026, 0.002)]),
  };
}
