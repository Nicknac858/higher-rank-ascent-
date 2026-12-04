// Electricity on the stage: jagged arcs that jump beside the monitors and chairs, and the hot
// sparks they throw, which fall and bounce on the stage floor.
// Comfort: each arc is thin and local, fades in and out rather than strobing, and nothing runs
// with reduced motion.
import * as THREE from 'three';
import { DIM } from '../arena.js';

const MAX_ARCS = 28;
const SEGMENTS = 18;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[(Math.random() * list.length) | 0];

// One mesh for every arc: camera-facing ribbons rebuilt on the CPU.
function arcMesh() {
  const verts = MAX_ARCS * (SEGMENTS + 1) * 2;
  const pos = new Float32Array(verts * 3);
  const side = new Float32Array(verts);
  const glow = new Float32Array(verts);
  const index = [];
  for (let a = 0; a < MAX_ARCS; a++) {
    const base = a * (SEGMENTS + 1) * 2;
    for (let s = 0; s <= SEGMENTS; s++) {
      side[base + s * 2] = -1;
      side[base + s * 2 + 1] = 1;
      if (s < SEGMENTS) {
        const i = base + s * 2;
        index.push(i, i + 1, i + 3, i, i + 3, i + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  const dyn = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dyn(pos, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setAttribute('aGlow', dyn(glow, 1));
  g.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color() } },
    vertexShader: /* glsl */ `
      attribute float aSide, aGlow;
      varying float vSide, vGlow;
      void main(){ vSide = aSide; vGlow = aGlow; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vSide, vGlow;
      void main(){
        float d = abs(vSide);
        float core = exp(-d * d * 28.0);
        float halo = exp(-d * 3.4) * 0.3 * (1.0 - d);
        vec3 col = (vec3(0.92, 0.86, 1.0) * core * 4.5 + uColor * (core * 3.0 + halo * 3.0)) * vGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

// Sparks: short streaks stretched along their own velocity.
function sparkMesh(max) {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  const head = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const tail = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const life = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aHead', head);
  g.setAttribute('aTail', tail);
  g.setAttribute('aLife', life);
  g.instanceCount = max;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color() }, uWidth: { value: 0.03 } },
    vertexShader: /* glsl */ `
      attribute vec3 aHead, aTail;
      attribute float aLife;
      uniform float uWidth;
      varying vec2 vP;
      varying float vLife;
      void main(){
        vLife = aLife;
        vP = position.xy * 2.0;
        vec3 along = aHead - aTail;
        vec3 mid = mix(aTail, aHead, position.x + 0.5);
        vec3 side = normalize(cross(along + vec3(0.0, 1e-4, 0.0), cameraPosition - mid));
        vec3 p = mid + side * position.y * uWidth * 2.0 * step(0.001, aLife);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vP;
      varying float vLife;
      void main(){
        float k = exp(-vP.y * vP.y * 4.0) * smoothstep(-1.0, 0.7, vP.x) * min(1.0, vLife * 2.5);
        vec3 hot = mix(uColor * 2.4, vec3(1.0, 0.9, 1.0) * 3.2, clamp(vLife * 1.6 - 0.5, 0.0, 1.0));
        gl_FragColor = vec4(hot * k * 1.7, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, head, tail, life };
}

export function buildSparks({ accent, pods, lite = false }) {
  const root = new THREE.Group();
  const MAX = lite ? 420 : 1600;
  const arcs = arcMesh();
  const sp = sparkMesh(MAX);
  arcs.material.uniforms.uColor.value.set(accent);
  sp.mesh.material.uniforms.uColor.value.set(accent);
  root.add(arcs, sp.mesh);

  // a few moving lights so the arcs throw real light on the desks and chairs
  const lights = Array.from({ length: lite ? 0 : 3 }, () => {
    const l = new THREE.PointLight(accent, 0, 4.5, 1.7);
    root.add(l);
    return l;
  });
  let nextLight = 0;
  const lightLife = [0, 0, 0];

  const slots = Array.from({ length: MAX_ARCS }, () => ({ live: false, t: 0, dur: 0, jag: 0, a: new THREE.Vector3(), b: new THREE.Vector3(), width: 0.05, amp: 0.18, pts: Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3()) }));
  const vel = Array.from({ length: MAX }, () => new THREE.Vector3());
  const age = new Float32Array(MAX);
  let cursor = 0;

  function emit(at, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const j = cursor;
      cursor = (cursor + 1) % MAX;
      const th = Math.random() * Math.PI * 2;
      const speed = rand(0.7, 4.2) * power;
      vel[j].set(Math.cos(th) * speed * 0.7, rand(0.4, 3.6) * power, Math.sin(th) * speed * 0.7);
      sp.head.array.set([at.x, at.y, at.z], j * 3);
      sp.tail.array.set([at.x, at.y, at.z], j * 3);
      age[j] = rand(0.45, 1.15);
    }
  }

  // jag the path between the two ends, wider in the middle
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const dir = new THREE.Vector3();
  function jag(arc) {
    dir.subVectors(arc.b, arc.a);
    const len = dir.length();
    side.set(-dir.z, 0, dir.x).normalize();
    if (!side.lengthSq()) side.set(1, 0, 0);
    up.crossVectors(dir, side).normalize();
    let ox = 0;
    let oy = 0;
    for (let s = 0; s <= SEGMENTS; s++) {
      const k = s / SEGMENTS;
      const env = Math.sin(Math.PI * k);
      ox = ox * 0.45 + rand(-1, 1);
      oy = oy * 0.45 + rand(-1, 1);
      arc.pts[s].lerpVectors(arc.a, arc.b, k)
        .addScaledVector(side, ox * arc.amp * env * Math.min(1, len))
        .addScaledVector(up, oy * arc.amp * env * Math.min(1, len));
      arc.pts[s].y = Math.max(DIM.stageH + 0.01, arc.pts[s].y);
    }
  }

  function strike(a, b, { width = 0.085, dur = rand(0.22, 0.5), amp = 0.23, sparks = 26, light = true } = {}) {
    const arc = slots.find((s) => !s.live);
    if (!arc) return;
    arc.live = true;
    arc.t = 0;
    arc.dur = dur;
    arc.jag = 0;
    arc.a.copy(a);
    arc.b.copy(b);
    arc.width = width;
    arc.amp = amp;
    jag(arc);
    emit(b, Math.round(sparks * (lite ? 0.4 : 1)));
    if (light && lights.length) {
      const i = nextLight;
      nextLight = (nextLight + 1) % lights.length;
      lights[i].position.copy(a).lerp(b, 0.5);
      lights[i].position.y += 0.25;
      lightLife[i] = 1;
    }
  }

  // an arc beside one station: monitor to desk corner, chair to floor, or desk to floor
  function strikePod(pod, opts) {
    const s = pod.strikes;
    const r = Math.random();
    if (r < 0.34) {
      const a = pick(s.monitors);
      strike(a, nearest(s.corners, a), opts);
    } else if (r < 0.72) {
      const a = pick(s.chairs);
      strike(a, nearest(s.floor, a), opts);
    } else {
      const a = pick(s.corners);
      strike(a, nearest(s.floor, a), opts);
    }
  }
  function nearest(list, p) {
    let best = list[0];
    let d = Infinity;
    for (const q of list) {
      const dd = q.distanceToSquared(p) * rand(0.7, 1.3);
      if (dd < d) { d = dd; best = q; }
    }
    return best;
  }

  // a longer arc across the gap to the neighbouring station
  function bridge(opts) {
    const i = (Math.random() * pods.length) | 0;
    const next = pods.filter((p) => p !== pods[i]).sort((a, b) => a.anchor.distanceToSquared(pods[i].anchor) - b.anchor.distanceToSquared(pods[i].anchor))[0];
    const a = pick(pods[i].strikes.corners);
    const b = nearest(next.strikes.corners, a);
    if (a.distanceTo(b) < 2.6) strike(a, b, { amp: 0.2, width: 0.07, ...opts });
  }

  const view = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const off = new THREE.Vector3();
  let idle = 0.6;

  // rate: arcs per second of ambient crackle around the stage (0 = off)
  function update({ dt, camera, rate = 0, hot = -1, motion = true }) {
    root.visible = motion;
    if (!motion) return;
    if (rate > 0) {
      idle -= dt;
      if (idle <= 0) {
        if (Math.random() < 0.25) bridge();
        else strikePod(pick(pods));
        // loose sparks spitting from a monitor or chair now and then
        const s = pick(pods).strikes;
        emit(pick(Math.random() < 0.5 ? s.monitors : s.chairs), lite ? 5 : 14, 0.8);
        idle = rand(0.5, 1.5) / rate;
      }
    }
    if (hot >= 0 && Math.random() < dt * 5) strikePod(pods[hot], { sparks: 10 });

    const posA = arcs.geometry.attributes.position;
    const glowA = arcs.geometry.attributes.aGlow;
    slots.forEach((arc, a) => {
      const base = a * (SEGMENTS + 1) * 2;
      if (arc.live) {
        arc.t += dt;
        if (arc.t >= arc.dur) arc.live = false;
      }
      if (!arc.live) {
        for (let s = 0; s < (SEGMENTS + 1) * 2; s++) glowA.array[base + s] = 0;
        return;
      }
      arc.jag += dt;
      if (arc.jag > 0.07) { arc.jag = 0; jag(arc); }
      const k = arc.t / arc.dur;
      const fade = Math.min(1, k * 6) * (1 - k * k);
      for (let s = 0; s <= SEGMENTS; s++) {
        const p = arc.pts[s];
        tan.subVectors(arc.pts[Math.min(SEGMENTS, s + 1)], arc.pts[Math.max(0, s - 1)]);
        view.subVectors(camera.position, p);
        off.crossVectors(tan, view).normalize().multiplyScalar(arc.width * (1.1 - 0.6 * Math.abs(s / SEGMENTS - 0.5)));
        const i = base + s * 2;
        posA.array[i * 3] = p.x - off.x;
        posA.array[i * 3 + 1] = p.y - off.y;
        posA.array[i * 3 + 2] = p.z - off.z;
        posA.array[i * 3 + 3] = p.x + off.x;
        posA.array[i * 3 + 4] = p.y + off.y;
        posA.array[i * 3 + 5] = p.z + off.z;
        glowA.array[i] = fade;
        glowA.array[i + 1] = fade;
      }
    });
    posA.needsUpdate = true;
    glowA.needsUpdate = true;

    const h = sp.head.array;
    const t = sp.tail.array;
    const floor = DIM.stageH + 0.015;
    for (let j = 0; j < MAX; j++) {
      if (age[j] <= 0) { sp.life.array[j] = 0; continue; }
      age[j] -= dt;
      const v = vel[j];
      v.y -= 7.5 * dt;
      v.multiplyScalar(1 - 0.9 * dt);
      const i = j * 3;
      h[i] += v.x * dt;
      h[i + 1] += v.y * dt;
      h[i + 2] += v.z * dt;
      // bounce on the stage; sparks that leave it keep falling
      if (h[i + 1] < floor && v.y < 0 && Math.hypot(h[i], h[i + 2]) < DIM.stageR) {
        h[i + 1] = floor;
        v.y *= -0.38;
        v.x *= 0.7;
        v.z *= 0.7;
      }
      t[i] = h[i] - v.x * 0.075;
      t[i + 1] = h[i + 1] - v.y * 0.075;
      t[i + 2] = h[i + 2] - v.z * 0.075;
      sp.life.array[j] = Math.max(0, age[j]);
    }
    sp.head.needsUpdate = true;
    sp.tail.needsUpdate = true;
    sp.life.needsUpdate = true;

    lights.forEach((l, i) => {
      lightLife[i] = Math.max(0, lightLife[i] - dt * 3.2);
      l.intensity = 11 * lightLife[i];
    });
  }

  return { root, update, strike, strikePod, emit };
}
