// The people right beside the walkway, in 3D: photographers with their cameras up and fans leaning on the
// rail. Seven poses made by tools/build_figures.mjs, each drawn many times over in different clothes. They
// turn to follow whoever is walking in (or, the rest of the time, watch the stage).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shadowMaterial } from './arena.js';
import hiUrl from './figures/figures-hi.bin?url';
import loUrl from './figures/figures-lo.bin?url';

const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
const box = (w, h, d, r = 0.006) => new RoundedBoxGeometry(w, h, d, 2, r);
const cyl = (r0, r1, h, s = 28) => new THREE.CylinderGeometry(r0, r1, h, s).rotateX(Math.PI / 2);
const join = (l) => mergeGeometries(l.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; }));

export async function loadFigures(low) {
  const buf = await (await fetch(low ? loUrl : hiUrl)).arrayBuffer();
  const size = new DataView(buf).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))), base = 4 + size;
  const out = {};
  for (const f of list) {
    const P = new Int16Array(buf.slice(base + f.p, base + f.p + f.verts * 8)), N = new Int8Array(buf.slice(base + f.n, base + f.n + f.verts * 4));
    const pos = new Float32Array(f.verts * 3), nrm = new Float32Array(f.verts * 3), what = new Float32Array(f.verts * 2);
    for (let i = 0; i < f.verts; i++) {
      for (let a = 0; a < 3; a++) { pos[i * 3 + a] = P[i * 4 + a] / 10000; nrm[i * 3 + a] = N[i * 4 + a] / 127; }
      what[i * 2] = P[i * 4 + 3] >> 8; what[i * 2 + 1] = (P[i * 4 + 3] & 255) / 255;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('aWhat', new THREE.BufferAttribute(what, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(base + f.i, base + f.i + f.tris * 6)), 1));
    out[f.name] = g;
  }
  return out;
}

// one material for everybody: what each point is (jacket, trousers, skin, hair, shoes, lips) picks its colour
function peopleMaterial(rim) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.35 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = rim;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aWhat; attribute vec3 aTop; attribute vec3 aSkin; attribute vec3 aHair; varying vec3 vBase; varying float vAo; varying float vSheen; varying vec3 vObj;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float w = aWhat.x; vAo = aWhat.y; vObj = position;
        vBase = w < 0.5 ? aTop : w < 1.5 ? mix(vec3(0.012, 0.013, 0.018), aTop * 0.5, 0.25) : w < 2.5 ? aSkin : w < 3.5 ? aHair : w < 4.5 ? vec3(0.02) : aSkin * vec3(0.72, 0.42, 0.42);
        vSheen = w > 1.5 && w < 2.5 ? 1.0 : 0.0;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim; varying vec3 vBase; varying float vAo; varying float vSheen; varying vec3 vObj;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vBase * (0.3 + 0.7 * vAo);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.86, 0.52, vSheen);')
      // the lit stage behind them draws a line of light round every edge that faces up or out
      .replace('#include <opaque_fragment>', `float e = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        outgoingLight = outgoingLight * (0.2 + 0.8 * vAo) * 0.5 + uRim * pow(e, 2.6) * (0.3 + 0.7 * clamp(wn.y + 0.35, 0.0, 1.0)) * vAo * (0.3 + vBase * 2.0);
        #include <opaque_fragment>`);
  };
  return m;
}

// where everyone stands: photographers inside the rail, fans two deep behind it
function cast() {
  let seed = 7717;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const l = [];
  const shoot = (x, z, low) => l.push({ pose: low ? 'shootB' : r() < 0.55 ? 'shootA' : 'shootC', x, z, cam: true });
  for (const s of [-1, 1]) {
    let k = s > 0 ? 1 : 0;
    for (let z = 24.7; z > 17.6; z -= 0.92) shoot(s * (1.86 + r() * 0.26), z + (r() - 0.5) * 0.34, k++ % 2 === 0);
    for (let i = 0; i < 5; i++) shoot(s * (1.75 + i * 0.72 + r() * 0.2), 15.4 + (i % 2) * 0.7 + r() * 0.2, i % 2 === 0);
    const poses = ['cheer', 'phone', 'fist', 'clap', 'phone', 'cheer', 'fist'];
    let n = s > 0 ? 3 : 0;
    for (const [x0, step] of [[3.08, 0.58], [3.74, 0.66]]) for (let z = 25.3 - (x0 > 3.5 ? 0.3 : 0); z > 17.3; z -= step) l.push({ pose: poses[(n += 1 + Math.floor(r() * 2.4)) % poses.length], x: s * (x0 + (r() - 0.5) * 0.16), z: z + (r() - 0.5) * 0.18 });
  }
  const tops = [[0.012, 0.012, 0.016], [0.022, 0.024, 0.032], [0.016, 0.02, 0.045], [0.05, 0.052, 0.06], [0.09, 0.014, 0.12], [0.02, 0.05, 0.13], [0.16, 0.16, 0.18]];
  for (const p of l) {
    p.x0 = p.x;
    p.a = r(); p.b = r(); p.size = 0.94 + 0.12 * r();
    p.top = tops[p.cam ? Math.floor(r() * 3) : Math.floor(Math.pow(r(), 1.5) * tops.length)].map((c) => c * (0.8 + 0.5 * r()));
    const t = r(); p.skin = [0.3 - 0.24 * t, 0.175 - 0.147 * t, 0.12 - 0.105 * t];
    p.hair = r() < 0.8 ? [0.009, 0.007, 0.006] : [0.07, 0.04, 0.018];
  }
  return l;
}
export const CAST = cast();
const LAMP = { shootA: 1.83, shootB: 1.4, shootC: 1.83 }; // height of each one's flash gun

// which way p faces while the walker is at z = wz: toward them, as far round as a body can turn; k 0 = watching the stage
function facing(p, wz, k) {
  const rest = Math.atan2(-p.x, -p.z) + (p.b - 0.5) * 0.5;
  const out = p.x > 0 ? -Math.PI / 2 : Math.PI / 2; // straight across the walkway
  const to = Math.atan2(-p.x * 0.92, wz - p.z), d = THREE.MathUtils.euclideanModulo(to - out + Math.PI, Math.PI * 2) - Math.PI;
  const want = out + THREE.MathUtils.clamp(d, -1.25, 1.25) + (p.a - 0.5) * 0.2;
  const turn = THREE.MathUtils.euclideanModulo(want - rest + Math.PI, Math.PI * 2) - Math.PI;
  return rest + turn * k;
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
// where p is at a moment: time drives the swaying, wz and k the turning
function stand(p, time, wz, k, out) {
  const up = p.cam ? 0 : 1, w = 2.4 + 1.9 * p.a;
  const hop = up * k * Math.pow(Math.abs(Math.sin(time * w + p.b * 6.28)), 1.5) * 0.055;
  _e.set(up * 0.05 * Math.sin(time * w * 0.5 + p.a * 6.28), facing(p, wz, k), (0.012 + 0.03 * up) * Math.sin(time * (0.9 + p.a) + p.b * 6.28));
  return out.compose(_p.set(p.x, hop, p.z), _q.setFromEuler(_e), _s.setScalar(p.size));
}
const _m = new THREE.Matrix4();
export function flashAt(p, time, wz, k, out) { return out.set(0, LAMP[p.pose], 0.25).applyMatrix4(stand(p, time, wz, k, _m)); }

export async function buildFigures({ low = false, narrow = 1 } = {}) {
  CAST.forEach((p) => { p.x = p.x0 * narrow; });
  const shapes = await loadFigures(low);
  const root = new THREE.Group();
  root.name = 'figures';
  const rim = { value: new THREE.Color(0.5, 0.42, 1.0) };
  const skinMat = peopleMaterial(rim);
  const groups = [];
  const inst = (geo, mat, who) => { const m = new THREE.InstancedMesh(geo, mat, who.length); m.frustumCulled = false; m.layers.set(1); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.userData.who = who; root.add(m); groups.push({ m, who }); return m; };
  for (const [name, geo] of Object.entries(shapes)) {
    const who = CAST.filter((p) => p.pose === name);
    if (!who.length) continue;
    for (const [attr, key] of [['aTop', 'top'], ['aSkin', 'skin'], ['aHair', 'hair']]) geo.setAttribute(attr, new THREE.InstancedBufferAttribute(new Float32Array(who.flatMap((p) => p[key])), 3));
    inst(geo, skinMat, who);
  }

  // cameras: body and grip, a long lens with its rings and hood, a flash gun on the shoe, a strap
  const seg = low ? 14 : 32;
  const camera = (dy) => ({
    body: join([
      at(box(0.142, 0.098, 0.068, 0.012), 0, 1.662 + dy, 0.168), at(box(0.036, 0.1, 0.05, 0.014), -0.064, 1.658 + dy, 0.205), at(box(0.064, 0.036, 0.06, 0.01), 0, 1.722 + dy, 0.17),
      at(cyl(0.041, 0.041, 0.13, seg), 0, 1.655 + dy, 0.262), at(cyl(0.0475, 0.0475, 0.034, seg), 0, 1.655 + dy, 0.25), at(cyl(0.0455, 0.0455, 0.018, seg), 0, 1.655 + dy, 0.292), at(cyl(0.049, 0.043, 0.02, seg), 0, 1.655 + dy, 0.33),
      at(new THREE.CylinderGeometry(0.053, 0.049, 0.05, seg, 1, true).rotateX(Math.PI / 2), 0, 1.655 + dy, 0.362), at(new THREE.CylinderGeometry(0.0505, 0.0465, 0.05, seg, 1, true).rotateX(Math.PI / 2).scale(-1, 1, 1), 0, 1.655 + dy, 0.362),
      at(box(0.03, 0.05, 0.034, 0.006), 0, 1.755 + dy, 0.168), at(box(0.076, 0.056, 0.106, 0.009), 0, 1.812 + dy, 0.182),
      ...(low ? [] : [-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * 0.072, 1.69, 0.165], [s * 0.115, 1.6, 0.14], [s * 0.12, 1.5, 0.075], [s * 0.06, 1.49, -0.075]].map((v) => new THREE.Vector3(v[0], v[1] + dy, v[2]))), 14, 0.0055, 5))),
    ]),
    glass: at(new THREE.SphereGeometry(0.075, seg, 8, 0, Math.PI * 2, 0, 0.6).rotateX(Math.PI / 2), 0, 1.655 + dy, 0.281),
    lamp: at(box(0.064, 0.044, 0.004, 0.002), 0, 1.812 + dy, 0.236),
  });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.46, metalness: 0.25, envMapIntensity: 1.1 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x06070f, roughness: 0.04, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 3.2, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xb9bfcc, roughness: 0.35, emissive: 0xdfe8ff, emissiveIntensity: 0.02 });
  for (const [dy, names] of [[0, ['shootA', 'shootC']], [-0.43, ['shootB']]]) {
    const who = CAST.filter((p) => names.includes(p.pose)), c = camera(dy);
    inst(c.body, bodyMat, who); inst(c.glass, glassMat, who); inst(c.lamp, lampMat, who);
  }
  // phones: glass back with its lens and light toward the walkway, lit screen toward whoever holds it
  {
    const who = CAST.filter((p) => p.pose === 'phone');
    inst(at(box(0.076, 0.157, 0.0085, 0.004), 0, 1.795, 0.375, -0.06), bodyMat, who);
    inst(at(new THREE.PlaneGeometry(0.069, 0.149).rotateY(Math.PI), 0, 1.795, 0.37, -0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.62, 1.0), toneMapped: false }), who);
    inst(at(new THREE.CircleGeometry(0.0055, 10), 0.02, 1.853, 0.3765, -0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5.4), toneMapped: false }), who);
  }
  // where their feet meet the floor
  const soft = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.95, 0.8).rotateX(-Math.PI / 2), shadowMaterial(), CAST.length);
  soft.frustumCulled = false; soft.renderOrder = 1;
  CAST.forEach((p, i) => soft.setMatrixAt(i, _m.makeTranslation(p.x, 0.012, p.z)));
  root.add(soft);

  // time: seconds, for the swaying. t: seconds into the walk or -1. wz: where the walker is. k: how far they face the walkway
  function update({ time, wz, k, power = 1 }) {
    rim.value.setRGB(0.95, 0.5, 1.7).multiplyScalar((0.2 + 0.8 * power) * (0.28 + 0.72 * k)); // strong while someone walks in; a quiet crowd after
    for (const { m, who } of groups) { who.forEach((p, i) => m.setMatrixAt(i, stand(p, time, wz, k, _m))); m.instanceMatrix.needsUpdate = true; }
  }
  return { root, update };
}
