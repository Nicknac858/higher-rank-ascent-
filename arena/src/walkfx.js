// The walk-in's fireworks: cold sparks and photographers' flashes. Everything here is worked out from
// one number, t (seconds into the walk), with no state carried from frame to frame, so the film
// (tools/render_walkout.py) and the live arena that takes over from it halfway show the same spark in
// the same place, and any frame can be drawn on its own.
//
// Comfort: sparks flicker finely and the flashes are small points that never fire as one, so the
// picture as a whole does not flash (tools/check_flashes.py measures the film).
import * as THREE from 'three';
import { DIM } from './dims.js';
import { WALK, TUNNEL, NARROW, walkU, walkZ } from './walkout.js';
import { CAST, flashAt } from './figures.js';

const MAX_JETS = 34;
const rad = THREE.MathUtils.degToRad;
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// kind 0: fountain (a gerb) h metres high. kind 1: a curtain falling from a bar w metres wide.
// kind 2: a short burst thrown off something overhead.
const GOLD = [1.0, 0.62, 0.24], SILVER = [1.0, 0.86, 0.66];
function jets() {
  const l = [];
  const z0 = TUNNEL.z0;
  // in the tunnel: showers off the ceiling, left and right, as the arches come on
  l.push({ p: [-1.35, 2.25, 31.2], t: [0.55, 0.72], h: 1, w: 0, kind: 2, c: GOLD, n: 0.7 });
  l.push({ p: [1.35, 2.25, 29.4], t: [1.1, 1.3], h: 1, w: 0, kind: 2, c: GOLD, n: 0.8 });
  l.push({ p: [-1.35, 2.25, 28.2], t: [1.62, 1.8], h: 1, w: 0, kind: 2, c: GOLD, n: 0.7 });
  // the curtain across the way out: you walk straight through the last of it
  l.push({ p: [0, TUNNEL.h - 0.05, z0 - 0.3], t: [1.55, 2.95], h: 0, w: TUNNEL.halfW * 2 - 0.2, kind: 1, c: [1.0, 0.72, 0.36], n: 6 });
  // fountains either side of the mouth, then down the walkway two by two, running ahead of you to the stage
  const pair = (x, z, t0, t1, h, n = 1) => { for (const s of [-1, 1]) l.push({ p: [s * x, 0.12, z], t: [t0, t1], h, w: 0, kind: 0, c: s < 0 ? SILVER : GOLD, n }); };
  pair(2.32, z0 - 1.0, 2.55, 4.0, 3.4, 1.3);
  pair(2.32, 22.6, 3.15, 4.7, 3.0, 1.2);
  pair(2.32, 20.0, 3.5, 5.2, 3.0, 1.2);
  pair(2.5, 17.2, 3.85, 5.8, 3.4, 1.2);
  pair(2.9, 13.6, 4.2, 6.1, 3.8, 1.2);
  // the big moment: a ring of fire round the stage as the screens above it light
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2, r = DIM.stageR + 1.55;
    const d = Math.abs(((a / Math.PI + 1) % 2) - 1); // 0 in front, 1 behind: it runs round both ways
    l.push({ p: [r * Math.sin(a), 0.12, r * Math.cos(a)], t: [WALK.hit2 - 0.05 + d * 0.35, WALK.hit2 + 1.9 + d * 0.1], h: 6.2, w: 0, kind: 0, c: i % 2 ? GOLD : SILVER, n: 1.9 });
  }
  return l;
}
export const JETS = jets();

// how hard jet j is burning at t, 0..1
export const burn = (j, t) => smooth(j.t[0], j.t[0] + 0.1, t) * (1 - smooth(j.t[1], j.t[1] + 0.35, t));

const COMMON = /* glsl */ `
  uniform float uT; uniform vec4 uJA[${MAX_JETS}]; uniform vec4 uJB[${MAX_JETS}]; uniform vec4 uJC[${MAX_JETS}];
  float h11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float burn(vec4 b){ return smoothstep(b.x, b.x + 0.1, uT) * (1.0 - smoothstep(b.y, b.y + 0.35, uT)); }
  float flick(float s){ return 0.86 + 0.14 * sin(uT * 47.0 + s * 9.0) * sin(uT * 31.0 + s * 4.0); }`;

export function buildWalkFx({ mobile = false } = {}) {
  const root = new THREE.Group();
  root.name = 'walkfx';
  const A = [], B = [], C = [];
  for (let i = 0; i < MAX_JETS; i++) {
    const j = JETS[i];
    const x = j ? j.p[0] * (mobile && j.kind === 0 && j.h < 4.5 ? NARROW : 1) : 0;
    A.push(j ? new THREE.Vector4(x, j.p[1], j.p[2], j.h) : new THREE.Vector4());
    B.push(j ? new THREE.Vector4(j.t[0], j.t[1], j.kind, j.w) : new THREE.Vector4(1e6, 1e6, 0, 0));
    C.push(j ? new THREE.Vector4(...j.c, i) : new THREE.Vector4());
  }
  const shared = { uT: walkU.uT, uJA: { value: A }, uJB: { value: B }, uJC: { value: C } };

  // ---------- the sparks: thin streaks along each spark's own path ----------
  const per = mobile ? 280 : 520;
  const idx = [];
  JETS.forEach((j, k) => { for (let i = 0; i < per * j.n; i++) idx.push(k); });
  let seed = 90210;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const seeds = new Float32Array(idx.length * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.setAttribute('aJet', new THREE.InstancedBufferAttribute(new Float32Array(idx), 1));
  g.instanceCount = idx.length;
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { ...shared, uPx: { value: 1 / 1080 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; attribute float aJet;
      uniform float uPx; // height of one pixel, one metre from the lens
      varying vec3 vCol; varying vec2 vQ;
      ${COMMON}
      const float G = 9.8;
      // where a spark is, s seconds after it was thrown; it bounces off the floor and skids
      vec3 path(vec3 o, vec3 v, float s, float floorY){
        float dr = 1.1;
        float hx = (1.0 - exp(-dr * s)) / dr;
        vec3 p = o + vec3(v.x * hx, 0.0, v.z * hx);
        float y0 = o.y - floorY;
        float th = (v.y + sqrt(max(v.y * v.y + 2.0 * G * y0, 0.0))) / G;
        if (s < th) p.y = o.y + v.y * s - 0.5 * G * s * s;
        else {
          float up = 0.32 * (G * th - v.y), q = s - th;
          p.y = floorY + max(up * q - 0.5 * G * q * q, 0.0);
          p.xz += v.xz * q * 0.25;
        }
        return p;
      }
      void main(){
        int j = int(aJet + 0.5);
        vec4 a = uJA[j], b = uJB[j], c = uJC[j];
        float life = b.z > 1.5 ? 0.9 + 0.5 * aSeed.y : b.z > 0.5 ? 0.85 + 0.45 * aSeed.y : (0.62 + 0.95 * aSeed.y * aSeed.y) * sqrt(max(a.w, 1.0) / 3.0);
        float span = b.z > 1.5 ? 2.0 : life;            // a burst throws each spark once
        float ph = b.z > 1.5 ? aSeed.x * (b.y - b.x) / span : aSeed.x;
        float n = floor((uT - b.x) / span - ph);
        float born = b.x + (n + ph) * span, s = uT - born;
        gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vCol = vec3(0.0); vQ = vec2(0.0);
        if (n < 0.0 || born > b.y || s > life) return;
        float r1 = h11(aSeed.z * 917.0 + n * 3.7), r2 = h11(aSeed.w * 613.0 + n * 7.1), r3 = h11(aSeed.x * 331.0 + n * 11.3), an = r2 * 6.28318;
        vec3 o = a.xyz, v;
        float grow = smoothstep(b.x - 0.02, b.x + 0.28, born); // a fountain climbs as it catches
        if (b.z > 1.5) { v = vec3(cos(an), 0.0, sin(an)) * (0.5 + 2.6 * r1) + vec3(-sign(o.x) * 1.2, 1.6 * r3 - 0.4, 0.0); }
        else if (b.z > 0.5) { float q = h11(aSeed.y * 419.0 + n * 5.3) * 19.0; q = floor(q) + 0.5 + (fract(q) - 0.5) * (0.35 + 0.9 * step(0.8, r3)); o.x += (q / 19.0 - 0.5) * b.w; o.z += (r1 - 0.5) * 0.22; /* it pours in strands */ v = vec3(cos(an) * 0.05 + (r3 - 0.5) * 1.1 * step(0.8, r1), -1.6 * r3 * r3, sin(an) * 0.35); }
        else {
          float up = sqrt(2.0 * G * a.w) * (0.52 + 0.5 * pow(r1, 0.6)) * mix(0.55, 1.0, grow);
          float sp = 0.05 + 0.13 * r3 * r3;
          v = vec3(cos(an) * sp * up, up, sin(an) * sp * up);
        }
        float floorY = 0.02;
        float shut = min(s, (0.009 + 0.026 * r2 * r2) * (b.z > 0.5 && b.z < 1.5 ? 1.5 : 1.0));
        vec3 p1 = path(o, v, s, floorY), p0 = path(o, v, s - shut, floorY);
        vec4 m1 = modelViewMatrix * vec4(p1, 1.0), m0 = modelViewMatrix * vec4(p0, 1.0);
        if (m1.z > -0.25 || m0.z > -0.25) return;
        float k = s / life, cool = smoothstep(0.1, 1.0, k);
        float w = 0.0011 + 0.0042 * r3 * r3 * r3, wmin = uPx * -m1.z * 0.75;
        float thin = min(1.0, w / wmin); w = max(w, wmin); // never thinner than the pixels can hold: fainter instead
        vec2 d = m1.xy / -m1.z - m0.xy / -m0.z; float dl = length(d);
        vec2 dir = dl > 1e-5 ? d / dl : vec2(0.0, 1.0), nrm = vec2(-dir.y, dir.x);
        vec4 m = mix(m0, m1, position.y);
        m.xy += nrm * position.x * w + dir * (position.y - 0.5) * 2.0 * w;
        vec3 hot = mix(vec3(1.0, 0.95, 0.84), c.rgb, smoothstep(0.0, 0.4, k));
        vec3 col = mix(hot, vec3(1.0, 0.26, 0.05), cool * cool);
        float tw = 0.65 + 0.35 * sin(uT * (60.0 + 90.0 * r2) + r1 * 50.0);
        vCol = col * mix(9.0, 1.1, cool) * (0.3 + 1.5 * r1 * r1) * tw * (1.0 - smoothstep(0.78, 1.0, k)) * mix(0.3, 1.0, thin);
        // right at the lens they would be bars of light: ease them off
        vCol *= smoothstep(0.3, b.z > 0.5 && b.z < 1.5 ? 4.0 : 1.6, -m1.z);
        vQ = vec2(position.x, position.y);
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying vec2 vQ;
      void main(){
        float e = 1.0 - abs(vQ.x), tail = 0.25 + 0.75 * vQ.y;
        gl_FragColor = vec4(vCol * smoothstep(0.0, 0.7, e) * tail, 1.0);
      }`,
  });
  const sparks = new THREE.Mesh(g, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 7;
  root.add(sparks);

  // ---------- what they light: a pool on the floor and glowing smoke round each one ----------
  const many = (geo, frag, order) => {
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = geo.index; ig.setAttribute('position', geo.attributes.position); ig.setAttribute('uv', geo.attributes.uv);
    ig.setAttribute('aJet', new THREE.InstancedBufferAttribute(Float32Array.from(JETS, (_, i) => i), 1));
    ig.instanceCount = JETS.length;
    const m = new THREE.Mesh(ig, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...shared }, ...frag }));
    m.frustumCulled = false; m.renderOrder = order;
    root.add(m);
    return m;
  };
  const NOISE2 = /* glsl */ `float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }`;
  many(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), {
    vertexShader: /* glsl */ `attribute float aJet; varying vec2 vUv; varying vec3 vC; varying vec2 vW; ${COMMON}
      void main(){ int j = int(aJet + 0.5); vec4 a = uJA[j], b = uJB[j], c = uJC[j]; vUv = uv - 0.5;
        float k = burn(b); vec2 s = b.z > 1.5 ? vec2(3.2) : b.z > 0.5 ? vec2(b.w + 3.0, 5.0) : vec2(5.6);
        vec3 p = vec3(a.x + position.x * s.x, 0.03, a.z + position.z * s.y); vW = p.xz;
        vC = c.rgb * k * flick(c.w) * (b.z > 1.5 ? 0.5 : b.z > 0.5 ? 0.6 : 0.42);
        gl_Position = k > 0.002 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(0.0, 0.0, -2.0, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vC; varying vec2 vW; ${NOISE2}
      void main(){ float d = length(vUv) * 2.0; float f = exp(-d * d * 5.0) - 0.0067; f = max(f, 0.0) * (0.6 + 0.6 * vn(vW * 5.0) * vn(vW * 1.3)); gl_FragColor = vec4(vC * f, 1.0); }`,
  }, 2);
  many(new THREE.PlaneGeometry(1, 1), {
    vertexShader: /* glsl */ `attribute float aJet; varying vec2 vUv; varying vec3 vC; varying float vS; ${COMMON}
      void main(){ int j = int(aJet + 0.5); vec4 a = uJA[j], b = uJB[j], c = uJC[j]; vUv = uv;
        // smoke outlives the fire that made it and drifts up
        float k = burn(b), late = smoothstep(b.x, b.x + 0.5, uT) * (1.0 - smoothstep(b.y, b.y + 1.3, uT)); vS = c.w;
        float h = b.z > 0.5 ? 2.9 : a.w * 1.15; vec2 s = b.z > 1.5 ? vec2(2.4, 2.4) : vec2(b.z > 0.5 ? b.w * 1.15 : 2.6, h);
        float y0 = b.z > 1.5 ? a.y - 1.4 : 0.0;
        vec3 eye = cameraPosition - a.xyz; eye.y = 0.0; eye = normalize(eye); vec3 right = vec3(eye.z, 0.0, -eye.x);
        vec3 p = vec3(a.x, y0, a.z) + right * position.x * s.x + vec3(0.0, (position.y + 0.5) * s.y, 0.0);
        vC = (c.rgb * k * flick(c.w) * (b.z > 0.5 ? 0.045 : 0.075) + vec3(0.2, 0.15, 0.34) * late * 0.012) * smoothstep(1.5, 5.0, distance(cameraPosition, p));
        gl_Position = late + k > 0.002 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(0.0, 0.0, -2.0, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vC; varying float vS; uniform float uT; ${NOISE2}
      void main(){ vec2 q = vUv - vec2(0.5, 0.0); float w = 0.2 + 0.22 * vUv.y;
        float body = exp(-q.x * q.x / (w * w) * 1.9) * smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y)) * smoothstep(0.5, 0.34, abs(q.x));
        float n = vn(vec2(q.x * 5.0 + vS, vUv.y * 4.0 - uT * 1.4)) * 0.6 + vn(vec2(q.x * 11.0 - vS, vUv.y * 9.0 - uT * 2.3)) * 0.4;
        gl_FragColor = vec4(vC * body * (0.35 + 1.1 * n), 1.0); }`,
  }, 6);

  const flashes = buildFlashes();
  root.add(flashes.points);

  // ---------- light on people: the six strongest sources near the walkway, for the crowd's own shader ----------
  const lamps = { pos: Array.from({ length: 6 }, () => new THREE.Vector4(0, -100, 0, 1)), col: Array.from({ length: 6 }, () => new THREE.Vector3()) };
  const rows = [];
  for (let i = 0; i + 1 < JETS.length; i++) if (JETS[i].kind === 0 && JETS[i].h < 4.5 && JETS[i].p[0] < 0) rows.push([JETS[i], JETS[i + 1]]);
  function update(t, time, turn, camera, viewHeight) {
    walkU.uT.value = t;
    root.visible = t >= 0 && t < WALK.end;
    lamps.col.forEach((c) => c.set(0, 0, 0));
    if (!root.visible) return;
    const px = 2 * Math.tan(rad(camera.fov) / 2) / viewHeight;
    sparkMat.uniforms.uPx.value = px;
    flashes.update(t, time, turn, camera, viewHeight);
    const f = 0.9 + 0.1 * Math.sin(t * 47) * Math.sin(t * 31);
    let n = 0;
    for (const [a] of rows) {
      const k = burn(a, t) * f;
      if (k < 0.01 || n >= 5) continue;
      lamps.pos[n].set(0, 1.4, a.p[2], 4.2);
      lamps.col[n++].set(1.1 * k, 0.62 * k, 0.26 * k);
    }
    const ring = burn(JETS[JETS.length - 1], t) * f; // the ring round the stage warms the front rows all round
    if (ring > 0.01) { lamps.pos[5].set(0, 0, 0, 23); lamps.col[5].set(1.7 * ring, 1.05 * ring, 0.5 * ring); }
  }
  // the arena's one free lamp follows the fire down the walkway: [strength, z], strength 0 when it is not needed
  function lamp(t) {
    let s = 0, z = 0;
    for (const j of JETS) { if (j.kind === 2 || j.h > 4.5) continue; const k = burn(j, t) * (j.kind === 1 ? 1.5 : 1); s += k; z += k * j.p[2]; }
    return s > 0.01 ? [Math.min(s, 4) / 4, z / s] : [0, 0];
  }
  return { root, update, lamps, lamp };
}

// Every flash is one short burst on its own clock: each photographer's own gun, and phones and cameras
// scattered through the stands.
function buildFlashes() {
  let seed = 4411;
  const r = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const em = [];
  for (const who of CAST) if (who.cam) em.push({ p: [who.x, 1.8, who.z], who, size: 0.5 + r() * 0.35, pit: true, times: [] });
  for (let i = 0; i < 1500; i++) {
    const up = r() < 0.4;
    const rr = up ? 44 + r() * 18 : 18.4 + r() * 25;
    const y = up ? 13.9 + (rr - 44) * 0.58 : rr < 25.5 ? 1.75 : 2.4 + (rr - 27) * 0.44;
    const a = r() * Math.PI * 2;
    if (Math.cos(a) > 0 && Math.abs(rr * Math.sin(a)) < 3.2 && !up) continue;
    em.push({ p: [rr * Math.sin(a), y, rr * Math.cos(a)], size: 0.26 + r() * 0.2, pit: false, times: [] });
  }
  for (const e of em) {
    if (e.pit) {
      let t = 1.4 + r() * 1.1;
      while (t < WALK.walkEnd + 2.0) { e.times.push(t); t += t < WALK.mouth - 0.3 ? 0.6 + r() * 0.8 : 0.26 + r() * 0.7; }
    } else {
      let t = 0.8 + r() * 2.6;
      while (t < WALK.end - 0.4) { e.times.push(t); t += 1.1 + r() * 4.2; }
    }
  }
  const n = em.length;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(em.flatMap((e) => e.p), 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(em.map((e) => e.size), 1));
  g.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 800 } },
    vertexShader: /* glsl */ `
      attribute float aSize, aI; uniform float uScale; varying float vI; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vI = aI * smoothstep(0.7, 2.4, -mv.z); vA = fract(position.x * 7.3 + position.z * 3.1);
        // big enough to see from across the hall, never big enough to wash the picture out
        gl_PointSize = vI > 0.002 ? clamp(aSize * 2.6 * uScale / -mv.z, uScale * 0.02, uScale * 0.34) : 0.0;
        mv.xyz *= 0.985; // just in front of the gun that fires it
        gl_Position = vI > 0.002 ? projectionMatrix * mv : vec4(0.0, 0.0, -2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vI; varying float vA;
      void main(){
        vec2 d = gl_PointCoord - 0.5; float a = (vA - 0.5) * 0.5; d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
        float r = length(d), edge = smoothstep(0.5, 0.3, r);
        float core = exp(-r * r * 900.0) * 14.0, glow = exp(-r * 13.0) * 0.5;
        // the star a small aperture draws round a bright point: one long pair of points, one short, and a fine cross
        float s1 = exp(-abs(d.y) * 210.0) * exp(-abs(d.x) * 7.0), s2 = exp(-abs(d.x) * 210.0) * exp(-abs(d.y) * 11.0);
        vec2 e = vec2(d.x + d.y, d.x - d.y) * 0.7071;
        float s3 = (exp(-abs(e.y) * 260.0) * exp(-abs(e.x) * 19.0) + exp(-abs(e.x) * 260.0) * exp(-abs(e.y) * 19.0)) * 0.5;
        gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * (core + glow + (s1 + s2 + s3) * 1.5) * vI * edge, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = 8;
  const ai = g.attributes.aI, ap = g.attributes.position, at = new THREE.Vector3();
  function update(t, time, turn, camera, viewHeight) {
    mat.uniforms.uScale.value = viewHeight / (2 * Math.tan(rad(camera.fov) / 2));
    for (let i = 0; i < n; i++) {
      let k = 0;
      for (const tf of em[i].times) { if (tf > t) break; const s = t - tf; if (s < 0.3) k = Math.max(k, Math.exp(-s / 0.055)); }
      ai.array[i] = k < 0.02 ? 0 : k;
      if (em[i].who) { flashAt(em[i].who, time, walkZ(t), turn, at); ap.setXYZ(i, at.x, at.y, at.z); } // the gun turns with whoever holds it
    }
    ap.needsUpdate = true;
    ai.needsUpdate = true;
  }
  return { points, update };
}
