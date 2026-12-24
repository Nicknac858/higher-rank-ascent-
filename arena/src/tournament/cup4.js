// The championship cup, version 4: the same trophy as cup.js, modelled with bevelled edges and hollow-ground
// blades (tools/bake/cup.py) and lit by the arena it stands in. The chrome mirrors the real hall sharply;
// the stone bends the light: every sight line is followed inside it from facet to facet until it leaves.
import * as THREE from 'three';
import modelText from './cup-model.b64.txt?raw';
import { DIM } from '../arena.js';
import { shockMaterial, nameplate } from './trophy.js';
import { marbleTexture } from './cup.js';

const PED_TOP = DIM.stageH + 0.32;
const LIFT = 0.16, Y0 = 1.02 + LIFT, Y1 = 3.3 + LIFT, HORN = 0.66, N = 6;
const H_TOTAL = Y1 + HORN;
const TAU = Math.PI * 2;

function readModel() {
  const bin = Uint8Array.from(atob(modelText), (c) => c.charCodeAt(0));
  const hl = new DataView(bin.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bin.subarray(4, 4 + hl)));
  let at = 4 + hl;
  const take = (bytes) => { const b = bin.slice(at, at + bytes).buffer; at += bytes; return b; };
  const geo = {};
  for (const [name, [nv, ni]] of Object.entries(head.parts)) {
    const p = new Int16Array(take(nv * 6)), n = new Int16Array(take(nv * 6)), c = new Uint8Array(take(nv * 2)), idx = new Uint16Array(take(ni * 2));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(p, (v) => (v / 32767) * 5), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
    g.setAttribute('aBake', new THREE.BufferAttribute(c, 2, true)); // how open the spot is, how much of the stone's light it gets
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    geo[name] = g;
  }
  // the stone's facets know their own edges
  const st = geo.stone, bc = new Float32Array(st.attributes.position.count * 3);
  for (let k = 0; k < bc.length / 3; k++) bc[k * 3 + (k % 3)] = 1;
  st.setAttribute('aBary', new THREE.BufferAttribute(bc, 3));
  // marble needs a wrap round the block that never shows a seam: each side carries on where the last one ended
  const m = geo.marble.toNonIndexed(), mp = m.attributes.position, uv = new Float32Array(mp.count * 2);
  for (let k = 0; k < mp.count; k += 3) {
    let ref = null;
    for (let j = k; j < k + 3; j++) {
      let a = Math.atan2(mp.getX(j), mp.getZ(j)) / TAU;
      if (ref === null) ref = a; else a -= Math.round(a - ref);
      uv[j * 2] = a * 2; uv[j * 2 + 1] = mp.getY(j) + Math.hypot(mp.getX(j), mp.getZ(j)) * 0.4;
    }
  }
  m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const col = new Float32Array(mp.count * 3);
  for (let k = 0; k < mp.count; k++) col.fill(0.25 + 0.75 * m.attributes.aBake.getX(k), k * 3, k * 3 + 3);
  m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.marble = m;
  return { geo, tip: new THREE.Vector3(...head.tip) };
}

// what the cup sees: the arena itself, plus the soft boxes a photographer would bring for silverware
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
  attribute vec2 aBake;
  varying vec3 vW, vO, vNo; centroid varying vec3 vN; varying vec2 vBake;
  #ifdef GEM
    attribute vec3 aBary; varying vec3 vBary;
  #endif
  void main(){
    vec4 p = vec4(position, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
    #endif
    vO = p.xyz; vNo = n; vBake = aBake;
    #ifdef GEM
      vBary = aBary;
    #endif
    vec4 w = modelMatrix * p; vW = w.xyz; vN = mat3(modelMatrix) * n;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const COMMON = /* glsl */ `
  uniform samplerCube tEnv; uniform float uTime, uIgnite, uSurge, uLit;
  varying vec3 vW, vO, vNo; centroid varying vec3 vN; varying vec2 vBake;
  // the hall is about eleven metres round the cup, not infinitely far: reflections slide as they should
  vec3 hall(vec3 p, vec3 d, float lod){
    p -= vec3(0.0, ${EYE.y.toFixed(1)}, 0.0);
    float b = dot(p, d), c = dot(p, p) - 169.0;
    return textureLod(tEnv, p + d * (-b + sqrt(max(b * b - c, 0.0))), lod).rgb;
  }
  float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float ns(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

function chromeMaterial(u) {
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT,
    fragmentShader: `${COMMON}
      void main(){
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
        // polished by hand: the faintest waviness, and patches where fingers dulled it
        float sm = ns(vO * 3.1) * 0.6 + ns(vO * 11.0) * 0.4;
        N = normalize(N + 0.012 * (vec3(ns(vO * 5.0), ns(vO * 5.0 + 9.0), ns(vO * 5.0 + 17.0)) - 0.5));
        float nv = clamp(dot(N, V), 0.0, 1.0);
        vec3 R = reflect(-V, N);
        float lod = 0.6 + 1.6 * smoothstep(0.52, 0.8, sm);
        // a thin round edge packs half the room into one pixel: take the average of what it sees, so it shines instead of flickering
        lod = max(lod, log2(1.0 + 1300.0 * length(fwidth(vN))) - 0.6);
        vec3 room = hall(vW, R, lod);
        float ao = vBake.x, open = clamp(pow(nv + ao, 1.6) - 1.0 + ao, 0.0, 1.0);
        vec3 metal = mix(vec3(0.93, 0.945, 0.97), vec3(1.0), pow(1.0 - nv, 5.0));
        // tucked-in spots don't see the room, they see the stone next to them
        vec3 glow = vec3(0.02, 0.2, 1.0) * (0.25 + 0.75 * uIgnite + 0.8 * uSurge);
        vec3 c = metal * room * open;
        c += glow * vBake.y * (0.55 * (1.0 - open) + 0.12) * 1.5;
        // hard little highlights from the show lights
        vec3 L1 = normalize(vec3(-7.5, 10.0, 7.5)), L2 = normalize(vec3(8.5, 9.0, -9.5)), L3 = normalize(vec3(6.0, 7.0, 9.0));
        c += open * (vec3(1.0, 0.99, 0.96) * 7.0 * pow(max(dot(R, L1), 0.0), 700.0) + vec3(0.55, 0.7, 1.0) * 6.0 * pow(max(dot(R, L2), 0.0), 700.0) + 4.0 * pow(max(dot(R, L3), 0.0), 900.0));
        gl_FragColor = vec4(min(c, vec3(9.0)) * uLit, 1.0);
        ${END}
      }`,
  });
}

function stoneMaterial(u, fine) {
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT, defines: { GEM: 1, HOPS: fine ? 4 : 2 },
    fragmentShader: `${COMMON}
      uniform vec3 uCamObj; uniform mat4 modelMatrix; varying vec3 vBary;
      float radius(float t){ // the outline of the cup, near enough
        return t < 0.12 ? mix(0.3, 0.215, clamp(t / 0.1, 0.0, 1.0)) : 0.205 + 0.86 * (1.0 - pow(1.0 - clamp((t - 0.1) / 0.9, 0.0, 1.2), 1.0)) * mix(0.72, 1.0, smoothstep(0.1, 1.0, t));
      }
      vec3 world(vec3 d){ return normalize(mat3(modelMatrix) * d); }
      void main(){
        vec3 V = normalize(uCamObj - vO), N = normalize(vNo);
        float nv = clamp(dot(N, V), 0.02, 1.0), F = 0.05 + 0.95 * pow(1.0 - nv, 5.0);
        // what the polished surface mirrors
        vec3 outside = hall(vW, world(reflect(-V, N)), 0.6) * F;
        // go in, and follow the light
        vec3 p = vO, d = refract(-V, N, 1.0 / 1.62), inside = vec3(0.0), keep = vec3(1.0 - F);
        float t0 = (vO.y - ${Y0.toFixed(2)}) / ${(Y1 - Y0).toFixed(2)}, r = radius(t0) * 0.955, slope = (radius(t0 + 0.04) - radius(t0 - 0.04)) * 0.955 / (0.08 * ${(Y1 - Y0).toFixed(2)});
        float y0 = vO.y, ap = r * 0.866;
        for (int h = 0; h < HOPS; h++) {
          float tt = 20.0; vec3 pn = vec3(0.0, 1.0, 0.0), side = vec3(1.0, 0.0, 0.0);
          for (int k = 0; k < 6; k++) {
            float a = float(k) * 1.0471976 ; vec3 dir = vec3(sin(a), 0.0, cos(a));
            vec3 n = normalize(vec3(dir.x, -slope * 0.866, dir.z));
            float dn = dot(d, n);
            if (dn > 1e-3) { float q = dot(dir * ap + vec3(0.0, y0, 0.0) - p, n) / dn; if (q > 2e-3 && q < tt) { tt = q; pn = n; side = vec3(dir.z, 0.0, -dir.x); } }
          }
          float cap = d.y > 0.0 ? (${(Y1 + 0.42).toFixed(2)} - p.y) / d.y : (${(Y0 - 0.05).toFixed(2)} - p.y) / d.y;
          if (cap > 2e-3 && cap < tt) { tt = cap; pn = vec3(0.0, sign(d.y), 0.0); side = vec3(1.0, 0.0, 0.0); }
          tt = min(tt, 2.6);
          vec3 q = p + d * tt;
          // the living light: a hot filament up the middle that wanders and flickers, in a blue haze
          vec2 dx = d.xz; float along = clamp(-dot(p.xz, dx) / max(dot(dx, dx), 1e-4), 0.0, tt); vec3 near = p + d * along;
          vec2 wob = (vec2(ns(vec3(near.y * 4.0, uTime * 0.9, 1.0)), ns(vec3(near.y * 4.0, uTime * 0.9, 7.0))) - 0.5) * 0.34 * r;
          float dist = length(near.xz - wob) / max(r, 0.12);
          float beat = 0.72 + 0.28 * ns(vec3(near.y * 2.2 - uTime * 1.6, 3.0, uTime * 0.7));
          vec3 heart = vec3(0.0, 0.09, 1.0) * exp(-dist * dist * 5.0) * 0.95 * beat + vec3(0.12, 0.75, 1.9) * exp(-dist * 7.5) * beat + vec3(0.8, 0.95, 1.2) * exp(-dist * 34.0) * 1.6;
          inside += keep * heart * (0.12 + uIgnite + 1.2 * uSurge) * min(1.0, tt / max(r, 0.12)) * 0.8;
          keep *= exp(-tt * vec3(3.4, 1.25, 0.16)); // blue glass: red goes first, then green
          // the far wall is cut too: low pyramids tilt it one of four ways
          vec2 cell = vec2(dot(q, side) / max(ap, 0.1) * 1.05, (q.y - y0) / max(0.42 * r + 0.12, 0.1) + 0.5 * abs(dot(q, side)) / max(ap, 0.1));
          vec2 f = fract(cell) - 0.5; vec3 fn = normalize(pn + (abs(f.x) > abs(f.y) ? side * sign(f.x) : vec3(0.0, sign(f.y), 0.0)) * 0.2);
          float cs = clamp(dot(d, fn), 0.0, 1.0); vec3 o = refract(d, -fn, 1.62);
          float back = dot(o, o) < 0.01 ? 1.0 : 0.06 + 0.94 * pow(1.0 - cs, 4.0);
          if (back < 1.0) {
            vec3 w = world(o), sp = world(fn) * 0.035; // the colours part a little on the way out
            vec3 e = vec3(hall(vW, normalize(w - sp), 1.0).r, hall(vW, w, 1.0).g, hall(vW, normalize(w + sp), 1.0).b);
            inside += keep * (1.0 - back) * e * 1.5 * (0.35 + 0.65 * uIgnite);
          }
          keep *= back; d = reflect(d, fn); p = q - pn * 0.002;
        }
        // cut edges catch the light
        vec3 w3 = fwidth(vBary) * 1.15; vec3 b3 = smoothstep(vec3(0.0), w3, vBary); float edge = 1.0 - min(b3.x, min(b3.y, b3.z));
        float ao = mix(0.35, 1.0, vBake.x);
        vec3 c = inside * ao + outside * ao;
        c += edge * (hall(vW, world(reflect(-V, normalize(N + V * 0.35))), 2.0) * 0.5 + vec3(0.08, 0.3, 0.8) * (0.2 + 0.5 * uIgnite)) * ao;
        gl_FragColor = vec4(min(c, vec3(8.0)) * uLit, 1.0);
        ${END}
      }`,
  });
}

const _p = new THREE.Vector3();

export function buildCup4({ renderer, detail = 1, type = THREE.HalfFloatType }) {
  const fine = detail > 0;
  const { geo, tip } = readModel();
  const root = new THREE.Group(), body = new THREE.Group(), turn = new THREE.Group();
  root.add(body); body.add(turn);

  let env = surroundings(renderer, null, 64, type);
  const shared = { tEnv: { value: env.texture }, uTime: { value: 0 }, uIgnite: { value: 0 }, uSurge: { value: 0 }, uLit: { value: 1 } };
  const chrome = chromeMaterial(shared), gem = stoneMaterial({ ...shared, uCamObj: { value: new THREE.Vector3() } }, fine);
  const marble = new THREE.MeshPhysicalMaterial({ map: marbleTexture(), vertexColors: true, roughness: 0.14, clearcoat: fine ? 1 : 0, clearcoatRoughness: 0.04, envMapIntensity: 0.42 });

  const six = (g, m) => {
    const o = new THREE.InstancedMesh(g, m, N), q = new THREE.Matrix4();
    for (let k = 0; k < N; k++) o.setMatrixAt(k, q.makeRotationY((k / N) * TAU));
    o.computeBoundingSphere();
    return o;
  };
  const stone = six(geo.stone, gem);
  const solid = [six(geo.chrome, chrome), stone, new THREE.Mesh(geo.metal, chrome), new THREE.Mesh(geo.marble, marble)];
  solid.forEach((o) => { o.castShadow = true; });
  turn.add(...solid);
  stone.onBeforeRender = (r, s, camera) => { gem.uniforms.uCamObj.value.copy(camera.position); stone.worldToLocal(gem.uniforms.uCamObj.value); gem.uniformsNeedUpdate = true; };

  // the name collar under the stem: four times round; the nearest one turns to face the camera
  const band = nameplate();
  band.wrapS = THREE.RepeatWrapping; band.repeat.x = 4;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.685, 0.685, 0.134, 128, 1, true, -Math.PI, TAU), new THREE.MeshBasicMaterial({ map: band, color: new THREE.Color(0.7, 0.7, 0.7), toneMapped: false }));
  plate.position.y = 0.919;
  body.add(plate);

  const keyLight = new THREE.PointLight(0xeaf1ff, 0, 10, 1.4);
  keyLight.position.set(2.6, 4.4, 3.0);
  const stoneLight = new THREE.PointLight(0x3a8bff, 0, 8, 1.4); // the stone's light on the stage and the desks
  root.add(keyLight, stoneLight);
  const shock = new THREE.Mesh(new THREE.CircleGeometry(DIM.stageR, 128), shockMaterial(0x4aa0ff));
  shock.rotation.x = -Math.PI / 2; shock.position.y = DIM.stageH + 0.012; shock.visible = false; shock.renderOrder = 2;
  root.add(shock);

  const tips = Array.from({ length: N }, (_, k) => tip.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (k / N) * TAU));
  const capY = Y1 + 0.27;
  let shockAt = -10, spin = 0.26;
  return {
    root, geo, chrome, gem,
    top: new THREE.Vector3(0, PED_TOP + H_TOTAL, 0),
    crown: PED_TOP + capY,
    arcRate: 0.7,
    eye: EYE,
    hallSize: fine ? 1024 : 512,
    // swap the bare studio for the arena itself (a cube picture taken from the cup's place)
    reflectHall(cube) {
      const next = surroundings(renderer, cube, fine ? 1024 : 512, type), pm = new THREE.PMREMGenerator(renderer);
      shared.tEnv.value = gem.uniforms.tEnv.value = next.texture;
      marble.envMap = pm.fromCubemap(next.texture).texture; marble.needsUpdate = true;
      pm.dispose(); env.dispose(); env = next;
    },
    pulse(time) { shockAt = time; },
    // where the lightning jumps: from the tip of one horn across the crown to another
    sample(from, to) {
      const i = (Math.random() * N) | 0;
      turn.localToWorld(from.copy(tips[i]));
      if (to) {
        if (Math.random() < 0.45) to.set((Math.random() - 0.5) * 0.5, capY, (Math.random() - 0.5) * 0.5);
        else to.copy(tips[(i + 2 + ((Math.random() * 3) | 0)) % N]);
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
      body.position.y = PED_TOP - (1 - k) * (H_TOTAL + 0.1);
      spin += dt * motion * (0.2 + 6.5 * surge); // it turns, slowly; the Drop in whips it round
      turn.rotation.y = spin;
      shared.uTime.value = motion ? time : 3.0;
      shared.uIgnite.value = ignite;
      shared.uSurge.value = surge;
      shared.uLit.value = 0.25 + 0.75 * Math.min(1, rise * 1.4);
      keyLight.intensity = 7 * rise;
      stoneLight.position.set(0, body.position.y + 2.5, 0);
      stoneLight.intensity = 9 * ignite + 20 * surge;
      const s = (time - shockAt) / 1.5;
      shock.visible = s >= 0 && s < 1 && !!motion;
      shock.material.uniforms.uK.value = Math.min(1, Math.max(0, s));
    },
  };
}
