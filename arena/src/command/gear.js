// Production equipment for the booth, modelled to real proportions (metres). Each builder returns a
// group in its own frame: origin on the desk top (or floor), +z toward the operator, +y up.
import { worn } from '../tournament/real.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox } from '../arena.js';
import { makeKeyboardTexture } from '../textures.js';
import { gamingKeyboard, gamingMouse } from '../gear/esports.js';

export function gearMaterials(envIntensity = 1) {
  const M = {
    body: new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.48, metalness: 0.25, envMapIntensity: 0.7 * envIntensity }),
    satin: new THREE.MeshStandardMaterial({ color: 0x0c0d11, roughness: 0.62, metalness: 0.1, envMapIntensity: 0.5 * envIntensity }),
    bezel: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.22, metalness: 0.2, envMapIntensity: envIntensity }),
    alu: new THREE.MeshStandardMaterial({ color: 0x9aa1b1, roughness: 0.3, metalness: 1, envMapIntensity: 1.1 * envIntensity }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x2a2d35, roughness: 0.35, metalness: 0.9, envMapIntensity: envIntensity }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.9, metalness: 0, envMapIntensity: 0.3 * envIntensity }),
    key: new THREE.MeshStandardMaterial({ color: 0x1d1f26, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.6 * envIntensity }),
    foam: new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 1, metalness: 0, envMapIntensity: 0.2 * envIntensity }),
    mesh: new THREE.MeshStandardMaterial({ color: 0x3a3d45, roughness: 0.5, metalness: 0.8, envMapIntensity: envIntensity }),
    keycap: new THREE.MeshStandardMaterial({ color: 0x17181e, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.6 * envIntensity }),
    rgb: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6f4dff).multiplyScalar(0.7), toneMapped: false }),
  };
  for (const m of [M.body, M.satin, M.darkMetal]) worn(m, { scale: 1.9, smudge: 0.75, scratch: 0.6, dust: 0.3, tint: 0.4, light: false });
  return M;
}

const mesh = (g, m) => new THREE.Mesh(g, m);
const merged = (list, m) => mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), m);

function cyl(r0, r1, h, seg = 20) { return new THREE.CylinderGeometry(r0, r1, h, seg); }

// a lit element: colour set per instance (LED keys, tally lamps)
function ledField(count, geo) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  return inst;
}

// ---------- displays ----------

// A display panel: thin bezels (and a chin with a status light on desk monitors), a tapered back
// housing with a vent strip; the screen goes on `anchor` (its front face, centred).
export function display(M, w, h, { depth = 0.04, bezel = 0.006, chin = 0 } = {}) {
  const group = new THREE.Group();
  const frame = rbox(w + bezel * 2, h + bezel * 2 + chin, 0.016, 0.004);
  frame.translate(0, -chin / 2, -0.008);
  group.add(mesh(frame, M.bezel));
  const back = rbox(w * 0.9, h * 0.82, depth, 0.018);
  const pos = back.attributes.position;
  for (let i = 0; i < pos.count; i++) { // narrower toward the back, like a real housing
    const t = Math.min(1, Math.max(0, -pos.getZ(i) / (depth / 2) * 0.5 + 0.5));
    pos.setX(i, pos.getX(i) * (1 - 0.18 * t));
    pos.setY(i, pos.getY(i) * (1 - 0.14 * t));
  }
  back.computeVertexNormals();
  back.translate(0, -h * 0.04, -0.016 - depth / 2);
  group.add(mesh(back, M.body));
  const vents = [];
  for (let i = 0; i < 9; i++) { const v = new THREE.BoxGeometry(w * 0.05, 0.004, 0.002); v.translate(-w * 0.3 + i * w * 0.075, h * 0.22, -0.016 - depth + 0.002); vents.push(v); }
  group.add(merged(vents, M.satin));
  if (chin) {
    const led = new THREE.BoxGeometry(0.004, 0.0025, 0.001);
    led.translate(w / 2 - 0.02, -h / 2 - bezel - chin / 2, 0.0005);
    group.add(mesh(led, M.rgb));
  }
  const anchor = new THREE.Object3D();
  anchor.position.z = 0.0015;
  group.add(anchor);
  return { group, anchor };
}

// a desk monitor on a height column with a V-shaped base
export function monitorOnStand(M, w, h, { lift = 0.1 } = {}) {
  const d = display(M, w, h, { chin: 0.014 });
  const group = new THREE.Group();
  d.group.position.y = lift + h / 2 + 0.026;
  d.group.rotation.x = -0.05;
  group.add(d.group);
  const parts = [];
  const colH = lift + h * 0.5;
  const neck = rbox(0.05, colH, 0.026, 0.009);
  neck.rotateX(-0.08);
  neck.translate(0, colH / 2, -0.085);
  parts.push(neck);
  const mount = rbox(0.08, 0.06, 0.02, 0.007);
  mount.translate(0, lift + h / 2, -0.07);
  parts.push(mount);
  for (const sx of [-1, 1]) {
    const leg = rbox(0.045, 0.012, 0.2, 0.005);
    const lp = leg.attributes.position;
    for (let i = 0; i < lp.count; i++) lp.setX(i, lp.getX(i) * (1.1 - 0.35 * (lp.getZ(i) / 0.1 * 0.5 + 0.5)));
    leg.computeVertexNormals();
    leg.translate(0, 0.006, 0.1);
    leg.rotateY(sx * 0.6);
    leg.translate(0, 0, -0.1);
    parts.push(leg);
  }
  const hub = cyl(0.032, 0.036, 0.014, 20);
  hub.translate(0, 0.007, -0.1);
  parts.push(hub);
  group.add(merged(parts, M.darkMetal));
  return { group, anchor: d.anchor };
}

// a monitor on a two-section desk arm clamped at the back of the desk
export function monitorOnArm(M, w, h, { reach = 0.32, height = 0.42 } = {}) {
  const group = new THREE.Group();
  const d = display(M, w, h, { chin: 0.012 });
  d.group.position.set(0, height, -0.02);
  d.group.rotation.x = -0.06;
  group.add(d.group);
  const parts = [];
  const pole = cyl(0.016, 0.016, height + 0.05, 16);
  pole.translate(0, (height + 0.05) / 2, -reach);
  parts.push(pole);
  const clamp = rbox(0.07, 0.05, 0.09, 0.01);
  clamp.translate(0, 0.025, -reach);
  parts.push(clamp);
  const arm = rbox(0.035, 0.03, reach, 0.01);
  arm.translate(0, height - 0.04, -reach / 2 - 0.05);
  parts.push(arm);
  group.add(merged(parts, M.darkMetal));
  return { group, anchor: d.anchor };
}

// ---------- control surfaces ----------

// A broadcast production switcher: programme row, preview row, two key/aux rows, a T-bar and a
// strip of source-name displays. `set(pgm, pvw, t)` lights the buses.
export function switcher(M) {
  const group = new THREE.Group();
  const W = 1.0;
  const D = 0.38;
  const tilt = 0.09;
  const deck = new THREE.Group();
  deck.rotation.x = tilt;
  deck.position.y = 0.035;
  group.add(deck);
  const shell = rbox(W, 0.06, D, 0.012);
  shell.translate(0, -0.01, 0);
  deck.add(mesh(shell, M.body));
  const plate = rbox(W - 0.03, 0.006, D - 0.03, 0.003);
  plate.translate(0, 0.022, 0);
  deck.add(mesh(plate, M.satin));
  const cols = 12;
  const rows = 4;
  const pitch = 0.05;
  const x0 = -W / 2 + 0.06;
  const zRow = [0.1, 0.04, -0.03, -0.09];
  const KS = 0.037; // the same clear, named keys as the director's console
  const caps = new THREE.InstancedMesh(rbox(1, 0.35, 1, 0.1), clearCap(), cols * rows);
  caps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cols * rows * 3), 3);
  const ledGeo = new THREE.PlaneGeometry(KS * 0.9, KS * 0.9);
  ledGeo.rotateX(-Math.PI / 2);
  const leds = ledField(cols * rows, ledGeo);
  const num = (k) => Array.from({ length: cols }, (_, i) => `${k}${i + 1}`);
  wearFaces(leds, keyFaces([...num(''), ...num(''), 'KEY 1', 'KEY 2', 'DSK', 'PIP', 'CHR', 'LOGO', 'L3', 'BUG', 'RPLY', 'CLIP', 'CUE', 'LOOP', 'CUT', 'AUTO', 'MIX', 'WIPE', 'STING', 'FTB', 'IN', 'OUT', 'SET', 'CLR', 'BK', 'GO']));
  const m4 = new THREE.Matrix4();
  let n = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * pitch;
      m4.makeScale(KS, KS, KS).setPosition(x, 0.031, zRow[r]);
      caps.setMatrixAt(n, m4);
      m4.makeTranslation(x, 0.031 + KS * 0.18, zRow[r]);
      leds.setMatrixAt(n, m4);
      n++;
    }
  }
  deck.add(caps, leds);
  // T-bar on the right
  const tb = new THREE.Group();
  tb.position.set(W / 2 - 0.1, 0.025, 0.02);
  const slot = rbox(0.05, 0.008, 0.2, 0.004);
  tb.add(mesh(slot, M.rubber));
  const lever = new THREE.Group();
  lever.userData.dynamic = true; // the T-bar moves
  const rod = cyl(0.006, 0.006, 0.12, 10);
  rod.translate(0, 0.06, 0);
  const handle = rbox(0.11, 0.024, 0.03, 0.01);
  handle.translate(0, 0.12, 0);
  lever.add(merged([rod], M.alu), mesh(handle, M.body));
  tb.add(lever);
  deck.add(tb);
  // source name strip
  const nameC = document.createElement('canvas');
  nameC.width = 1024;
  nameC.height = 48;
  const ng = nameC.getContext('2d');
  ng.fillStyle = '#020306';
  ng.fillRect(0, 0, 1024, 48);
  ng.font = '600 22px "Plex Mono HR", monospace';
  ng.textAlign = 'center';
  ng.fillStyle = '#8cc6ff';
  ['CAM1', 'CAM2', 'CAM3', 'CAM4', 'CAM5', 'GFX', 'RPLY', 'STRM', 'MV', 'CLR', 'BARS', 'BLK'].forEach((s, i) => ng.fillText(s, (i + 0.5) * (1024 / 12), 32));
  const nameTex = new THREE.CanvasTexture(nameC);
  nameTex.colorSpace = THREE.SRGBColorSpace;
  const strip = mesh(new THREE.PlaneGeometry(cols * pitch, 0.022), new THREE.MeshBasicMaterial({ map: nameTex, color: new THREE.Color().setScalar(0.9), toneMapped: false }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(x0 + ((cols - 1) * pitch) / 2, 0.0265, 0.145);
  deck.add(strip);

  const col = new THREE.Color();
  const amber = new THREE.Color(0xffb547);
  let leverPos = 0;
  return {
    group,
    // pgm / pvw: camera numbers 1..5 (buttons 0..4); mix 0..1 moves the T-bar during a cut
    set(pgm, pvw, t, mix = 0) {
      let k = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // every key has a lamp: the buses rest in their own colour, what is on air burns brighter
          if (r === 0) col.setRGB(1.0, 0.07, 0.12).multiplyScalar(c === pgm - 1 ? 3.0 : 0.55);
          else if (r === 1) col.setRGB(0.08, 0.95, 0.88).multiplyScalar(c === pvw - 1 ? 2.3 : 0.45);
          else if (r === 2 && (c === 5 || c === 8)) col.copy(amber).multiplyScalar(1.7);
          else col.setRGB(0.82, 0.88, 1.0).multiplyScalar(0.5 + 0.12 * Math.sin(t * 0.7 + c * 1.7 + r));
          caps.setColorAt(k, col);
          leds.setColorAt(k++, col);
        }
      }
      caps.instanceColor.needsUpdate = true;
      leds.instanceColor.needsUpdate = true;
      leverPos += (mix - leverPos) * 0.25;
      lever.position.z = 0.07 - 0.14 * leverPos;
    },
  };
}

// ---------- the director's console (v2.2) ----------
// A large production switcher: three rows of lit bus keys, two rows of function keys, a keypad, a
// transition block with a T-bar. Every key is backlit and throws a little light on the panel round it.
let _keyGlow = null;
function keyGlowTexture() {
  if (_keyGlow) return _keyGlow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.32)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  _keyGlow = new THREE.CanvasTexture(c);
  return _keyGlow;
}
// The tops of the backlit keys, one cell each: a clear cap with its lamp showing through and its name printed on it.
const CELL = 128, COLS = 12;
function keyFaces(names) {
  const rows = Math.ceil(names.length / COLS), c = document.createElement('canvas');
  c.width = COLS * CELL; c.height = rows * CELL;
  const g = c.getContext('2d');
  names.forEach((name, i) => {
    const x = (i % COLS) * CELL, y = Math.floor(i / COLS) * CELL;
    g.save();
    g.translate(x, y);
    g.beginPath(); g.rect(0, 0, CELL, CELL); g.clip();
    g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, CELL, CELL);
    const lamp = g.createRadialGradient(64, 58, 4, 64, 64, 80);
    lamp.addColorStop(0, '#ffffff'); lamp.addColorStop(0.45, '#c4c4c4'); lamp.addColorStop(1, '#565656');
    g.fillStyle = lamp; g.fillRect(7, 7, 114, 114);
    // the moulded lip catches the lamp; the far side of the cap a soft window of light
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 3; g.strokeRect(8.5, 8.5, 111, 111);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.strokeRect(14, 14, 100, 100);
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(18, 18, 92, 16);
    if (name) {
      g.fillStyle = 'rgba(6,8,14,0.92)'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const size = name.length > 4 ? 28 : name.length > 2 ? 36 : 52;
      g.font = `800 ${size}px "Archivo HR", sans-serif`;
      g.fillText(name, 64, 70, 98);
    }
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { tex: t, rows };
}
// each key of an instanced field shows its own cell
function wearFaces(leds, faces) {
  leds.material.map = faces.tex;
  leds.material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      { float n = float(gl_InstanceID); vMapUv = (vec2(mod(n, ${COLS}.0), ${faces.rows - 1}.0 - floor(n / ${COLS}.0)) + clamp(uv, 0.01, 0.99)) / vec2(${COLS}.0, ${faces.rows}.0); }`);
  };
  leds.material.customProgramCacheKey = () => `key-faces-${faces.rows}`;
}
// clear plastic caps: the lamp inside lights the skirt from below, smoke at the top, a wet highlight over it
function clearCap() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCapP; varying vec3 vLamp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCapP = position; vLamp = instanceColor.rgb;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCapP; varying vec3 vLamp;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vec3(0.022, 0.024, 0.03) + 0.03 * min(vLamp, vec3(1.0));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float up = clamp(vCapP.y / 0.35 + 0.5, 0.0, 1.0), mid = 1.0 - smoothstep(0.1, 0.55, abs(abs(vCapP.x) > abs(vCapP.z) ? vCapP.z : vCapP.x));
          totalEmissiveRadiance += vLamp * (0.16 + 0.75 * mid) * (0.25 + 0.75 * (1.0 - up)); }`);
  };
  m.customProgramCacheKey = () => 'clear-cap';
  return m;
}
// the console's face: brushed black metal with its sections cut in and named, the way real desks are
function deckFace(W, D) {
  const k = 2048 / W, c = document.createElement('canvas');
  c.width = 2048; c.height = Math.round(D * k);
  const g = c.getContext('2d'), X = (x) => (x + W / 2) * k, Z = (z) => (z + D / 2) * k;
  g.fillStyle = '#14161c'; g.fillRect(0, 0, c.width, c.height);
  let seed = 9173; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.012 + rnd() * 0.03})` : `rgba(0,0,0,${0.04 + rnd() * 0.1})`; g.fillRect(rnd() * 2048 - 300, rnd() * c.height, 200 + rnd() * 900, 1); }
  const box = (x0, z0, x1, z1, name) => {
    const a = X(x0), b = Z(z0), w = X(x1) - a, h = Z(z1) - b;
    g.fillStyle = 'rgba(0,0,0,0.42)'; g.beginPath(); g.roundRect(a, b, w, h, 14); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.9)'; g.lineWidth = 4; g.stroke();
    g.strokeStyle = 'rgba(170,185,230,0.34)'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(a + 2, b + 3, w, h, 14); g.stroke();
    if (name) { g.font = '700 17px "Archivo HR", sans-serif'; g.fillStyle = '#9aa6cc'; g.textAlign = 'left'; g.textBaseline = 'middle'; const tw = g.measureText(name).width; g.save(); g.fillStyle = '#14161c'; g.fillRect(a + 22, b - 10, tw + 16, 20); g.restore(); g.fillText(name, a + 30, b); }
  };
  box(-0.742, 0.012, 0.25, 0.19, 'PROGRAM / PREVIEW / AUX');
  box(-0.742, -0.1, 0.25, -0.004, 'EFFECTS');
  box(0.292, -0.152, 0.492, 0.04, 'MACROS');
  box(0.306, 0.05, 0.44, 0.196, 'MIX');
  box(0.505, -0.06, 0.735, 0.215, 'TRANSITION');
  g.font = '800 26px "Archivo HR", sans-serif'; g.fillStyle = '#c3cdf2'; g.textAlign = 'right'; g.fillText('HIGHER RANK', X(0.51), Z(-0.19));
  g.font = '500 15px "Plex Mono HR", monospace'; g.fillStyle = '#76809f'; g.fillText('LIVE PRODUCTION 01', X(0.51), Z(-0.168));
  // transition scale beside the lever
  for (let i = 0; i <= 10; i++) { g.fillStyle = i % 5 ? '#5d678a' : '#b7c3ee'; g.fillRect(X(0.56), Z(0.18 - i * 0.018), i % 5 ? 12 : 22, 2); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function productionSwitcher(M) {
  const group = new THREE.Group();
  const W = 1.56;
  const D = 0.5;
  const deck = new THREE.Group();
  deck.rotation.x = 0.16; // tipped toward the operator
  deck.position.y = 0.05;
  group.add(deck);
  const shell = rbox(W, 0.075, D, 0.014);
  shell.translate(0, -0.014, 0);
  deck.add(mesh(shell, M.body));
  const plate = rbox(W - 0.03, 0.006, D - 0.03, 0.003);
  plate.translate(0, 0.0245, 0);
  deck.add(mesh(plate, M.satin));
  const face = new THREE.PlaneGeometry(W - 0.034, D - 0.034);
  face.rotateX(-Math.PI / 2);
  face.translate(0, 0.0279, 0);
  deck.add(mesh(face, worn(new THREE.MeshStandardMaterial({ map: deckFace(W - 0.034, D - 0.034), roughness: 0.4, metalness: 0.55, envMapIntensity: 0.9 }), { scale: 2.6, smudge: 0.8, scratch: 0.9, dust: 0.25, tint: 0.35, light: false })));
  // milled end cheeks with a grab bar and bolts
  const cheeks = [], bolts = [];
  for (const sx of [-1, 1]) {
    const ck = rbox(0.026, 0.096, D + 0.024, 0.006); ck.translate(sx * (W / 2 + 0.008), -0.008, 0); cheeks.push(ck);
    const bar = cyl(0.0065, 0.0065, D * 0.62, 12); bar.rotateX(Math.PI / 2); bar.translate(sx * (W / 2 + 0.036), 0.012, 0); cheeks.push(bar);
    for (const z of [-1, 1]) { const post = cyl(0.005, 0.005, 0.03, 10); post.rotateZ(Math.PI / 2); post.translate(sx * (W / 2 + 0.026), 0.012, z * D * 0.29); cheeks.push(post); }
    for (const z of [-0.44, 0.44]) { const b = cyl(0.0052, 0.0052, 0.003, 6); b.translate(sx * (W / 2 - 0.022), 0.029, z * D); bolts.push(b); }
  }
  deck.add(merged(cheeks, M.darkMetal), merged(bolts, M.alu));
  const rest = rbox(W - 0.03, 0.012, 0.04, 0.005); // padded edge under the wrists
  rest.translate(0, 0.028, D / 2 - 0.035);
  deck.add(mesh(rest, M.rubber));

  // every key: where it is, how big, and what it does
  const keys = [];
  const BUS = 18;
  for (let c = 0; c < BUS; c++) {
    const x = -0.7 + c * 0.054;
    keys.push({ x, z: 0.155, s: 0.04, kind: 'pgm', c }, { x, z: 0.097, s: 0.04, kind: 'pvw', c }, { x, z: 0.039, s: 0.04, kind: 'aux', c });
  }
  for (let r = 0; r < 2; r++) for (let c = 0; c < 22; c++) keys.push({ x: -0.705 + c * 0.0437, z: -0.028 - r * 0.045, s: 0.031, kind: 'fn', c: c + r * 22 });
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) keys.push({ x: 0.325 + c * 0.044, z: -0.122 + r * 0.044, s: 0.032, kind: 'pad', c: r * 4 + c });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) keys.push({ x: 0.345 + c * 0.056, z: 0.075 + r * 0.045, s: 0.04, kind: 'trans', c: r * 2 + c });
  const N = keys.length;
  const caps = new THREE.InstancedMesh(rbox(1, 0.35, 1, 0.1), clearCap(), N);
  caps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  const FN = ['KEY 1', 'KEY 2', 'KEY 3', 'DSK 1', 'DSK 2', 'FILL', 'MASK', 'CHR', 'LUM', 'PIP', 'BOX 2', 'BOX 4', 'CLIP 1', 'CLIP 2', 'LOOP', 'CUE', 'SLOW', 'RPLY', 'LOGO', 'BUG', 'L3', 'FULL'];
  const FN2 = ['SCORE', 'KILLS', 'MAP', 'TEAM', 'SEAT', 'ZONE', 'TIMER', 'STAT', 'BRKT', 'MVP', 'TROPHY', 'INTRO', 'WALK', 'WIN', 'BREAK', 'SPON', 'SWEEP', 'STING', 'WIPE', 'FLY', 'SAVE', 'UNDO'];
  const TRANS = ['CUT', 'AUTO', 'MIX', 'WIPE', 'STING', 'FTB'];
  const faces = keyFaces(keys.map((k) => (k.kind === 'fn' ? (k.c < 22 ? FN[k.c] : FN2[k.c - 22]) : k.kind === 'pad' ? ['7', '8', '9', 'IN', '4', '5', '6', 'OUT', '1', '2', '3', 'SET', '0', 'CLR', 'BK', 'GO'][k.c] : k.kind === 'trans' ? TRANS[k.c] : String(k.c + 1))));
  const ledGeo = new THREE.PlaneGeometry(0.9, 0.9);
  ledGeo.rotateX(-Math.PI / 2);
  const leds = ledField(N, ledGeo);
  wearFaces(leds, faces);
  const glowGeo = new THREE.PlaneGeometry(2.6, 2.6);
  glowGeo.rotateX(-Math.PI / 2);
  const glow = new THREE.InstancedMesh(glowGeo, new THREE.MeshBasicMaterial({ map: keyGlowTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), N);
  glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  glow.renderOrder = 3;
  const m4 = new THREE.Matrix4();
  const sc = new THREE.Vector3();
  const q0 = new THREE.Quaternion();
  keys.forEach((k, i) => {
    m4.compose(new THREE.Vector3(k.x, 0.0315, k.z), q0, sc.set(k.s, k.s, k.s));
    caps.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(k.x, 0.0315 + k.s * 0.18, k.z), q0, sc.set(k.s, 1, k.s));
    leds.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(k.x, 0.0285, k.z), q0, sc.set(k.s, 1, k.s));
    glow.setMatrixAt(i, m4);
    k.h = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1; // each key's own number
  });
  deck.add(caps, glow, leds);

  // knobs and a small joystick along the top
  const knobs = [];
  for (let i = 0; i < 12; i++) { const kn = cyl(0.011, 0.0125, 0.02, 14); kn.translate(-0.7 + i * 0.062, 0.0375, -0.185); knobs.push(kn); }
  // a lit pointer on every knob
  const dots = [];
  for (let i = 0; i < 12; i++) { const a = (i * 2.4) % 4.4 - 2.2, d = new THREE.BoxGeometry(0.0022, 0.0012, 0.008); d.translate(0, 0, -0.0055); d.rotateY(a); d.translate(-0.7 + i * 0.062, 0.0482, -0.185); dots.push(d); }
  deck.add(merged(dots, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.5, 3.2), toneMapped: false })));
  const stickBase = cyl(0.03, 0.034, 0.012, 20); stickBase.translate(0.62, 0.0335, -0.15);
  const stick = cyl(0.008, 0.008, 0.05, 10); stick.translate(0.62, 0.062, -0.15);
  const stickTop = cyl(0.016, 0.014, 0.014, 14); stickTop.translate(0.62, 0.092, -0.15);
  deck.add(merged(knobs, M.alu), merged([stickBase, stick, stickTop], M.key));

  // T-bar
  const tb = new THREE.Group();
  tb.position.set(0.62, 0.0275, 0.09);
  tb.add(mesh(rbox(0.06, 0.008, 0.22, 0.004), M.rubber));
  const lever = new THREE.Group();
  lever.userData.dynamic = true;
  const rod = cyl(0.007, 0.007, 0.13, 10);
  rod.translate(0, 0.065, 0);
  const handle = rbox(0.13, 0.028, 0.034, 0.011);
  handle.translate(0, 0.13, 0);
  lever.add(merged([rod], M.alu), mesh(handle, M.body));
  tb.add(lever);
  deck.add(tb);

  // source names under the bus rows, lit like a small display
  const nameC = document.createElement('canvas');
  nameC.width = 2048;
  nameC.height = 48;
  const ng = nameC.getContext('2d');
  ng.fillStyle = '#02040a';
  ng.fillRect(0, 0, 2048, 48);
  ng.font = '600 24px "Plex Mono HR", monospace';
  ng.textAlign = 'center';
  ng.fillStyle = '#8fd0ff';
  ['CAM1', 'CAM2', 'CAM3', 'CAM4', 'CAM5', 'GFX1', 'GFX2', 'RPLY', 'STRM', 'MV', 'VT A', 'VT B', 'KEY1', 'KEY2', 'CLR', 'BARS', 'BLK', 'AUX'].forEach((t, i) => ng.fillText(t, (i + 0.5) * (2048 / BUS), 33));
  const nameTex = new THREE.CanvasTexture(nameC);
  nameTex.colorSpace = THREE.SRGBColorSpace;
  nameTex.anisotropy = 8;
  const strip = mesh(new THREE.PlaneGeometry(BUS * 0.054, 0.02), new THREE.MeshBasicMaterial({ map: nameTex, color: new THREE.Color().setScalar(0.95), toneMapped: false }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(-0.7 + ((BUS - 1) * 0.054) / 2, 0.0282, 0.196);
  deck.add(strip);

  const col = new THREE.Color();
  const RED = [1.0, 0.07, 0.12], TEAL = [0.08, 0.95, 0.88], WHITE = [0.82, 0.88, 1.0], AMBER = [1.0, 0.62, 0.12];
  const paint = (i, rgb, k) => {
    leds.setColorAt(i, col.setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k));
    caps.setColorAt(i, col);
    const g = Math.max(0, k - 0.9) * 0.42;
    glow.setColorAt(i, col.setRGB(rgb[0] * g, rgb[1] * g, rgb[2] * g));
  };
  let leverPos = 0;
  return {
    group,
    // pgm / pvw: camera numbers 1..5; mix 0..1 moves the T-bar during a mix
    set(pgm, pvw, t, mix = 0) {
      keys.forEach((k, i) => {
        if (k.kind === 'pgm') paint(i, RED, k.c === pgm - 1 ? 3.0 : 0.62);
        else if (k.kind === 'pvw') paint(i, TEAL, k.c === pvw - 1 ? 2.3 : 0.5);
        else if (k.kind === 'aux') paint(i, WHITE, k.c === 8 ? 1.7 : 0.62 + 0.1 * Math.sin(t * 0.6 + k.c));
        else if (k.kind === 'trans') paint(i, k.c === 0 ? RED : k.c === 1 ? WHITE : TEAL, k.c === 0 ? 2.2 : k.c === 1 ? 1.5 : 0.5 + (mix > 0.02 && mix < 0.98 && k.c === 3 ? 1.6 : 0));
        else {
          // function keys and the keypad: each holds a state for a few seconds, then may change (its own clock)
          const slot = Math.floor(t / (4 + k.h * 11) + k.h * 7);
          const r = Math.abs(Math.sin((i + 1) * 78.233 + slot * 37.719) * 43758.5453) % 1;
          if (k.kind === 'pad') paint(i, r < 0.22 ? TEAL : WHITE, r < 0.22 ? 1.7 : 0.7);
          else paint(i, r < 0.28 ? TEAL : r < 0.4 ? RED : r < 0.46 ? AMBER : WHITE, r < 0.46 ? 1.8 : r < 0.75 ? 0.8 : 0.3);
        }
      });
      leds.instanceColor.needsUpdate = true;
      caps.instanceColor.needsUpdate = true;
      glow.instanceColor.needsUpdate = true;
      leverPos += (mix - leverPos) * 0.25;
      lever.position.z = 0.08 - 0.16 * leverPos;
    },
  };
}

// a camera control panel (RCP): joystick for iris and black, a tally lamp, a small display
export function rcp(M) {
  const group = new THREE.Group();
  const body = rbox(0.12, 0.06, 0.26, 0.012);
  body.translate(0, 0.03, 0);
  group.add(mesh(body, M.body));
  const stick = new THREE.Group();
  stick.userData.dynamic = true; // the joystick moves
  stick.position.set(0, 0.06, 0.05);
  const shaft = cyl(0.008, 0.01, 0.07, 12);
  shaft.translate(0, 0.035, 0);
  const knob = new THREE.SphereGeometry(0.022, 20, 14);
  knob.scale(1, 0.75, 1);
  knob.translate(0, 0.075, 0);
  stick.add(mesh(shaft, M.alu), mesh(knob, M.key));
  group.add(stick);
  const knobs = [];
  for (let i = 0; i < 4; i++) {
    const k = cyl(0.009, 0.01, 0.014, 14);
    k.translate(-0.035 + (i % 2) * 0.07, 0.067, -0.04 - Math.floor(i / 2) * 0.04);
    knobs.push(k);
  }
  group.add(merged(knobs, M.key));
  const tallyGeo = new THREE.PlaneGeometry(0.05, 0.014);
  tallyGeo.rotateX(-Math.PI / 2);
  const tally = mesh(tallyGeo, new THREE.MeshBasicMaterial({ color: 0x220407, toneMapped: false }));
  tally.position.set(0, 0.0605, -0.115);
  group.add(tally);
  const scr = mesh(new THREE.PlaneGeometry(0.08, 0.03), new THREE.MeshBasicMaterial({ color: 0x0a2a60, toneMapped: false }));
  scr.rotation.x = -Math.PI / 2;
  scr.position.set(0, 0.0605, 0.11);
  group.add(scr);
  return {
    group,
    setTally(on, t, i) {
      tally.material.color.set(on === 'pgm' ? 0xff2a40 : on === 'pvw' ? 0x21e07a : 0x220407).multiplyScalar(on ? 2 : 1);
      // the operator nudging iris now and then
      stick.rotation.x = Math.sin(t * 0.4 + i * 2.1) * 0.12 * (Math.sin(t * 0.13 + i) > 0.6 ? 1 : 0.15);
      stick.rotation.z = Math.sin(t * 0.31 + i) * 0.06;
    },
  };
}

// keyboard with backlit keys
let kbTex = null;
export function keyboard(M, w = 0.44) {
  if (!kbTex) kbTex = makeKeyboardTexture();
  // tenkeyless with real keycaps over the lit plate (the plate shows between the keys), stretched to `w`
  const kb = gamingKeyboard({ detail: 1 });
  const sx = w / 0.36;
  const sc = (list) => list.map((g) => { g.scale(sx, 1, 1); return g; });
  const group = new THREE.Group();
  group.add(merged(sc(kb.P), M.body));
  group.add(merged(sc(kb.Kc), M.keycap));
  group.add(mesh(sc(kb.K)[0], new THREE.MeshBasicMaterial({ map: kbTex, color: new THREE.Color().setScalar(0.85), toneMapped: false })));
  group.add(merged(sc(kb.A), M.rgb));
  return { group };
}

// a stream control deck: 15 lit keys
export function streamDeck(M) {
  const group = new THREE.Group();
  const body = rbox(0.12, 0.03, 0.085, 0.01);
  body.translate(0, 0.016, 0);
  body.rotateX(-0.25);
  group.add(mesh(body, M.body));
  const geo = new THREE.PlaneGeometry(0.016, 0.016);
  geo.rotateX(-Math.PI / 2 - 0.25);
  const keys = ledField(15, geo);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 15; i++) {
    const x = -0.042 + (i % 5) * 0.021;
    const z = -0.022 + Math.floor(i / 5) * 0.022;
    m4.makeTranslation(x, 0.034 - z * 0.25, z);
    keys.setMatrixAt(i, m4);
  }
  group.add(keys);
  const palette = [0xff2a40, 0x2f7dff, 0x9d00ff, 0x21e07a, 0xffb547, 0x2ff3d2];
  const c = new THREE.Color();
  return {
    group,
    update(t) {
      for (let i = 0; i < 15; i++) {
        c.set(palette[(i * 7) % palette.length]).multiplyScalar(i === 0 ? 2.2 : 0.9 + 0.3 * Math.sin(t * 1.3 + i));
        keys.setColorAt(i, c);
      }
      keys.instanceColor.needsUpdate = true;
    },
  };
}

// a compact audio console for the producer: eight channel strips (knobs, fader slots, faders) and a
// meter bridge whose LED ladders follow the crowd and the commentary
export function audioConsole(M) {
  const group = new THREE.Group();
  const W = 0.36, D = 0.22, CH = 8;
  const body = rbox(W, 0.03, D, 0.008);
  body.translate(0, 0.015, 0);
  group.add(mesh(body, M.body));
  const bridge = rbox(W, 0.085, 0.04, 0.006);
  bridge.translate(0, 0.0425, -D / 2 + 0.02);
  group.add(mesh(bridge, M.body));
  const pitch = (W - 0.05) / CH;
  const xs = Array.from({ length: CH }, (_, i) => -W / 2 + 0.035 + i * pitch);
  // fader slots (dark) and caps (metal), three knobs per strip
  const slots = [], caps = [], knobs = [];
  xs.forEach((x, i) => {
    const slot = new THREE.BoxGeometry(0.004, 0.002, 0.09); slot.translate(x, 0.031, 0.05); slots.push(slot);
    const cap = new THREE.BoxGeometry(0.018, 0.012, 0.01); cap.translate(x, 0.037, 0.05 + 0.035 - ((i * 37) % 7) * 0.011); caps.push(cap);
    for (let k = 0; k < 3; k++) { const kn = cyl(0.0065, 0.0075, 0.01, 12); kn.translate(x, 0.035, -0.045 + k * 0.022); knobs.push(kn); }
  });
  group.add(merged(slots, M.rubber), merged(caps, M.alu), merged(knobs, M.key));
  // meter ladders on the front of the bridge: ten segments a channel
  const SEG = 10;
  const geo = new THREE.PlaneGeometry(0.012, 0.0032);
  const leds = ledField(CH * SEG, geo);
  const m4 = new THREE.Matrix4();
  xs.forEach((x, i) => { for (let k = 0; k < SEG; k++) { m4.makeTranslation(x, 0.036 + k * 0.0042, -D / 2 + 0.0405); leds.setMatrixAt(i * SEG + k, m4); } });
  group.add(leds);
  const c = new THREE.Color();
  const hue = (k) => (k >= 8 ? 0xff3348 : k >= 6 ? 0xffc23a : 0x2bea7c);
  const level = new Float32Array(CH);
  return {
    group,
    update(t, crowd = 0) {
      for (let i = 0; i < CH; i++) {
        // the first strips carry the commentary, the last ones the crowd; each with its own wobble
        const base = i < 3 ? 0.45 + 0.2 * Math.sin(t * (2.3 + i)) * Math.sin(t * 0.7 + i) : 0.3 + 0.45 * crowd;
        const target = Math.min(1, Math.max(0.05, base + 0.12 * Math.sin(t * (5.1 + i * 1.7) + i * 2)));
        level[i] += (target - level[i]) * (target > level[i] ? 0.6 : 0.12); // quick up, slow fall like a real meter
        for (let k = 0; k < SEG; k++) {
          const on = (k + 0.5) / SEG < level[i];
          c.set(hue(k)).multiplyScalar(on ? 0.85 : 0.07);
          leds.setColorAt(i * SEG + k, c);
        }
      }
      leds.instanceColor.needsUpdate = true;
    },
  };
}

// an ergonomic gaming mouse: humped shell, split buttons, scroll wheel, side buttons, rear light
export function mouse(M) {
  const m = gamingMouse({ detail: 1 });
  const group = new THREE.Group();
  group.add(merged(m.P, M.body), merged(m.Mt, M.rubber), merged(m.A, M.rgb));
  return { group };
}

// ---------- microphones and headsets ----------

// gooseneck talkback mic on a weighted base, with the red ring that lights while talking
export function gooseneck(M, { lean = 0.5 } = {}) {
  const group = new THREE.Group();
  const base = cyl(0.045, 0.05, 0.03, 28);
  base.translate(0, 0.015, 0);
  group.add(mesh(base, M.body));
  const btn = cyl(0.012, 0.012, 0.006, 16);
  btn.translate(0.022, 0.032, 0.012);
  group.add(mesh(btn, M.key));
  const curve = new THREE.CubicBezierCurve3(V(0, 0.03, 0), V(0, 0.2, 0), V(0, 0.32, lean * 0.12), V(0, 0.34, lean * 0.26));
  const tube = new THREE.TubeGeometry(curve, 40, 0.0055, 10, false);
  group.add(mesh(tube, M.darkMetal));
  const head = cyl(0.009, 0.007, 0.06, 16);
  head.rotateX(Math.PI / 2 - 0.4);
  head.translate(0, 0.335, lean * 0.26 + 0.025);
  group.add(mesh(head, M.mesh));
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x2a0508, toneMapped: false });
  const ring = mesh(new THREE.TorusGeometry(0.0095, 0.0022, 8, 24), ringMat);
  ring.rotation.x = 0.4;
  ring.position.set(0, 0.344, lean * 0.26 + 0.05);
  group.add(ring);
  return { group, setTalk(on) { ringMat.color.set(on ? 0xff2a40 : 0x2a0508).multiplyScalar(on ? 2.4 : 1); } };
}

// a broadcast microphone in a shock mount on a two-section boom arm, clamped to the desk
export function boomMic(M) {
  const group = new THREE.Group();
  const parts = [];
  const clamp = rbox(0.05, 0.06, 0.06, 0.008);
  clamp.translate(0, 0.03, 0);
  parts.push(clamp);
  const a = V(0, 0.06, 0);
  const b = V(0, 0.42, 0.12);
  const c = V(0, 0.5, 0.42);
  for (const [p, q] of [[a, b], [b, c]]) {
    for (const off of [-0.012, 0.012]) {
      const g = cyl(0.006, 0.006, p.distanceTo(q), 8);
      g.translate(0, p.distanceTo(q) / 2, 0);
      const m = new THREE.Matrix4().lookAt(q, p, V(1, 0, 0));
      g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      g.applyMatrix4(m);
      g.translate(p.x + off, p.y, p.z);
      parts.push(g);
    }
  }
  const joint = cyl(0.018, 0.018, 0.04, 16);
  joint.rotateZ(Math.PI / 2);
  joint.translate(b.x, b.y, b.z);
  parts.push(joint);
  group.add(merged(parts, M.darkMetal));
  // shock mount ring and the mic hanging down toward the speaker
  const mic = new THREE.Group();
  mic.position.copy(c);
  const ring = mesh(new THREE.TorusGeometry(0.045, 0.004, 8, 32), M.darkMetal);
  ring.rotation.x = Math.PI / 2;
  mic.add(ring);
  const bodyG = cyl(0.026, 0.026, 0.17, 24);
  bodyG.translate(0, -0.04, 0);
  mic.add(mesh(bodyG, M.body));
  const grille = new THREE.SphereGeometry(0.027, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  grille.translate(0, -0.125, 0);
  mic.add(mesh(grille, M.mesh));
  const cap = new THREE.SphereGeometry(0.026, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.translate(0, 0.045, 0);
  mic.add(mesh(cap, M.body));
  mic.rotation.x = -0.45;
  group.add(mic);
  return { group };
}

// a broadcast headset lying on the desk (someone just took it off)
export function headset(M) {
  const group = new THREE.Group();
  const band = new THREE.TorusGeometry(0.085, 0.008, 10, 32, Math.PI);
  band.rotateY(Math.PI / 2);
  band.rotateX(-1.2);
  band.translate(0, 0.03, 0);
  group.add(mesh(band, M.body));
  for (const s of [-1, 1]) {
    const cup = cyl(0.042, 0.042, 0.03, 24);
    cup.rotateX(-1.2);
    cup.translate(0, 0.022, s * 0.085);
    group.add(mesh(cup, M.foam));
  }
  const boom = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(0, 0.02, 0.1), V(0.06, 0.02, 0.15), V(0.14, 0.015, 0.1)), 16, 0.003, 6);
  group.add(mesh(boom, M.darkMetal));
  const capsule = cyl(0.008, 0.008, 0.02, 12);
  capsule.rotateZ(Math.PI / 2);
  capsule.translate(0.145, 0.015, 0.1);
  group.add(mesh(capsule, M.foam));
  return { group };
}

// laptop, lid open; the screen goes on `anchor`
export function laptop(M, w = 0.33) {
  const group = new THREE.Group();
  const d = w * 0.68;
  const base = rbox(w, 0.016, d, 0.006);
  base.translate(0, 0.008, 0);
  group.add(mesh(base, M.alu));
  const lid = new THREE.Group();
  lid.position.set(0, 0.016, -d / 2);
  lid.rotation.x = -0.32;
  const shell = rbox(w, d, 0.006, 0.006);
  shell.translate(0, d / 2, -0.003);
  lid.add(mesh(shell, M.alu));
  const bez = mesh(new THREE.PlaneGeometry(w - 0.006, d - 0.006), new THREE.MeshBasicMaterial({ color: 0x050506 }));
  bez.position.set(0, d / 2, 0.0005);
  lid.add(bez);
  const anchor = new THREE.Object3D();
  anchor.position.set(0, d / 2 + 0.004, 0.001);
  lid.add(anchor);
  group.add(lid);
  return { group, anchor, screen: [w - 0.03, d - 0.035] };
}

// the ON AIR light box
export function onAir(M) {
  const group = new THREE.Group();
  const box = rbox(0.62, 0.17, 0.08, 0.02);
  group.add(mesh(box, M.body));
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ff2a40';
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#fff1f2';
  g.font = '800 84px "Archivo HR", "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = '10px';
  g.fillText('ON AIR', 256, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setScalar(2.0), toneMapped: false });
  const face = mesh(new THREE.PlaneGeometry(0.58, 0.135), mat);
  face.position.z = 0.0405;
  group.add(face);
  return { group, set(on) { mat.color.setScalar(on ? 2.0 : 0.25); } };
}

function V(x, y, z) { return new THREE.Vector3(x, y, z); }
