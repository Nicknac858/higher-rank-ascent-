// The Ascent: Higher Rank's championship trophy. Four arms of dark metal bladed with opal; between them three
// crystal chevrons, the Higher Rank mark in the round, float up round a spire. Modelled in tools/bake/ascent.py.
// The metal mirrors the real arena; the opal is lit from inside, its colours shift as you walk round it.
import * as THREE from 'three';
import modelText from './ascent-model.b64.txt?raw';
import { DIM } from '../arena.js';
import { shockMaterial } from './trophy.js';

const PED_TOP = DIM.stageH + 0.32, HEIGHT = 4.42, N = 4, TAU = Math.PI * 2;

function readModel() {
  const bin = Uint8Array.from(atob(modelText), (c) => c.charCodeAt(0));
  const hl = new DataView(bin.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(bin.subarray(4, 4 + hl)));
  let at = 4 + hl;
  const take = (bytes) => { const b = bin.slice(at, at + bytes).buffer; at += bytes; return b; };
  const geo = {};
  for (const [name, [nv, ni]] of Object.entries(head.parts)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(take(nv * 6)), (v) => (v / 32767) * 5), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(take(nv * 6)), 3, true));
    g.setAttribute('aBake', new THREE.BufferAttribute(new Uint8Array(take(nv * 4)), 4, true)); // open sky, crystal light, cut edge, tier / 255
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(take(ni * 2)), 1));
    geo[name] = g;
  }
  return { geo, head };
}

// what the trophy sees: the arena itself, plus the soft boxes a photographer would bring for silverware
const EYE = new THREE.Vector3(0, 3.4, 0);
function surroundings(renderer, hall, size, type) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(90, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { tHall: { value: hall }, uHas: { value: hall ? 1 : 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform samplerCube tHall; uniform float uHas; varying vec3 vP; void main(){ vec3 d = normalize(vP); vec3 c = uHas > 0.5 ? min(textureCube(tHall, d).rgb, vec3(7.0)) * 1.35 : vec3(0.02, 0.024, 0.045); gl_FragColor = vec4(c + mix(vec3(0.075, 0.09, 0.14), vec3(0.035, 0.04, 0.065), smoothstep(-0.75, 0.25, d.y)) + vec3(0.07, 0.08, 0.11) * smoothstep(0.35, 0.9, d.y), 1.0); }',
  })));
  const box = (a, y, w, h, hex, k) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(hex).multiplyScalar(k) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // brightest in the middle, a clean edge at the sides, melting away at the ends
      fragmentShader: 'varying vec2 vUv; uniform vec3 uC; void main(){ vec2 q = abs(vUv - 0.5) * 2.0; float e = (1.0 - smoothstep(0.86, 1.0, q.x)) * (1.0 - smoothstep(0.45, 1.0, q.y)); gl_FragColor = vec4(uC * e * (0.55 + 0.45 * (1.0 - q.x * q.x)), 1.0); }',
    }));
    b.position.set(Math.sin(a) * 50, y, Math.cos(a) * 50); b.lookAt(0, 0, 0); b.renderOrder = 1; env.add(b);
  };
  // tall strips round the room: each blade picks up a white streak beside a dark gap
  box(0.42, 4, 15, 74, 0xffffff, 3.2); box(0.78, 4, 2.4, 58, 0xdfe8ff, 2.2);
  box(1.75, 2, 6, 54, 0x3f86ff, 2.2); box(2.55, 4, 13, 72, 0xf4f7ff, 2.7); box(3.45, 0, 4, 46, 0xff3fb4, 1.5);
  box(4.25, 4, 15, 74, 0xffffff, 3.0); box(4.62, 4, 2.2, 58, 0xdfe8ff, 2.0); box(5.55, 2, 5, 54, 0x5a7dff, 2.0);
  // two overhead
  box(-0.7, 52, 34, 14, 0xffffff, 2.4); box(2.2, 54, 30, 12, 0xeaf0ff, 2.0);
  // light coming up off the lacquered deck
  for (let k = 0; k < 6; k++) box(k * 1.047 + 0.2, -40, 15, 30, k % 2 ? 0x7fa6ff : 0xffffff, 1.5);
  const rt = new THREE.WebGLCubeRenderTarget(size, { type, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const eye = new THREE.CubeCamera(0.5, 200, rt);
  eye.update(renderer, env);
  env.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return rt;
}

const VERT = /* glsl */ `
  attribute vec4 aBake; uniform float uTime, uLift[4], uSpin;
  varying vec3 vW, vO, vNo; centroid varying vec3 vN; varying vec3 vBake; varying float vTier;
  void main(){
    vec4 p = vec4(position, 1.0); vec3 n = normal; float tier = floor(aBake.w * 255.0 + 0.5);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
    #endif
    vO = p.xyz; vNo = n; vBake = aBake.xyz; vTier = tier;
    if (tier > 0.5) { // the floating pieces: each tier rides at its own height, all turn together
      float c = cos(uSpin), s = sin(uSpin); mat3 m = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
      p.xyz = m * p.xyz; n = m * n; p.y += uLift[int(tier - 0.5)];
    }
    vec4 w = modelMatrix * p; vW = w.xyz; vN = mat3(modelMatrix) * n;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const COMMON = /* glsl */ `
  uniform samplerCube tEnv; uniform float uTime, uIgnite, uSurge, uLit, uClimb;
  varying vec3 vW, vO, vNo; centroid varying vec3 vN; varying vec3 vBake; varying float vTier;
  // the hall is about eleven metres round the cup, not infinitely far: reflections slide as they should
  vec3 hall(vec3 p, vec3 d, float lod){
    p -= vec3(0.0, ${EYE.y.toFixed(1)}, 0.0);
    float b = dot(p, d), c = dot(p, p) - 169.0;
    return textureLod(tEnv, p + d * (-b + sqrt(max(b * b - c, 0.0))), lod).rgb;
  }
  float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float ns(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
  // the crystal's palette: ice blue, deep violet, rose; it runs through them and back
  vec3 opal(float k){ float a = 0.5 + 0.5 * sin(6.2832 * k), b = 0.5 + 0.5 * sin(6.2832 * (k * 0.63 + 0.31));
    vec3 c = mix(vec3(0.07, 0.50, 1.0), vec3(0.34, 0.10, 1.0), smoothstep(0.15, 0.75, a)); return mix(c, vec3(1.0, 0.20, 0.72), smoothstep(0.62, 1.0, b) * 0.85); }
  // light that climbs the trophy every few seconds: base, arms, one chevron after another, tip
  float climb(float y){ float d = uClimb * 6.4 - 0.8 - y; return exp(-d * d * 5.0); }`;
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

function steelMaterial(u) {
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT,
    fragmentShader: `${COMMON}
      void main(){
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
        // dark steel, brushed along its length, worn a little where hands take hold
        float grain = ns(vO * vec3(9.0, 160.0, 9.0)) - 0.5, wear = ns(vO * 4.3) * 0.6 + ns(vO * 17.0) * 0.4;
        N = normalize(N + 0.016 * grain * vec3(0.3, 1.0, 0.3));
        float nv = clamp(dot(N, V), 0.0, 1.0); vec3 R = reflect(-V, N);
        float lod = 3.1 + 1.6 * smoothstep(0.45, 0.8, wear); lod = max(lod, log2(1.0 + 1300.0 * length(fwidth(vN))) - 0.4);
        float ao = vBake.x, open = clamp(pow(max(nv + ao, 0.0), 1.5) - 1.0 + ao, 0.0, 1.0);
        float edge = vBake.z; // bevels are rubbed bright
        vec3 tint = mix(vec3(0.115, 0.118, 0.145), vec3(0.62, 0.64, 0.74), edge * 0.8); tint = mix(tint, vec3(1.0), pow(1.0 - nv, 5.0) * 0.8);
        vec3 c = tint * hall(vW, R, lod) * open * 1.25 + tint * 0.018 * ao;
        // the crystals next to it colour the metal
        vec3 near = opal(vO.y * 0.42 + 0.35 * sin(atan(vO.x, vO.z) * 2.0));
        c += near * vBake.y * (0.08 + 0.42 * uIgnite + 0.8 * uSurge + 0.9 * climb(vW.y - ${PED_TOP.toFixed(2)}) * uIgnite) * (0.16 + 0.35 * edge);
        vec3 L1 = normalize(vec3(-7.5, 10.0, 7.5)), L2 = normalize(vec3(8.5, 9.0, -9.5)), L3 = normalize(vec3(6.0, 7.0, 9.0));
        c += open * (0.16 + 0.8 * edge) * (vec3(1.0, 0.98, 0.95) * 1.5 * pow(max(dot(R, L1), 0.0), 60.0) + vec3(0.6, 0.72, 1.0) * 1.4 * pow(max(dot(R, L2), 0.0), 60.0) + 0.9 * pow(max(dot(R, L3), 0.0), 80.0));
        gl_FragColor = vec4(min(c, vec3(6.0)) * uLit, 1.0);
        ${END}
      }`,
  });
}

function opalMaterial(u, steps) {
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT, defines: { STEPS: steps },
    fragmentShader: `${COMMON}
      uniform float uSpin;
      void main(){
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN), No = normalize(vNo);
        vec3 Vo = V; if (vTier > 0.5) { float c = cos(uSpin), s = sin(uSpin); Vo = vec3(c * V.x - s * V.z, V.y, s * V.x + c * V.z); } // the look, in the piece's own frame
        float nv = clamp(dot(N, V), 0.0, 1.0), F = 0.045 + 0.955 * pow(1.0 - nv, 5.0);
        vec3 d = refract(-Vo, No, 1.0 / 1.45);
        // look into it: clouds of colour at different depths slide against each other as you move, split by flat flaws
        vec3 p = vO * 2.6 + vTier * 5.0, glow = vec3(0.0); float left = 1.0, veil = 0.0;
        for (int k = 0; k < STEPS; k++) {
          float z = (float(k) + 0.35) / float(STEPS); vec3 q = p + d * z * 1.5;
          float a = ns(q * 1.1 + vec3(0.0, -uTime * 0.05, 0.0)), b = ns(q * 3.6 + a * 2.5), den = smoothstep(0.42, 0.86, a * 0.6 + b * 0.4);
          float f1 = abs(fract(dot(q, vec3(0.62, 0.55, -0.56)) * 1.35 + 0.3 * a) - 0.5), f2 = abs(fract(dot(q, vec3(-0.7, 0.45, 0.55)) * 1.1) - 0.5);
          float flaw = smoothstep(0.035, 0.0, f1) + 0.7 * smoothstep(0.03, 0.0, f2);
          vec3 col = opal(a * 0.9 + vO.y * 0.16 + 0.22 * nv + 0.08 * No.y);
          glow += left * (col * (0.20 + 2.7 * den * den) + (col * 0.75 + 0.22) * (flaw * 0.5 * b + 2.4 * pow(b, 9.0))) / float(STEPS); left *= 1.0 - 0.5 * den; veil += den;
        }
        glow *= 2.0; veil /= float(STEPS);
        // a warm heart low in the spire and under the chevrons, as if something burns in there
        float core = exp(-dot(vO.xz, vO.xz) * 7.0) * exp(-pow((vO.y - 2.35) * 1.2, 2.0)) * step(0.5, vTier);
        glow = mix(glow, vec3(2.6, 0.56, 0.08) * (0.22 + 2.4 * veil * veil + 0.7 * dot(glow, vec3(0.33))) + vec3(1.0, 0.75, 0.35) * pow(core, 4.0) * 0.8, clamp(core * 1.1, 0.0, 0.92));
        // flecks that catch the light one at a time
        vec3 fc = floor(vO * 34.0 + d * 2.0); float fl = h31(fc); glow += step(0.992, fl) * pow(0.5 + 0.5 * sin(fl * 900.0 + dot(Vo, vec3(31.0, 23.0, 27.0))), 6.0) * vec3(1.6);
        // what comes through from the room behind, and what the cut face mirrors
        vec3 through = hall(vW, normalize(refract(-V, N, 1.0 / 1.45) + 0.18 * vec3(ns(p * 2.0), ns(p * 2.0 + 4.0), ns(p * 2.0 + 8.0)) - 0.09), 3.2);
        vec3 mirror = hall(vW, reflect(-V, N), 0.8);
        float facet = 0.42 + 0.95 * pow(clamp(0.5 + 0.5 * dot(No, normalize(vec3(-0.45, 0.75, 0.5))), 0.0, 1.0), 2.4); // each cut has its own shade
        float ao = mix(0.45, 1.0, vBake.x), up = climb(vW.y - ${PED_TOP.toFixed(2)}) * uIgnite;
        glow = max(mix(vec3(dot(glow, vec3(0.3, 0.59, 0.11))), glow, 1.35), vec3(0.0));
        vec3 c = glow * facet * ao * (0.10 + 0.74 * uIgnite + 0.55 * uSurge + 0.9 * up) + through * vec3(0.30, 0.34, 0.95) * 0.75 * ao + mirror * F * 1.15;
        c += pow(1.0 - nv, 2.5) * vec3(0.38, 0.45, 1.0) * 0.26 * (0.3 + 0.7 * uIgnite); // the rim goes milky
        c = mix(c, (glow * 0.6 + vec3(0.50, 0.60, 1.0)) * (0.25 + 0.75 * uIgnite + 0.6 * up) + mirror * 0.5, vBake.z * 0.62); // ground edges
        gl_FragColor = vec4(min(c, vec3(6.0)) * uLit, 1.0);
        ${END}
      }`,
  });
}

function glowMaterial(u) {
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT,
    fragmentShader: `${COMMON}
      void main(){
        float y = vW.y - ${PED_TOP.toFixed(2)}, flow = 0.72 + 0.28 * sin(vO.y * 9.0 - uTime * 2.2);
        vec3 col = mix(vec3(0.16, 0.42, 1.0), vec3(0.62, 0.16, 1.0), 0.5 + 0.5 * sin(vO.y * 1.7 + atan(vO.x, vO.z) + uTime * 0.25));
        gl_FragColor = vec4((col * 1.5 + 0.16) * flow * (0.05 + 0.95 * uIgnite + 1.4 * uSurge + 1.6 * climb(y) * uIgnite) * uLit, 1.0);
        ${END}
      }`,
  });
}

// brushed steel with the words cut into it
function plateTexture() {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), paint = () => {
    const base = g.createLinearGradient(0, 0, W, H); base.addColorStop(0, '#8c8f9d'); base.addColorStop(0.42, '#d9dce8'); base.addColorStop(0.6, '#a3a6b5'); base.addColorStop(1, '#7c7f8f');
    g.globalAlpha = 1; g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 900; k++) { g.globalAlpha = 0.05 + Math.random() * 0.08; g.fillStyle = Math.random() < 0.5 ? '#fff' : '#20222c'; g.fillRect(Math.random() * W - 200, Math.random() * H, 200 + Math.random() * 700, 1 + Math.random()); }
    g.globalAlpha = 1; g.textAlign = 'center';
    const cut = (t, y, font, w) => { g.font = font; g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillText(t, W / 2, y + 3, w); g.fillStyle = '#15161f'; g.fillText(t, W / 2, y, w); };
    cut('HIGHER RANK', 262, "900 132px 'Archivo Variable', 'Archivo', sans-serif", W * 0.80);
    cut('ZERO BUILD DUOS CHAMPION', 378, "750 62px 'Archivo Variable', 'Archivo', sans-serif", W * 0.80);
  };
  paint();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  document.fonts?.ready.then(() => { paint(); t.needsUpdate = true; });
  return t;
}

export function buildAscent({ renderer, detail = 1, type = THREE.HalfFloatType }) {
  const fine = detail > 0, { geo, head } = readModel();
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  let env = surroundings(renderer, null, 64, type);
  const u = { tEnv: { value: env.texture }, uTime: { value: 0 }, uIgnite: { value: 0 }, uSurge: { value: 0 }, uLit: { value: 1 }, uClimb: { value: 0 }, uSpin: { value: 0 }, uLift: { value: [0, 0, 0, 0] } };
  const steel = steelMaterial(u), opal = opalMaterial(u, fine ? 6 : 3), glow = glowMaterial(u);
  const four = (g, m) => { const o = new THREE.InstancedMesh(g, m, N), q = new THREE.Matrix4(); for (let k = 0; k < N; k++) o.setMatrixAt(k, q.makeRotationY((k / N) * TAU)); o.computeBoundingSphere(); return o; };
  const solid = [new THREE.Mesh(geo.body, steel), four(geo.steel, steel), four(geo.opal, opal), new THREE.Mesh(geo.spire, opal)];
  solid.forEach((o) => { o.castShadow = true; });
  body.add(...solid, four(geo.glow, glow));

  // the four plates
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture(), metalness: 0.75, roughness: 0.34, envMapIntensity: 1.5 });
  const [pc, pu, pv] = head.plate.map((a) => new THREE.Vector3(...a)), pg = new THREE.BufferGeometry();
  const at = (x, y) => pc.clone().addScaledVector(pu, x).addScaledVector(pv, y);
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([[-0.327, -0.385], [0.327, -0.385], [0.282, 0.385], [-0.282, 0.385]].flatMap(([x, y]) => at(x, y).toArray())), 3));
  pg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0.93, 1, 0.07, 1]), 2)); pg.setIndex([0, 1, 2, 0, 2, 3]); pg.computeVertexNormals();
  body.add(four(pg, plateMat));

  // loose crystals hanging in the light between the arms
  const COUNT = 7, loose = new THREE.InstancedMesh(geo.float, opal, COUNT);
  loose.frustumCulled = false; loose.instanceMatrix.setUsage(THREE.DynamicDrawUsage); body.add(loose);
  // that light: a soft column, brightest at the foot
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.36, 1.5, 40, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: u,
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vW; void main(){ vUv = uv; vec4 q = modelMatrix * vec4(position, 1.0); vW = q.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: 'varying vec2 vUv; varying vec3 vN, vW; uniform float uIgnite, uSurge, uTime; void main(){ float e = abs(dot(normalize(vN), normalize(cameraPosition - vW))); float y = clamp(1.0 - vUv.y, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.5, 0.2, 1.0), vec3(0.25, 0.5, 1.0), y) * y * y * smoothstep(0.1, 0.95, e) * (0.85 + 0.15 * sin(uTime * 3.0 + vUv.x * 25.0)) * (0.55 * uIgnite + 0.9 * uSurge), 1.0); }',
  }));
  column.position.y = 1.62; body.add(column);

  const keyLight = new THREE.PointLight(0xeaf1ff, 0, 10, 1.4); keyLight.position.set(2.6, 4.4, 3.0);
  const crystalLight = new THREE.PointLight(0x9a7bff, 0, 8, 1.4);
  root.add(keyLight, crystalLight);
  const shock = new THREE.Mesh(new THREE.CircleGeometry(DIM.stageR, 128), shockMaterial(0x9a7bff));
  shock.rotation.x = -Math.PI / 2; shock.position.y = DIM.stageH + 0.012; shock.visible = false; shock.renderOrder = 2; root.add(shock);

  const Y = new THREE.Vector3(0, 1, 0), tips = [];
  for (let k = 0; k < N; k++) for (const t of head.tips) tips.push(new THREE.Vector3(...t).applyAxisAngle(Y, (k / N) * TAU));
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Qt = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
  let shockAt = -10, spin = 0, tris = 0;
  body.traverse((o) => { if (o.isMesh) tris += ((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1); });
  return {
    root, tris,
    top: new THREE.Vector3(0, PED_TOP + HEIGHT, 0),
    crown: PED_TOP + HEIGHT,
    arcRate: 0.45,
    eye: EYE,
    hallSize: fine ? 1024 : 512,
    reflectHall(cube) {
      const next = surroundings(renderer, cube, fine ? 1024 : 512, type), pm = new THREE.PMREMGenerator(renderer);
      u.tEnv.value = next.texture; plateMat.envMap = pm.fromCubemap(next.texture).texture; plateMat.needsUpdate = true;
      pm.dispose(); env.dispose(); env = next;
    },
    turn: () => u.uSpin.value, // how far the crystals have turned
    pulse(time) { shockAt = time; },
    // where the lightning jumps: from blade tip to blade tip, or in to the spire
    sample(from, to) {
      const i = (Math.random() * tips.length) | 0;
      body.localToWorld(from.copy(tips[i]));
      if (to) { if (Math.random() < 0.5) to.set(0, 3.7 + Math.random() * 0.6, 0); else to.copy(tips[(i + 2 + ((Math.random() * 4) | 0)) % tips.length]); body.localToWorld(to); }
    },
    faceName() {}, // a plate on every side
    update({ time, dt, rise, ignite, surge, motion }) {
      const k = 1 - Math.pow(1 - rise, 3);
      body.visible = rise > 0.001;
      body.position.y = PED_TOP - (1 - k) * (HEIGHT + 0.1);
      spin += dt * motion * 5.5 * surge; // only the crystals turn, by the clock; the Drop in whips them round
      u.uSpin.value = time * motion * 0.16 + spin;
      const t = motion ? time : 3;
      // the chevrons lie low until the light comes on, then rise into place one after another, and breathe
      for (let j = 0; j < 4; j++) {
        const on = THREE.MathUtils.clamp(ignite * 1.9 - j * 0.28, 0, 1), e = on * on * (3 - 2 * on);
        u.uLift.value[j] = (1 - e) * -[0.12, 0.42, 0.68, 0.30][j] + 0.022 * Math.sin(t * 1.15 - j * 0.75) * motion + surge * [0.05, 0.13, 0.22, 0.30][j];
      }
      for (let j = 0; j < COUNT; j++) {
        const f = (j * 0.618) % 1, a = j * 2.399 + t * (0.22 + 0.1 * f), r = 0.10 + 0.20 * ((j * 0.37) % 1), s = (0.16 + 0.22 * ((j * 0.53) % 1)) * ignite;
        P.set(Math.cos(a) * r, 1.06 + 0.62 * f + 0.05 * Math.sin(t * 0.9 + j * 1.7), Math.sin(a) * r);
        loose.setMatrixAt(j, M.compose(P, Qt.setFromEuler(E.set(0.25 * Math.sin(t * 0.5 + j), t * 0.5 + j * 1.3, 0.2 * Math.cos(t * 0.4 + j * 2))), S.set(s, s * 1.5, s)));
      }
      loose.instanceMatrix.needsUpdate = true;
      u.uTime.value = t; u.uIgnite.value = ignite; u.uSurge.value = surge;
      u.uClimb.value = motion ? Math.min(1, ((time * 0.16) % 1) * 1.7) : 0;
      u.uLit.value = 0.25 + 0.75 * Math.min(1, rise * 1.4);
      keyLight.intensity = 7 * rise;
      crystalLight.position.set(0, body.position.y + 2.6, 0); crystalLight.intensity = 9 * ignite + 20 * surge;
      const s = (time - shockAt) / 1.5;
      shock.visible = s >= 0 && s < 1 && !!motion;
      shock.material.uniforms.uK.value = Math.min(1, Math.max(0, s));
    },
  };
}
