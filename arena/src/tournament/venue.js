// The floor of the hall as it looks on a show night: barricades with a standing crowd behind them,
// broadcast cameras on pedestals pointed at the stage, road cases, cable ramps and floor lights.
// All of it is instanced: a handful of draw calls.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawChevrons, DISPLAY } from '../textures.js';
import { worn } from './real.js';

const RAIL = 17.0; // where the barricade stands
const BACK = 25.7; // the wall of the lower stands
const LANES = [0, 60, 120, 180, 240, 300]; // aisles through the floor crowd, degrees
const rad = THREE.MathUtils.degToRad;

const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
let plain = false; // seen from the booth, a long way off: square edges, fewer sides
const box = (w, h, d, r = 0.01) => (plain ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)));
const cyl = (r0, r1, h, s = 20) => new THREE.CylinderGeometry(r0, r1, h, plain ? Math.min(s, 8) : s);
const join = (l) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)));

// metres of clear floor between a point and the nearest aisle
function laneGap(r, deg) {
  let best = 1e9;
  for (const l of LANES) best = Math.min(best, Math.abs(r * Math.sin(rad(((deg - l + 540) % 360) - 180))) + (Math.cos(rad(deg - l)) < 0 ? 99 : 0));
  return best;
}

// lane: how far each side of the walkway to keep clear (the home page fills that strip with 3D figures)
export function floorCrowd(dense, lane = 2.6) {
  let seed = 20261223;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = [];
  const step = [0.8, 0.62, 0.52][dense];
  for (let r = RAIL + 0.5; r < BACK; r += step * 1.12) {
    const n = Math.floor((Math.PI * 2 * r) / step);
    for (let i = 0; i < n; i++) {
      const deg = ((i + rnd() * 0.7) / n) * 360, rr = r + (rnd() - 0.5) * 0.4;
      if (laneGap(rr, deg) < (Math.abs(((deg + 180) % 360) - 180) < 20 ? lane : 0.95)) continue;
      // packed at the front, looser at the back
      if (rnd() > 1.04 - 0.045 * (rr - RAIL)) continue;
      out.push([rr * Math.sin(rad(deg)), 0, rr * Math.cos(rad(deg))]);
    }
  }
  return out;
}

// lane: 0, or how wide (1 = full) the rails stand down both sides of the walkway from the tunnel to the stage (home page)
export function buildVenue({ M, strong, far = false, lane = false }) {
  plain = far;
  const root = new THREE.Group();
  const steel = worn(Object.assign(M.chairMetal.clone(), { roughness: 0.42 }), { scale: 2, smudge: 0.5, scratch: 0.6, light: false });
  const black = worn(new THREE.MeshStandardMaterial({ color: 0x0f1014, roughness: 0.55, metalness: 0.1 }), { scale: 1.5, smudge: 0.6, scratch: 0.7, dust: 0.6, light: false });
  const put = (geo, mat, places, cast = false) => {
    const im = new THREE.InstancedMesh(geo, mat, places.length);
    const m = new THREE.Matrix4();
    places.forEach(([deg, r, turn = 0, y = 0], i) => im.setMatrixAt(i, m.makeRotationY(rad(deg) + turn).setPosition(r * Math.sin(rad(deg)), y, r * Math.cos(rad(deg)))));
    im.computeBoundingSphere();
    im.castShadow = cast;
    im.receiveShadow = true;
    root.add(im);
    return im;
  };

  // ---------- barricade: 1.2 m sections with a foot plate, a rolled top rail and a printed panel ----------
  const places = [];
  const count = Math.floor((Math.PI * 2 * RAIL) / 1.24);
  for (let i = 0; i < count; i++) {
    const deg = (i / count) * 360;
    if (laneGap(RAIL, deg) < (deg < 15 || deg > 345 ? 2.9 : 1.25)) continue;
    places.push([deg, RAIL]);
  }
  if (lane) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = s * 2.62 * lane, z = 24.9 - i * 1.24, a = Math.atan2(x, z);
    places.push([(a * 180) / Math.PI, Math.hypot(x, z), s * Math.PI / 2 - a]);
  }
  put(join([
    at(cyl(0.028, 0.028, 1.2, 10), 0, 1.08, 0, 0, 0, Math.PI / 2),
    ...[-0.58, 0.58].flatMap((x) => [at(box(0.05, 1.06, 0.05), x, 0.54, 0), at(box(0.05, 1.18, 0.04), x, 0.52, 0.42, -0.72)]),
    at(box(1.2, 0.012, 1.0, 0.004), 0, 0.012, 0.36),
  ]), steel, places);
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 768;
  const g = c.getContext('2d');
  g.fillStyle = '#07080c';
  g.fillRect(0, 0, 1024, 768);
  drawChevrons(g, 392, 170, 240, 250, 3, '#4a3a78', 0.34);
  g.fillStyle = '#6d7386'; g.font = `800 92px ${DISPLAY}`; g.textAlign = 'center';
  g.fillText('HIGHER RANK', 512, 570, 860);
  const print = new THREE.CanvasTexture(c);
  print.colorSpace = THREE.SRGBColorSpace;
  print.anisotropy = 8;
  const panel = at(new THREE.PlaneGeometry(1.1, 0.86), 0, 0.58, -0.03, 0, Math.PI, 0);
  put(panel, worn(new THREE.MeshStandardMaterial({ map: print, roughness: 0.6, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: print, emissiveIntensity: 0.07 }), { scale: 1.5, scratch: 0.4, light: false }), places);

  // ---------- broadcast cameras on pedestals, each at its mark, lens toward the trophy ----------
  const cams = [[-172, 13.6, 0.05], [-104, 12.9, -0.12], [-44, 13.4, 0.1], [45, 13.0, -0.08], [98, 13.7, 0.14], [158, 12.8, -0.04]];
  put(join([
    at(cyl(0.05, 0.05, 0.5), 0, 1.1, 0), at(cyl(0.075, 0.09, 0.62), 0, 0.62, 0),
    ...[0, 1, 2].map((k) => at(cyl(0.13, 0.13, 0.05, 24), 0.42 * Math.sin((k * Math.PI * 2) / 3), 0.13, 0.42 * Math.cos((k * Math.PI * 2) / 3), 0, 0, Math.PI / 2)),
    at(new THREE.TorusGeometry(0.27, 0.013, 8, 40), 0, 0.98, 0, Math.PI / 2),
  ]), steel, cams, true);
  put(join([
    at(cyl(0.3, 0.46, 0.18, 6), 0, 0.24, 0),
    at(box(0.2, 0.12, 0.26, 0.02), 0, 1.39, 0),
    at(box(0.2, 0.27, 0.46, 0.025), 0, 1.6, 0.1),
    at(box(0.27, 0.25, 0.5, 0.03), 0, 1.61, -0.4), // the long box lens
    at(cyl(0.135, 0.15, 0.1, 28), 0, 1.61, -0.68, Math.PI / 2),
    at(box(0.27, 0.19, 0.06, 0.012), 0, 1.86, 0.3, 0.12), // finder and its hood
    at(box(0.03, 0.02, 0.42, 0.008), 0.17, 1.38, 0.38, 0.35), at(box(0.03, 0.02, 0.42, 0.008), -0.17, 1.38, 0.38, 0.35),
  ]), black, cams, true);
  put(at(new THREE.CircleGeometry(0.108, 28), 0, 1.61, -0.732, 0, Math.PI), new THREE.MeshPhysicalMaterial({ color: 0x05060c, roughness: 0.05, metalness: 0.2, clearcoat: 1, envMapIntensity: 2.2 }), cams);
  put(at(new THREE.PlaneGeometry(0.235, 0.15), 0, 1.861, 0.333, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.34, 0.75), toneMapped: false }), cams);
  const tally = put(at(box(0.09, 0.028, 0.02, 0.006), 0, 1.76, -0.64), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), cams);
  const live = new THREE.Color(5, 0.12, 0.08), idle = new THREE.Color(0.06, 0.01, 0.01);
  cams.forEach((_, i) => tally.setColorAt(i, idle));

  // ---------- road cases: black board, aluminium edges, ball corners, castors ----------
  const cases = [[-140, 14.8, 0.3], [-136.6, 14.7, 0.12], [-139, 14.8, 0.42, 0.78], [-72, 15.1, -0.2], [-68.4, 15.2, 0.05], [22, 14.6, 0.5], [71, 15.0, 0.1], [74.4, 15.1, -0.16], [72.6, 15.05, 0.06, 0.78], [134, 14.8, -0.4], [176, 15.3, 0.2], [-14, 15.2, -0.35]];
  put(join([at(box(1.12, 0.6, 0.62, 0.008), 0, 0.46, 0)]), black, cases, true);
  put(join([
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => at(box(0.035, 0.62, 0.035, 0.004), x * 0.55, 0.46, z * 0.3))),
    ...[0.155, 0.6, 0.765].flatMap((y) => [-1, 1].flatMap((s) => [at(box(1.12, 0.03, 0.03, 0.004), 0, y, s * 0.302), at(box(0.03, 0.03, 0.62, 0.004), s * 0.552, y, 0)])),
    ...[-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [0.16, 0.76].map((y) => at(new THREE.SphereGeometry(0.036, far ? 5 : 12, far ? 4 : 8), x * 0.55, y, z * 0.3)))),
    ...[-0.24, 0.24].map((x) => at(box(0.13, 0.1, 0.014, 0.004), x, 0.4, 0.314)),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => at(cyl(0.055, 0.055, 0.035, 16), x * 0.44, 0.06, z * 0.2, 0, 0, Math.PI / 2))),
  ]), steel, cases, true);

  // ---------- cable ramps from the stage foot out through the aisles, cables beside them ----------
  const ramps = [];
  for (const l of LANES) if (l) for (let r = 9.0; r < 16.8; r += 0.92) ramps.push([l + 1.6, r]);
  put(join([at(box(0.46, 0.05, 0.9, 0.02), 0, 0.025, 0)]), black, ramps);
  put(join([at(box(0.2, 0.012, 0.86, 0.004), 0, 0.053, 0)]), worn(new THREE.MeshStandardMaterial({ color: 0x8a6a08, roughness: 0.7 }), { scale: 2, smudge: 0.6, scratch: 0.8, dust: 0.8, tint: 0.9, light: false }), ramps);
  const cab = [];
  let k = 0;
  for (const [deg, r] of [...cams, ...cases.slice(0, 1), ...cases.slice(5, 6)]) {
    const a = rad(deg), pts = [];
    for (let i = 0; i <= 7; i++) { const u = i / 7, rr = r - (r - 8.5) * u, th = a + Math.sin(u * 5.2 + k) * 0.035 + u * 0.05; pts.push(new THREE.Vector3(rr * Math.sin(th), 0.014, rr * Math.cos(th))); }
    cab.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), strong ? 60 : 28, 0.013, 6));
    k += 1.7;
  }
  root.add(new THREE.Mesh(join(cab), black));

  // ---------- floor lights at the foot of the stage: small moving heads looking out over the crowd ----------
  const heads = [...Array(20)].map((_, i) => [i * 18 + 9, 9.0]);
  put(join([at(box(0.3, 0.1, 0.26, 0.02), 0, 0.06, 0), at(box(0.035, 0.26, 0.1, 0.01), -0.14, 0.2, 0), at(box(0.035, 0.26, 0.1, 0.01), 0.14, 0.2, 0), at(cyl(0.1, 0.085, 0.24, 20), 0, 0.29, 0.02, 1.0)]), black, heads, true);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  put(at(new THREE.CircleGeometry(0.082, 20), 0, 0.357, 0.124, 1.0 - Math.PI / 2), lensMat, heads);

  return {
    root,
    // power 0..1; one camera is live at a time, cut like a show
    update({ time, power, motion }) {
      lensMat.color.setRGB(1.5 * power, 1.9 * power, 3.4 * power);
      const on = motion ? Math.floor(time / 5.3) * 5 % cams.length : 0;
      if (on !== tally.userData.on) { cams.forEach((_, i) => tally.setColorAt(i, i === on ? live : idle)); tally.instanceColor.needsUpdate = true; tally.userData.on = on; }
    },
  };
}
