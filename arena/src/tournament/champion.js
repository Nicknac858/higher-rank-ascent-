// The Higher Rank champion: a full-colour hologram thrown up out of the trophy, lifting a trophy of his own.
// An original character, sculpted and lit in tools/bake/champion.py (no game's artwork). He builds up from
// the feet out of the light, brings the cup up over his head, holds it for the crowd, breaks up, and returns.
import * as THREE from 'three';
import text from './champion.b64.txt?raw';

const V3 = THREE.Vector3;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
const CUP = 0.172; // his cup is the real one at this size
const LOOP = 26, BUILD = 1.9, LIFT_AT = 1.7, LIFT = 1.05, LEAVE = 24.2;

function read() {
  const bin = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const hl = new DataView(bin.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(bin.subarray(4, 4 + hl)));
  let at = 4 + hl;
  const take = (n) => { const b = bin.slice(at, at + n).buffer; at += n; return b; };
  const n = head.verts, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(take(n * 6)), (v) => (v / 32767) * 2.5), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(take(n * 3)), (v) => v / 127), 3));
  g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(take(n * 3)), 3, true));
  g.setAttribute('aRig', new THREE.BufferAttribute(new Uint8Array(take(n * 4)), 4)); // two bones, their mix, what it is made of
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(take(head.index * 2)), 1));
  return { g, joints: Object.fromEntries(Object.entries(head.joints).map(([k, v]) => [k, new V3(...v)])) };
}

// ---- how light behaves in the picture, the same for him and his cup
const HOLO = /* glsl */ `
  uniform float uTime, uBuild, uGone, uGlitch, uPower, uFlash;
  float hh(float n){ return fract(sin(n * 91.7) * 43758.5); }
  float hh2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
  // the picture tears sideways in bands for an instant
  float tear(float y){ float band = floor(y * 9.0 + floor(uTime * 14.0) * 3.7); return (hh(band) - 0.5) * step(0.62, hh(band + 7.0)) * uGlitch; }
  vec4 holo(vec3 col, vec3 n, vec3 v, float y, float glow){
    // drawn from the feet up, wiped away the same way
    float grain = hh2(floor(gl_FragCoord.xy / 2.0)) * 0.10;
    float up = uBuild * 2.95 - y - grain, off = uGone > 0.0 ? y - uGone * 2.95 - grain : 1.0;
    if (up < 0.0 || off < 0.0) discard;
    float line = exp(-up * 16.0) * step(uBuild, 0.999) + exp(-off * 16.0) * step(0.001, uGone);
    float nv = clamp(dot(n, v), 0.0, 1.0), rim = pow(1.0 - nv, 2.6);
    float px = fwidth(y);
    float scan = mix(0.5 + 0.5 * sin(y * 330.0 - uTime * 5.0), 0.5, smoothstep(0.004, 0.012, px)); // finer than a pixel: leave it out
    float roll = smoothstep(0.0, 0.05, fract(y * 0.36 - uTime * 0.21)) * (1.0 - smoothstep(0.05, 0.16, fract(y * 0.36 - uTime * 0.21))); // a bright bar rolling up
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    vec3 c = max(mix(vec3(lum), col, 1.42), vec3(0.0)) * (0.92 + 0.26 * scan) * (1.0 + 0.32 * roll);
    c += rim * mix(vec3(0.12, 0.55, 1.0), vec3(0.75, 0.15, 1.0), 0.5 + 0.5 * n.x) * 0.62;
    c += line * vec3(0.5, 0.95, 1.0) * 3.4 + uFlash * (0.05 + rim) * vec3(0.45, 0.75, 1.0) * 0.9;
    c *= 0.96 + 0.04 * sin(uTime * 47.0);
    float a = clamp(0.93 + 0.1 * rim + glow * 0.1 + line - 0.09 * (1.0 - scan), 0.0, 1.0) * uPower;
    c = min(c, vec3(8.0));
    return vec4(c * uPower, a);
  }`;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const LAYER = { transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

export function buildChampion({ cup, detail = 1 }) {
  const { g, joints: J } = read();
  const root = new THREE.Group(), man = new THREE.Group();
  root.add(man);
  const u = { uTime: { value: 0 }, uBuild: { value: 0 }, uGone: { value: 0 }, uGlitch: { value: 0 }, uPower: { value: 0 }, uFlash: { value: 0 } };
  const bones = Array.from({ length: 9 }, () => new THREE.Matrix4());
  const SKIN = /* glsl */ `
    attribute vec3 aCol; attribute vec4 aRig; uniform mat4 uBones[9]; varying vec3 vC, vN, vW; varying float vY, vG;
    ${HOLO.slice(0, HOLO.indexOf('  vec4 holo('))}
    void main(){
      float w = aRig.z / 255.0; vec4 p = vec4(position, 1.0); vec3 n = normal;
      if (aRig.x > 7.5) { // the cape rides the air
        float k = w * w, a = uTime * 2.3 - w * 5.0 + position.x * 7.0;
        p.z += (sin(a) * 0.075 + sin(a * 1.9 + 1.0) * 0.03) * k - 0.05 * k; p.x += sin(uTime * 1.3 - w * 3.0) * 0.06 * k; p.y += cos(a) * 0.02 * k;
        n = normalize(n + vec3(cos(a) * 0.5, 0.0, 0.0) * k); p = uBones[1] * p; n = mat3(uBones[1]) * n;
      } else {
        mat4 m = uBones[int(aRig.x + 0.5)] * (1.0 - w) + uBones[int(aRig.y + 0.5)] * w; p = m * p; n = mat3(m) * n;
      }
      vY = p.y; p.x += tear(p.y) * 0.32;
      vC = pow(max(aCol, vec3(0.0)), vec3(2.2)) * 1.6; vG = aRig.w / 255.0;
      vec4 q = modelMatrix * p; vW = q.xyz; vN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * viewMatrix * q;
    }`;
  const skinU = { ...u, uBones: { value: bones } };
  const bodyMat = new THREE.ShaderMaterial({
    ...LAYER, uniforms: skinU, vertexShader: SKIN,
    fragmentShader: `varying vec3 vC, vN, vW; varying float vY, vG; ${HOLO}
      void main(){
        vec3 v = normalize(cameraPosition - vW), n = normalize(vN + 1e-5);
        vec3 c = vC; vec3 r = reflect(-v, n);
        float lit = step(0.9, vG), glass = step(0.4, vG) * (1.0 - lit), plate = step(0.15, vG) * (1.0 - glass) * (1.0 - lit);
        // polished pieces carry a moving highlight, so he reads as solid while he turns
        float hi = smoothstep(0.80, 0.97, dot(r, normalize(vec3(-0.45, 0.65, 0.6)))) + 0.7 * smoothstep(0.86, 0.97, dot(r, normalize(vec3(0.8, 0.25, 0.5))));
        c += hi * (0.30 * plate * vec3(0.9, 0.95, 1.0) + 1.1 * glass * vec3(0.7, 0.6, 1.0));
        c = mix(c, vec3(0.10, 0.85, 1.0) * (1.7 + 0.5 * sin(uTime * 2.6) + 1.6 * uFlash), lit);
        gl_FragColor = holo(c * 0.98, n, v, vY, lit); ${OUT}
      }`,
  });
  // the nearest surface first, so you never see his far side through him
  const veil = new THREE.ShaderMaterial({ uniforms: skinU, vertexShader: SKIN, colorWrite: false, fragmentShader: `varying float vY; ${HOLO} void main(){ float gr = hh2(floor(gl_FragCoord.xy / 2.0)) * 0.10; if (uBuild * 2.95 - vY - gr < 0.0 || (uGone > 0.0 && vY - uGone * 2.95 - gr < 0.0) || uPower < 0.02) discard; gl_FragColor = vec4(0.0); }` });
  veil.side = bodyMat.side = THREE.FrontSide;
  const pre = new THREE.Mesh(g, veil), body = new THREE.Mesh(g, bodyMat);
  pre.renderOrder = 5; body.renderOrder = 6;
  pre.frustumCulled = body.frustumCulled = false;
  man.add(pre, body);

  // his cup: the real model again, lit by a painted studio
  const cupRoot = new THREE.Group();
  cupRoot.matrixAutoUpdate = false;
  const cupMat = (kind) => new THREE.ShaderMaterial({
    ...LAYER, uniforms: u,
    vertexShader: `attribute vec2 aBake; varying vec3 vN, vW; varying float vY, vA; ${HOLO.slice(0, HOLO.indexOf('  vec4 holo('))}
      void main(){ vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vY = 2.0 + p.y * ${CUP}; vA = aBake.x; vec4 q = modelMatrix * p; q.x += tear(vY) * 0.32; vW = q.xyz; vN = normalize(mat3(modelMatrix) * n); gl_Position = projectionMatrix * viewMatrix * q; }`,
    fragmentShader: `varying vec3 vN, vW; varying float vY, vA; ${HOLO}
      void main(){ vec3 v = normalize(cameraPosition - vW), n = normalize(vN), r = reflect(-v, n); vec3 c;
        ${kind === 'stone' ? 'float f = pow(clamp(dot(n, v), 0.0, 1.0), 2.0); c = mix(vec3(0.0, 0.05, 0.85), vec3(0.06, 0.48, 1.5), f) * (0.8 + 0.9 * uFlash) + pow(max(dot(r, normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 40.0) * 1.6;'
    : kind === 'marble' ? 'c = vec3(0.03, 0.03, 0.06) + smoothstep(0.7, 1.0, dot(r, normalize(vec3(-0.4, 0.5, 0.75)))) * 0.25;'
      : 'float s = smoothstep(-0.2, 0.0, sin(atan(r.x, r.z) * 3.0 + 0.6)); c = mix(vec3(0.10, 0.12, 0.24), vec3(0.95, 0.98, 1.1), s * smoothstep(-0.7, 0.5, r.y + 0.35 * r.x)) + smoothstep(0.55, 1.0, r.y) * 0.4; c += vec3(1.0, 0.25, 0.8) * smoothstep(0.75, 1.0, r.x) * 0.5; c *= 0.35 + 0.65 * vA;'}
        gl_FragColor = holo(c * 0.95, n, v, vY, 0.3); ${OUT} }`,
  });
  const turnSix = (geo, m) => { const o = new THREE.InstancedMesh(geo, m, 6), q = new THREE.Matrix4(); for (let k = 0; k < 6; k++) o.setMatrixAt(k, q.makeRotationY((k / 6) * Math.PI * 2)); return o; };
  for (const o of [turnSix(cup.chrome, cupMat('chrome')), turnSix(cup.stone, cupMat('stone')), new THREE.Mesh(cup.metal, cupMat('chrome')), new THREE.Mesh(cup.marble, cupMat('marble'))]) { o.frustumCulled = false; o.renderOrder = 6; cupRoot.add(o); }
  man.add(cupRoot);

  // ---- the light that makes him: a soft column with rays, a ring under his feet, sparks drifting up
  const glowOpts = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.30, 2.7, 64, 1, true), new THREE.ShaderMaterial({
    ...glowOpts, uniforms: u,
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vW; void main(){ vUv = uv; vec4 q = modelMatrix * vec4(position, 1.0); vW = q.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vW; uniform float uTime, uPower, uFlash, uBuild;
      void main(){ float e = abs(dot(normalize(vN), normalize(cameraPosition - vW))); float ray = 0.55 + 0.45 * sin(vUv.x * 150.8 + uTime * 0.6) * sin(vUv.x * 69.1 - uTime * 0.37);
        float k = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.7) * smoothstep(0.0, 0.7, e) * ray; gl_FragColor = vec4(mix(vec3(0.10, 0.38, 1.0), vec3(0.62, 0.18, 1.0), vUv.y) * k * (0.17 + 0.25 * uFlash) * smoothstep(0.0, 0.2, uBuild) * uPower, 1.0); }`,
  }));
  cone.position.y = 1.33; cone.renderOrder = 4;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.62, 96, 1), new THREE.ShaderMaterial({
    ...glowOpts, uniforms: u, vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uTime, uPower, uFlash;
      float band(float r, float at, float w){ return smoothstep(w, 0.0, abs(r - at)); }
      void main(){ float r = length(vP), a = atan(vP.y, vP.x); float tick = step(0.55, fract((a + uTime * 0.25) * 9.549)); float arc = smoothstep(-0.2, 0.3, sin(a * 3.0 - uTime * 0.9));
        float k = band(r, 0.44, 0.014) * 1.5 + band(r, 0.52, 0.02) * tick * 0.9 + band(r, 0.585, 0.010) * arc * 1.4 + exp(-r * 5.5) * 0.7;
        gl_FragColor = vec4(mix(vec3(0.2, 0.7, 1.0), vec3(0.75, 0.25, 1.0), smoothstep(0.3, 0.6, r)) * k * (1.0 + 1.5 * uFlash) * uPower, 1.0); }`,
  }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = -0.02; ring.renderOrder = 4;
  const count = detail ? 130 : 50, seeds = new Float32Array(count * 3);
  for (let k = 0; k < seeds.length; k++) seeds[k] = Math.random();
  const dust = new THREE.BufferGeometry();
  dust.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const sparks = new THREE.Points(dust, new THREE.ShaderMaterial({
    ...glowOpts, uniforms: { ...u, uSize: { value: 1 } },
    vertexShader: `uniform float uTime, uSize, uFlash; varying float vK; void main(){ float t = fract(position.z + uTime * (0.05 + 0.07 * position.x)); float r = 0.18 + position.y * (0.35 + 0.65 * t), a = position.x * 6.2832 + uTime * 0.25 * (position.y - 0.3);
      vec4 q = modelViewMatrix * vec4(cos(a) * r, t * 2.75, sin(a) * r, 1.0); vK = sin(t * 3.1416) * (0.5 + 0.5 * sin(uTime * 3.0 + position.z * 40.0)); gl_Position = projectionMatrix * q; gl_PointSize = uSize * (0.6 + position.y) * (1.0 + uFlash) / -q.z; }`,
    fragmentShader: 'varying float vK; uniform float uPower; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.45, 0.8, 1.0) * smoothstep(0.5, 0.0, d) * vK * 1.1 * uPower, 1.0); }',
  }));
  sparks.frustumCulled = false; sparks.renderOrder = 7;
  root.add(cone, ring, sparks);

  // ---- the body: two-bone arms that always reach the cup
  const cupYaw = Math.atan2(-(J.CUPX.z - J.CUP.z), J.CUPX.x - J.CUP.x);
  const T = new THREE.Matrix4(), I = new THREE.Matrix4(), Q = new THREE.Quaternion(), QX = new THREE.Quaternion(), a = new V3(), b = new V3(), c = new V3(), pole = new V3(), one = new V3(1, 1, 1), X = new V3(1, 0, 0), Z = new V3(0, 0, 1);
  const about = (m, p, q, to = p) => m.compose(to, q, one).multiply(I.makeTranslation(-p.x, -p.y, -p.z));
  const carry = new THREE.Matrix4(), chest = new THREE.Matrix4();
  function arm(S, E, W, up, fore, side, lift) {
    const s = a.copy(S).applyMatrix4(chest).clone(), w = b.copy(W).applyMatrix4(carry).clone();
    const l1 = S.distanceTo(E), l2 = E.distanceTo(W), dir = w.clone().sub(s), d = Math.min(dir.length(), l1 + l2 - 1e-4);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    // where the elbow points: down and out with the cup at his chest, straight out to the side overhead
    c.copy(E).sub(S).addScaledVector(pole.copy(W).sub(S).normalize(), -c.copy(E).sub(S).dot(pole)); const rest = c.copy(E).sub(S); rest.addScaledVector(pole, -rest.dot(pole)).normalize();
    const p = new V3(side * 0.75, -0.8, -0.1).lerp(rest, lift); p.addScaledVector(dir, -p.dot(dir)).normalize();
    const e = s.clone().addScaledVector(dir, x).addScaledVector(p, y);
    Q.setFromUnitVectors(c.copy(E).sub(S).normalize(), b.copy(e).sub(s).normalize()); about(up, S, Q, s);
    Q.setFromUnitVectors(c.copy(W).sub(E).normalize(), b.copy(w).sub(e).normalize()); about(fore, E, Q, e);
  }
  function pose(lift, over, t, motion) {
    const br = Math.sin(t * 1.9) * motion, sway = Math.sin(t * 0.8) * motion;
    bones[0].identity();
    QX.setFromAxisAngle(X, 0.10 * (1 - lift) - 0.035 * over); Q.setFromAxisAngle(Z, 0.018 * sway).multiply(QX);
    about(chest, J.CHEST, Q, b.copy(J.CHEST).add(c.set(0, 0.004 * br + 0.014 * over, 0)));
    bones[1].copy(chest);
    // the cup: from his chest, out and up in an arc, over his head
    const k = 1 - lift;
    QX.setFromAxisAngle(X, 0.16 * k + 0.05 * Math.sin(Math.PI * lift)); 
    about(carry, J.CUP, QX, b.copy(J.CUP).add(c.set(0.004 * sway, -0.60 * k + 0.028 * over + 0.004 * br, 0.34 * k + 0.16 * Math.sin(Math.PI * lift)))); carry.premultiply(T.copy(chest));
    bones[7].copy(carry);
    arm(J.SHL, J.ELL, J.WRL, bones[3], bones[4], 1, lift);
    arm(J.SHR, J.ELR, J.WRR, bones[5], bones[6], -1, lift);
    // he looks down at it, then up with it
    QX.setFromAxisAngle(X, 0.30 * k - 0.10 * lift); Q.setFromAxisAngle(Z, -0.03 * sway).multiply(QX);
    about(bones[2], J.HEAD, Q).premultiply(chest);
    cupRoot.matrix.copy(carry).multiply(I.compose(J.CUP, Q.setFromAxisAngle(b.set(0, 1, 0), cupYaw), c.setScalar(CUP)));
    cupRoot.matrixWorldNeedsUpdate = true;
  }

  let begun = null, flash = 0, was = -1, twitch = 0, yaw = 0;
  return {
    root,
    height: 2.7,
    sparkSize(v) { sparks.material.uniforms.uSize.value = v; },
    // on: he may appear. face: the way to the camera (radians), he turns to keep an eye on it. returns true on the frame the cup goes up
    update({ time, dt, on, power, surge, face, motion }) {
      root.visible = power > 0.01;
      if (!on) { begun = null; root.visible = false; return false; }
      if (begun === null) { begun = time; was = -1; }
      const t = motion ? (time - begun) % LOOP : 8;
      u.uTime.value = motion ? time : 3;
      u.uBuild.value = clamp01(t / BUILD);
      u.uGone.value = clamp01((t - LEAVE) / 1.1);
      const s = clamp01((t - LIFT_AT) / LIFT);
      const lift = ease(Math.pow(s, 1.25));
      // the top of the lift goes a touch past and settles; now and then he pumps it again
      const after = t - LIFT_AT - LIFT * 0.92, pump = Math.max(0, Math.sin(((t - 6) / 3.1) * Math.PI)) ** 6 * (t > 6 && t < LEAVE - 1 ? 1 : 0);
      const over = (after > 0 ? Math.exp(-after * 2.6) * Math.sin(after * 8 + 0.6) * 1.5 : 0) + pump + 1.2 * surge;
      pose(lift, over * motion, t, motion);
      const top = LIFT_AT + LIFT * 0.9, hit = motion > 0 && was >= 0 && was < top && t >= top;
      was = t;
      flash = hit ? 1 : flash * Math.exp(-dt * 3.2);
      u.uFlash.value = Math.max(flash, surge * 0.8);
      // the signal: clean most of the time, a short stumble every few seconds and as he comes and goes
      twitch = motion ? (Math.sin(time * 0.83) * Math.sin(time * 2.17 + 1.0) > 0.86 ? 0.5 : 0) + (u.uGone.value > 0 && u.uGone.value < 1 ? 1 : 0) + (t < 0.35 ? 0.7 : 0) : 0;
      u.uGlitch.value = twitch;
      u.uPower.value = power * (u.uGone.value >= 1 ? 0 : 1);
      let d = face + (motion ? 0.42 * Math.sin(time * 0.33) : 0.2) - yaw; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      yaw += motion ? d * Math.min(1, dt * 1.6) : d;
      man.rotation.y = yaw;
      return hit;
    },
  };
}
