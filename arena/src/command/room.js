// The Higher Rank Command Center: a glass production booth on the upper ring of the arena, high over
// the crowd and level with the lighting rig, looking straight down the arena at the stage.
//
// Room space (metres): origin on the booth floor at the middle of the room, -z toward the stage.
// The front is a three-facet glass bay: a wide centre pane that leans out at the top and two
// angled side panes. The glass runs to the floor, with a glass strip let into the floor in front
// so you can see straight down to the crowd. The back half is a raised tier (mission-control style)
// that lifts the eye over the front consoles, so the stage stays in view through the glass.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { rbox } from '../arena.js';
import { stripMaterial } from '../materials.js';
import { worn } from '../tournament/real.js';
import { fabricTexture, carpetTexture, deskTexture, smudgeTexture, ceilingTexture } from './textures.js';

export const BOOTH = { r: 40, y: 14 }; // booth floor, on the stage axis (angle 0)

export const ROOM = {
  hw: 5.5, // half width
  zf: -3.0, // bottom of the centre glass
  zs: -1.6, // where the side glass meets the side walls
  xc: 2.8, // half width of the centre glass
  zb: 3.6, // back wall
  h: 3.3, // ceiling
  lean: 0.5, // the centre glass leans out this far at the top
  tierZ: 0.6, // front edge of the raised tier
  stepZ: 0.3,
  tierH: 0.45,
  deskH: 0.76,
};
const R = ROOM;

// ---------- small geometry helpers ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// a box from a to b with a w x d cross-section; `side` sets which way the depth faces
function member(a, b, w, d, side = V(0, 0, 1)) {
  const len = a.distanceTo(b);
  const g = new THREE.BoxGeometry(w, len, d);
  const dir = b.clone().sub(a).normalize();
  const x = side.clone().cross(dir).normalize();
  const z = dir.clone().cross(x).normalize();
  const m = new THREE.Matrix4().makeBasis(x, dir, z);
  m.setPosition(a.clone().add(b).multiplyScalar(0.5));
  g.applyMatrix4(m);
  return g;
}

// a flat polygon in the floor plane at height y; uv in metres; facing up or down
function flat(points, y, { down = false, holes = [] } = {}) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, down ? z : -z)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, down ? z : -z))));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

// a quad from four corners (counter-clockwise as seen from the side it faces)
function quad(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...c.toArray(), ...d.toArray()], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

// offset a polyline in the floor plane by d to its left (x, z)
function offsetLine(pts, d) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const nrm = (a, b) => { const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
    const n0 = i > 0 ? nrm(pts[i - 1], p) : null;
    const n1 = i < pts.length - 1 ? nrm(p, pts[i + 1]) : null;
    let n = n0 && n1 ? [n0[0] + n1[0], n0[1] + n1[1]] : (n0 || n1);
    const l = Math.hypot(n[0], n[1]);
    n = [n[0] / l, n[1] / l];
    const k = n0 && n1 ? 1 / Math.max(0.3, n[0] * n0[0] + n[1] * n0[1]) : 1; // miter
    out.push([p[0] + n[0] * d * k, p[1] + n[1] * d * k]);
  }
  return out;
}

// What shiny things in the room reflect: dark walls, the white ceiling lines, the violet glow of the
// arena through the glass and the purple line at its foot. (The arena's own studio environment is
// for its rig; in here it would turn every surface blue.)
function roomEnvironment(renderer, accent) {
  const env = new THREE.Scene();
  const glow = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide });
  const box = new THREE.Mesh(new THREE.BoxGeometry(11, 3.3, 6.6), glow(0x0b0c12, 1));
  box.material.side = THREE.BackSide;
  env.add(box);
  for (const x of [-2.9, 0, 2.9]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 6), glow(0xe4eaff, 7));
    m.position.set(x, 1.6, 0);
    env.add(m);
  }
  const win = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.8), glow(0x2a2470, 0.5));
  win.position.set(0, 0, -3.25);
  env.add(win);
  const stage = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.6), glow(0x6a52ff, 1.6));
  stage.position.set(0, -0.6, -3.2);
  env.add(stage);
  const line = new THREE.Mesh(new THREE.BoxGeometry(8, 0.03, 0.03), glow(accent, 4));
  line.position.set(0, -1.6, -3.1);
  env.add(line);
  const task = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), glow(0xfff3e6, 3));
  task.rotation.x = Math.PI / 2;
  task.position.set(0, 1.62, 1);
  env.add(task);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  return tex;
}

export function buildRoom({ accent = 0x9d00ff, renderer, light = false }) {
  RectAreaLightUniformsLib.init();
  const root = new THREE.Group();
  root.name = 'command-room';
  root.position.set(0, BOOTH.y, BOOTH.r);

  // ---------- materials ----------
  const fabric = fabricTexture();
  const carpet = carpetTexture();
  carpet.repeat.set(1 / 1.2, 1 / 1.2);
  const ceilTex = ceilingTexture();
  ceilTex.repeat.set(1 / 0.6, 1 / 0.6);
  const deskTex = deskTexture();
  deskTex.repeat.set(1 / 2.4, 1 / 0.6);
  const M = {
    carpet: new THREE.MeshStandardMaterial({ map: carpet, roughness: 1, metalness: 0, envMapIntensity: 0.1 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x0a0b0f, roughness: 0.82, metalness: 0.05, envMapIntensity: 0.3 }),
    fabric: new THREE.MeshStandardMaterial({ map: fabric, roughness: 0.96, metalness: 0, envMapIntensity: 0.15 }),
    ceiling: new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.95, metalness: 0, envMapIntensity: 0.15 }),
    baffle: new THREE.MeshStandardMaterial({ map: fabric, color: 0x9aa0b4, roughness: 0.96, envMapIntensity: 0.15 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x1a1d25, metalness: 0.9, roughness: 0.26, envMapIntensity: 1.4 }), // window frames catch the light lines
    alu: new THREE.MeshStandardMaterial({ color: 0x8b92a3, metalness: 1, roughness: 0.28, envMapIntensity: 1.2 }),
    desk: new THREE.MeshStandardMaterial({ map: deskTex, roughness: 0.4, metalness: 0, envMapIntensity: 0.8 }),
    deskBody: new THREE.MeshStandardMaterial({ color: 0x0f1015, roughness: 0.62, metalness: 0.2, envMapIntensity: 0.5 }),
    channel: new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 0.9, metalness: 0 }),
  };

  // worked on, not showroom: hand marks, hairlines and a little dust in the light
  worn(M.desk, { scale: 1.1, smudge: 0.9, scratch: 0.55, dust: 0.35, tint: 0.5, light: false });
  worn(M.deskBody, { scale: 1.3, smudge: 0.7, scratch: 0.5, dust: 0.3, tint: 0.4, light: false });

  // strips that glow (and show up as reflections in the glass)
  const strips = [];
  const stripMats = new Map(); // one material per colour, so the strips can be merged
  function strip(geo, color, intensity) {
    const key = `${color}:${intensity}`;
    if (!stripMats.has(key)) { const m = stripMaterial({ color, intensity }); m.uniforms.uPower.value = 1; stripMats.set(key, m); }
    const mat = stripMats.get(key);
    const mesh = new THREE.Mesh(geo, mat);
    root.add(mesh);
    strips.push({ mesh, color: new THREE.Color(color), intensity });
    return mesh;
  }

  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); root.add(m); return m; };

  // ---------- floor, tier, ceiling ----------
  const hwF = 1.7; // half width of the glass floor strip
  const gz0 = R.zf + 0.06;
  const gz1 = R.zf + 0.86;
  const floorPts = [[-R.hw, R.zb], [R.hw, R.zb], [R.hw, R.zs], [R.xc, R.zf], [-R.xc, R.zf], [-R.hw, R.zs]];
  add(flat(floorPts, 0, { holes: [[[-hwF, gz0], [-hwF, gz1], [hwF, gz1], [hwF, gz0]]] }), M.carpet);
  // tier and its step
  add(flat([[-R.hw, R.zb], [R.hw, R.zb], [R.hw, R.tierZ], [-R.hw, R.tierZ]], R.tierH), M.carpet);
  add(flat([[-R.hw, R.tierZ], [R.hw, R.tierZ], [R.hw, R.stepZ], [-R.hw, R.stepZ]], R.tierH / 2), M.carpet);
  add(quad(V(R.hw, 0, R.stepZ), V(-R.hw, 0, R.stepZ), V(-R.hw, R.tierH / 2, R.stepZ), V(R.hw, R.tierH / 2, R.stepZ)), M.wall);
  add(quad(V(R.hw, R.tierH / 2, R.tierZ), V(-R.hw, R.tierH / 2, R.tierZ), V(-R.hw, R.tierH, R.tierZ), V(R.hw, R.tierH, R.tierZ)), M.wall);
  // nosing light on each step edge
  for (const [z, y] of [[R.stepZ, R.tierH / 2], [R.tierZ, R.tierH]]) {
    const g = new THREE.BoxGeometry(R.hw * 2 - 0.1, 0.012, 0.02);
    g.translate(0, y - 0.018, z - 0.012);
    strip(g, 0x2f7dff, 1.6);
  }

  // ceiling, with three recessed light lines running toward the glass and acoustic fins between
  const ceilPts = [[-R.hw, R.zb], [R.hw, R.zb], [R.hw, R.zs], [R.xc, R.zf], [R.xc, R.zf - R.lean], [-R.xc, R.zf - R.lean], [-R.xc, R.zf], [-R.hw, R.zs]];
  add(flat(ceilPts, R.h, { down: true }), M.ceiling);
  const slotX = [-2.9, 0, 2.9];
  const slotZ0 = R.zf - R.lean + 0.55;
  const slotZ1 = R.zb - 0.35;
  const slotLen = slotZ1 - slotZ0;
  const slotMid = (slotZ0 + slotZ1) / 2;
  for (const x of slotX) {
    // the middle line stops short, clear of the ON AIR sign
    const cut = x === 0 ? 1.7 : 0;
    const ch = new THREE.BoxGeometry(0.16, 0.07, slotLen + 0.06 - cut);
    ch.translate(x, R.h - 0.03, slotMid + cut / 2);
    add(ch, M.channel);
    const g = new THREE.BoxGeometry(0.05, 0.01, slotLen - cut);
    g.translate(x, R.h - 0.07, slotMid + cut / 2);
    strip(g, 0xaebcff, 0.7); // show level: the house lines are down
  }
  {
    const fins = [];
    for (const x of [-4.4, -3.65, -2.15, -1.45, -0.72, 0.72, 1.45, 2.15, 3.65, 4.4]) {
      const z0 = Math.abs(x) > R.xc ? R.zs + 0.3 + (Math.abs(x) - R.xc) * 0 : R.zf + 0.2;
      const g = rbox(0.045, 0.32, R.zb - z0 - 0.3, 0.012);
      g.translate(x, R.h - 0.16, (z0 + R.zb - 0.3) / 2);
      fins.push(g);
    }
    add(mergeGeometries(fins), M.baffle);
  }

  // ---------- walls ----------
  // a dark plinth to waist height, fabric acoustic panels above with shadow gaps, LED reveals
  add(quad(V(-R.hw, 0, R.zb), V(-R.hw, 0, R.zs), V(-R.hw, R.h, R.zs), V(-R.hw, R.h, R.zb)), M.wall);
  add(quad(V(R.hw, 0, R.zs), V(R.hw, 0, R.zb), V(R.hw, R.h, R.zb), V(R.hw, R.h, R.zs)), M.wall);
  add(quad(V(R.hw, 0, R.zb), V(-R.hw, 0, R.zb), V(-R.hw, R.h, R.zb), V(R.hw, R.h, R.zb)), M.wall);
  {
    const panels = [];
    const y0 = 0.62;
    const y1 = R.h - 0.14;
    const ph = y1 - y0;
    // side walls: panels along z
    for (const sx of [-1, 1]) {
      const zs = [];
      for (let z = R.zs + 0.1; z + 1.1 <= R.zb - 0.05; z += 1.16) zs.push(z);
      zs.forEach((z) => {
        const g = rbox(0.05, ph, 1.1, 0.01);
        g.translate(sx * (R.hw - 0.03), y0 + ph / 2, z + 0.55);
        panels.push(g);
      });
    }
    // back wall
    for (let x = -R.hw + 0.12; x + 1.1 <= R.hw - 0.1; x += 1.16) {
      const g = rbox(1.1, ph, 0.05, 0.01);
      g.translate(x + 0.55, y0 + ph / 2, R.zb - 0.03);
      panels.push(g);
    }
    add(mergeGeometries(panels), M.fabric);
    // vertical light reveals on the side walls
    for (const sx of [-1, 1]) {
      for (const z of [R.zs + 0.1 + 1.16 * 2 - 0.03, R.zs + 0.1 + 1.16 * 4 - 0.03]) {
        const g = new THREE.BoxGeometry(0.012, ph, 0.016);
        g.translate(sx * (R.hw - 0.012), y0 + ph / 2, z);
        strip(g, accent, 1.5);
      }
    }
    // plinth top edge: a thin aluminium line
    const rails = [];
    for (const sx of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.02, 0.012, R.zb - R.zs);
      g.translate(sx * (R.hw - 0.01), y0 - 0.02, (R.zs + R.zb) / 2);
      rails.push(g);
    }
    const g = new THREE.BoxGeometry(R.hw * 2, 0.012, 0.02);
    g.translate(0, y0 - 0.02, R.zb - 0.01);
    rails.push(g);
    add(mergeGeometries(rails), M.alu);
  }

  // ---------- glass ----------
  // facets: bottom-left, bottom-right, top-right, top-left (seen from inside)
  const nC = V(0, R.lean, R.h).normalize(); // centre pane normal, pointing into the room
  const inward = (f) => (f.name === 'centre' ? nC.clone() : f.name === 'floor' ? V(0, 1, 0) : f.b.clone().sub(f.a).cross(V(0, 1, 0)).normalize());
  const facets = [
    { name: 'left', a: V(-R.hw, 0, R.zs), b: V(-R.xc, 0, R.zf), c: V(-R.xc, R.h, R.zf), d: V(-R.hw, R.h, R.zs) },
    { name: 'centre', a: V(-R.xc, 0, R.zf), b: V(R.xc, 0, R.zf), c: V(R.xc, R.h, R.zf - R.lean), d: V(-R.xc, R.h, R.zf - R.lean) },
    { name: 'right', a: V(R.xc, 0, R.zf), b: V(R.hw, 0, R.zs), c: V(R.hw, R.h, R.zs), d: V(R.xc, R.h, R.zf) },
  ];
  const smudge = smudgeTexture();
  const glassUniforms = { uClear: { value: 1 }, uSmudge: { value: smudge }, uAccent: { value: new THREE.Color(accent) } };
  const glassMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: glassUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorld; varying vec3 vN; varying vec2 vUv;
      void main(){
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uClear; uniform sampler2D uSmudge; uniform vec3 uAccent;
      varying vec3 vWorld; varying vec3 vN; varying vec2 vUv;
      // What the glass reflects: the main site's arena environment (light columns, the ring of light
      // at truss height, the roof, the stage's accent glow). Written with squares only: pow() of a
      // negative is NaN on some GPUs.
      vec3 arenaEnv(vec3 r){
        float up = r.y;
        vec2 e = r.zx / max(length(r.zx), 1e-4);
        vec2 z2 = vec2(e.x * e.x - e.y * e.y, 2.0 * e.x * e.y);
        vec2 z4 = vec2(z2.x * z2.x - z2.y * z2.y, 2.0 * z2.x * z2.y);
        vec2 z6 = vec2(z4.x * z2.x - z4.y * z2.y, z4.x * z2.y + z4.y * z2.x);
        vec2 z7 = vec2(z6.x * e.x - z6.y * e.y, z6.x * e.y + z6.y * e.x);
        float b = max(0.5 + 0.5 * (z7.x * 0.825336 - z7.y * 0.564642), 0.0);
        float b2 = b * b; float b4 = b2 * b2; float b8 = b4 * b4; float b16 = b8 * b8;
        float cols = b16 * b16 * b8 * smoothstep(-0.05, 0.3, up) * (1.0 - smoothstep(0.6, 0.95, up));
        float re = (up - 0.38) * 8.0;
        float ring = exp(-re * re);
        float roof = smoothstep(0.55, 1.0, up);
        // (roof dimmed from the main site's 0.35: across a whole window it read as a grey veil)
        vec3 c = vec3(0.50, 0.70, 1.0) * (cols * 1.6 + ring * 0.55 + roof * 0.08);
        c += uAccent * 0.16 * smoothstep(0.0, -0.5, up);
        return c;
      }
      void main(){
        vec3 V = normalize(cameraPosition - vWorld);
        // clamp before pow: rounding can push 1 - ndv a hair below zero face-on, and pow() of a
        // negative is NaN, which bloom then smears into a black block
        float ndv = clamp(abs(dot(normalize(vN), V)), 0.0, 1.0);
        float fres = 0.04 + 0.96 * pow(max(1.0 - ndv, 0.0), 5.0);
        float s = texture2D(uSmudge, vUv).r;
        // a faint blue-grey body tint, a sheen at grazing angles, and the marks catching light
        vec3 col = vec3(0.010, 0.016, 0.028) + vec3(0.10, 0.12, 0.16) * fres + vec3(0.55, 0.62, 0.8) * s * 0.06;
        float a = 0.08 + fres * 0.4 + s * 0.18;
        // uClear 0 = smoked dark (arrival), 1 = clear
        a = mix(0.94, a, uClear);
        col = mix(vec3(0.004, 0.005, 0.009), col, uClear);
        // the arena's light reflected in the pane, stronger at a glancing angle; added on top of
        // whatever is seen through the glass (divided by alpha because the blend multiplies by it)
        vec3 n = normalize(vN);
        if (dot(n, V) < 0.0) n = -n;
        vec3 env = arenaEnv(reflect(-V, n)) * (0.012 + 0.13 * fres) * uClear;
        col += env / max(a, 0.05);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const panes = new THREE.Group();
  root.add(panes);
  for (const f of facets) {
    const m = new THREE.Mesh(quad(f.a, f.b, f.c, f.d), glassMat);
    m.renderOrder = 10;
    panes.add(m);
  }
  // the glass floor strip
  {
    const g = quad(V(-hwF, 0.004, gz1), V(hwF, 0.004, gz1), V(hwF, 0.004, gz0), V(-hwF, 0.004, gz0));
    const m = new THREE.Mesh(g, glassMat);
    m.renderOrder = 10;
    panes.add(m);
    const fr = [];
    fr.push(member(V(-hwF - 0.03, 0.006, gz0), V(hwF + 0.03, 0.006, gz0), 0.05, 0.012, V(0, 1, 0)));
    fr.push(member(V(-hwF - 0.03, 0.006, gz1), V(hwF + 0.03, 0.006, gz1), 0.05, 0.012, V(0, 1, 0)));
    fr.push(member(V(-hwF, 0.006, gz0), V(-hwF, 0.006, gz1), 0.05, 0.012, V(0, 1, 0)));
    fr.push(member(V(hwF, 0.006, gz0), V(hwF, 0.006, gz1), 0.05, 0.012, V(0, 1, 0)));
    // two support beams under the glass, seen when you look down through it
    for (const x of [-hwF / 3, hwF / 3]) fr.push(member(V(x, -0.06, gz0), V(x, -0.06, gz1), 0.06, 0.12, V(0, 1, 0)));
    add(mergeGeometries(fr), M.alu);
  }

  // mullions: slim dark posts between panes, a sill and a head rail on every facet,
  // and solid fins where the leaning centre pane meets the upright side panes
  {
    const mull = [];
    const W = 0.07;
    const D = 0.16;
    for (const f of facets) {
      const n = inward(f);
      mull.push(member(f.a, f.b, W, D, n)); // sill
      mull.push(member(f.d, f.c, W, D, n)); // head
      const splits = f.name === 'centre' ? [1 / 3, 2 / 3] : [0.5];
      for (const t of splits) mull.push(member(f.a.clone().lerp(f.b, t), f.d.clone().lerp(f.c, t), W * 0.85, D, n));
    }
    for (const sx of [-1, 1]) {
      mull.push(member(V(sx * R.xc, 0, R.zf), V(sx * R.xc, R.h, R.zf - R.lean), 0.085, 0.16, nC));
      mull.push(member(V(sx * R.xc, 0, R.zf), V(sx * R.xc, R.h, R.zf), 0.085, 0.16, V(-sx, 0, 0)));
      mull.push(member(V(sx * R.hw, 0, R.zs), V(sx * R.hw, R.h, R.zs), 0.12, 0.2, V(-sx, 0, 0)));
      // fin: the triangle between the two corner posts
      const fin = new THREE.BufferGeometry();
      fin.setAttribute('position', new THREE.Float32BufferAttribute([sx * R.xc, 0, R.zf, sx * R.xc, R.h, R.zf - R.lean, sx * R.xc, R.h, R.zf], 3));
      fin.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 1, 0, 1], 2));
      fin.computeVertexNormals();
      const fm = new THREE.Mesh(fin, M.frame.clone());
      fm.material.side = THREE.DoubleSide;
      root.add(fm);
    }
    add(mergeGeometries(mull.map((g) => g.toNonIndexed())), M.frame);
    // a light line along the foot of the glass
    for (const f of facets) {
      const n = f.b.clone().sub(f.a).cross(V(0, 1, 0)).normalize();
      const a = f.a.clone().addScaledVector(n, 0.1).setY(0.012);
      const b = f.b.clone().addScaledVector(n, 0.1).setY(0.012);
      strip(member(a, b, 0.012, 0.025, V(0, 1, 0)), accent, 1.5);
    }
  }

  // ---------- desks ----------
  // the producer's desk on the front edge of the tier: the first thing in front of you
  {
    const top = rbox(4.4, 0.045, 0.78, 0.012);
    top.translate(0, R.tierH + R.deskH, R.tierZ + 0.39);
    add(top, M.desk);
    const body = [];
    for (const sx of [-1, 1]) {
      const p = rbox(0.48, R.deskH - 0.02, 0.7, 0.01);
      p.translate(sx * 1.9, R.tierH + (R.deskH - 0.02) / 2, R.tierZ + 0.39);
      body.push(p);
    }
    const modesty = rbox(3.3, 0.46, 0.025, 0.006);
    modesty.translate(0, R.tierH + R.deskH - 0.27, R.tierZ + 0.04);
    body.push(modesty);
    add(mergeGeometries(body), M.deskBody);
    const edge = new THREE.BoxGeometry(4.38, 0.008, 0.01);
    edge.translate(0, R.tierH + R.deskH + 0.012, R.tierZ + 0.004);
    add(edge, M.alu);
    const glow = new THREE.BoxGeometry(4.1, 0.008, 0.02);
    glow.translate(0, R.tierH + R.deskH - 0.03, R.tierZ + 0.76);
    strip(glow, accent, 1.2);
  }
  // console wings: L-shaped desks following the glass on both sides, leaving the middle open
  // down to the glass floor
  for (const sx of [-1, 1]) {
    const line = sx < 0
      ? [[-R.hw + 0.05, R.zs], [-R.xc, R.zf], [-1.95, R.zf]]
      : [[1.95, R.zf], [R.xc, R.zf], [R.hw - 0.05, R.zs]];
    // offsetLine moves to the left of travel, which along these lines is into the room
    const front = offsetLine(line, 0.4);
    const back = offsetLine(line, 1.22);
    const shape = new THREE.Shape([...front, ...back.reverse()].map(([x, z]) => new THREE.Vector2(x, -z)));
    const top = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
    top.rotateX(-Math.PI / 2);
    top.translate(0, R.deskH - 0.04, 0);
    add(top, M.desk);
    // window-side panel, end panels, and a light under the operator's edge
    const parts = [];
    const fr = offsetLine(line, 0.43);
    for (let i = 0; i < fr.length - 1; i++) {
      parts.push(member(V(fr[i][0], 0, fr[i][1]), V(fr[i + 1][0], 0, fr[i + 1][1]), 0.025, R.deskH - 0.05, V(0, 1, 0)).translate(0, (R.deskH - 0.05) / 2, 0));
    }
    const bk = offsetLine(line, 1.18);
    for (const i of [0, bk.length - 1]) {
      const a = V(fr[i][0], 0, fr[i][1]);
      const b = V(bk[i][0], 0, bk[i][1]);
      parts.push(member(a, b, 0.04, R.deskH - 0.05, V(0, 1, 0)).translate(0, (R.deskH - 0.05) / 2, 0));
    }
    add(mergeGeometries(parts.map((g) => g.toNonIndexed())), M.deskBody);
    const ub = offsetLine(line, 1.14);
    for (let i = 0; i < ub.length - 1; i++) {
      strip(member(V(ub[i][0], R.deskH - 0.055, ub[i][1]), V(ub[i + 1][0], R.deskH - 0.055, ub[i + 1][1]), 0.01, 0.018, V(0, 1, 0)), accent, 1.4);
    }
  }

  // ---------- light ----------
  // Soft area lights are the costliest thing in the room (each one is worked out for every pixel of
  // every lit surface), so the room uses four broad ones that add up to the same light as the
  // fittings you see: the ceiling lines, the arena glow through the glass, the producer's task
  // light and the task lights over the console wings.
  const lights = [];
  const spill = [];
  if (light) {
    // Built-in graphics: point lights in the same places (far cheaper than area lights), and the
    // arena's glow through the glass folded into the fill light below.
    for (const [x, y, z, c, i, d] of [
      [-1.9, R.h - 0.35, 0.3, 0xb9c6ff, 1.0, 7.5], [1.9, R.h - 0.35, 0.3, 0xb9c6ff, 1.0, 7.5], // ceiling lines
      [0, R.h - 0.4, R.tierZ + 0.45, 0xc9d4ff, 0.8, 3.4], // producer's task light
      [-3.4, R.h - 0.5, -2.0, 0xb9c6ff, 1.0, 4.5], [3.4, R.h - 0.5, -2.0, 0xb9c6ff, 1.0, 4.5], // over the wings
    ]) {
      const l = new THREE.PointLight(c, i, d, 2);
      l.position.set(x, y, z);
      root.add(l);
      lights.push({ light: l, base: i });
    }
    const g = new THREE.BoxGeometry(2.6, 0.012, 0.5);
    g.translate(0, R.h - 0.05, R.tierZ + 0.45);
    strip(g, 0xc9d4ff, 0.22);
  } else {
    {
      const l = new THREE.RectAreaLight(0xb9c6ff, 0.4, 6.0, slotLen);
      l.position.set(0, R.h - 0.08, slotMid);
      l.rotation.x = -Math.PI / 2;
      root.add(l);
      lights.push({ light: l, base: 0.4 });
    }
    // the arena's glow coming in through the glass: one panel across the whole bay
    {
      const l = new THREE.RectAreaLight(0x7d86ff, 0.5, R.hw * 2, R.h * 0.9);
      l.position.set(0, R.h * 0.5, R.zf + 0.1);
      l.quaternion.setFromUnitVectors(V(0, 0, -1), nC);
      root.add(l);
      spill.push({ light: l, base: 0.5 });
    }
    // task light over the producer's desk: a soft neutral pool on the desk top
    {
      const l = new THREE.RectAreaLight(0xc3cfff, 2.1, 2.6, 0.5);
      l.position.set(0, R.h - 0.06, R.tierZ + 0.45);
      l.rotation.x = -Math.PI / 2;
      root.add(l);
      lights.push({ light: l, base: 2.1 });
      const g = new THREE.BoxGeometry(2.6, 0.012, 0.5);
      g.translate(0, R.h - 0.05, R.tierZ + 0.45);
      strip(g, 0xc9d4ff, 0.22);
    }
    // task lights over the console wings: two light lines in the ceiling, one broad light below them
    {
      const l = new THREE.RectAreaLight(0xb9c6ff, 0.7, 10, 1.0);
      l.position.set(0, R.h - 0.06, -2.1);
      l.rotation.x = -Math.PI / 2;
      root.add(l);
      lights.push({ light: l, base: 0.7 });
    }
  }
  for (const sx of [-1, 1]) {
    const g = new THREE.BoxGeometry(2.4, 0.012, 0.05);
    g.rotateY(sx * 0.48);
    g.translate(sx * 3.75, R.h - 0.05, -2.0);
    strip(g, 0xaebcff, 0.6);
  }
  const fill = light ? new THREE.HemisphereLight(0x3a3c70, 0x0b0a12, 0.55) : new THREE.HemisphereLight(0x30364a, 0x0b0a12, 0.3);
  fill.position.set(0, 2, 0);
  root.add(fill);

  // ---------- reflections of the room's light lines in the glass ----------
  // Mirror copies of every glowing strip across each pane, faint and additive, clipped to the pane
  // as seen from the camera (the clip planes are refreshed every frame in update()).
  const reflections = [];
  {
    // only the low lines (floor, steps, desks, wall reveals): long ceiling lines mirrored in the
    // leaning glass read as solid rods hanging over the arena
    const low = strips.filter((s) => { s.mesh.geometry.computeBoundingBox(); return s.mesh.geometry.boundingBox.max.y < R.h - 0.3; });
    const parts = low.map((s) => {
      const g = s.mesh.geometry.index ? s.mesh.geometry.toNonIndexed() : s.mesh.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3);
      const c = s.color.clone().multiplyScalar(Math.min(1.6, s.intensity * 0.42));
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return g;
    });
    const all = mergeGeometries(parts);
    for (const f of facets.concat([{ name: 'floor', a: V(-hwF, 0, gz1), b: V(hwF, 0, gz1), c: V(hwF, 0, gz0), d: V(-hwF, 0, gz0) }])) {
      const n = inward(f);
      const d0 = n.dot(f.a);
      const mirror = new THREE.Matrix4().set(
        1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, 2 * d0 * n.x,
        -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, 2 * d0 * n.y,
        -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, 2 * d0 * n.z,
        0, 0, 0, 1,
      );
      const planes = [new THREE.Plane(), new THREE.Plane(), new THREE.Plane(), new THREE.Plane()];
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: f.name === 'floor' ? 0.04 : f.name === 'centre' ? 0.06 : 0.05,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: planes, fog: false,
      });
      const mesh = new THREE.Mesh(all, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(mirror);
      mesh.renderOrder = 11;
      mesh.frustumCulled = false;
      root.add(mesh);
      reflections.push({ mesh, planes, corners: [f.a, f.b, f.c, f.d] });
    }
  }

  // ---------- per frame ----------
  const _w = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
  const _c = V(0, 0, 0);
  const _n = V(0, 0, 0);
  const _e1 = V(0, 0, 0);
  const _e2 = V(0, 0, 0);
  function update({ time, camera, clear = 1, lightsOn = 1 }) {
    glassUniforms.uClear.value = clear;
    for (const s of strips) {
      s.mesh.material.uniforms.uTime.value = time;
      s.mesh.material.uniforms.uPower.value = lightsOn;
    }
    for (const l of lights) l.light.intensity = l.base * lightsOn;
    for (const l of spill) l.light.intensity = l.base * (0.25 + 0.75 * clear);
    // clip each reflection to its pane, as seen from where the camera is now
    root.updateMatrixWorld();
    for (const r of reflections) {
      for (let i = 0; i < 4; i++) _w[i].copy(r.corners[i]).applyMatrix4(root.matrixWorld);
      _c.set(0, 0, 0).add(_w[0]).add(_w[1]).add(_w[2]).add(_w[3]).multiplyScalar(0.25);
      for (let i = 0; i < 4; i++) {
        const a = _w[i];
        const b = _w[(i + 1) % 4];
        _e1.subVectors(a, camera.position);
        _e2.subVectors(b, camera.position);
        _n.crossVectors(_e1, _e2).normalize();
        if (_n.dot(_e1.subVectors(_c, camera.position)) < 0) _n.negate();
        r.planes[i].setFromNormalAndCoplanarPoint(_n, camera.position);
      }
    }
  }

  const env = roomEnvironment(renderer, accent);
  return { root, env, update, M, strips, facets, glassUniforms };
}
