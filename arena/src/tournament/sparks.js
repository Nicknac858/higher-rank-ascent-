// Electricity on the stage: arcs that jump beside the monitors, chairs and desks, and the hot sparks
// they throw, which fall and bounce on the stage floor.
// Real arcs are not one even zig-zag: the channel kinks big and crackles small (midpoint
// displacement), forks into thinner branches, is fattest and hottest where it leaves the source
// (white-violet) and cools to magenta and blue at the tips, and re-strikes a few times in a fifth of
// a second with a new path each time before leaving a faint afterglow. Some arcs crawl along a desk
// edge instead of jumping.
// Comfort: every arc is thin and local; between re-strikes it dims to about half rather than going
// dark (a flicker, not a strobe); nothing runs with reduced motion.
import * as THREE from 'three';
import { DIM } from '../arena.js';

const MAX_ARCS = 30; // ribbons, main channels and branches together
const SEGMENTS = 32; // a power of two for the midpoint displacement
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[(Math.random() * list.length) | 0];

// One mesh for every arc: camera-facing ribbons rebuilt on the CPU. Per vertex: which side of the
// ribbon (aSide), brightness (aGlow) and how far along the channel from its source (aT).
function arcMesh() {
  const verts = MAX_ARCS * (SEGMENTS + 1) * 2;
  const pos = new Float32Array(verts * 3);
  const side = new Float32Array(verts);
  const glow = new Float32Array(verts);
  const along = new Float32Array(verts);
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
  g.setAttribute('aT', dyn(along, 1));
  g.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color() } },
    vertexShader: /* glsl */ `
      attribute float aSide, aGlow, aT;
      varying float vSide, vGlow, vT;
      void main(){ vSide = aSide; vGlow = aGlow; vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vSide, vGlow, vT;
      void main(){
        float d = clamp(abs(vSide), 0.0, 1.0);
        float core = exp(-d * d * 30.0);
        float halo = exp(-d * 3.0) * 0.32 * (1.0 - d);
        float t = clamp(vT, 0.0, 1.0);
        // the colour cools along the channel: white-violet at the source, magenta, then blue at the tips
        vec3 hot = mix(uColor, vec3(1.0), 0.45);
        vec3 magenta = vec3(1.0, 0.24, 0.86);
        vec3 blue = vec3(0.32, 0.55, 1.0);
        vec3 tint = t < 0.5 ? mix(hot, magenta, t * 2.0) : mix(magenta, blue, t * 2.0 - 1.0);
        vec3 coreCol = mix(vec3(0.96, 0.92, 1.0), tint, 0.3 + 0.65 * t);
        vec3 col = (coreCol * core * (3.6 - 1.4 * t) + tint * (core * 2.4 + halo * 4.2)) * vGlow;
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

  // a few moving lights so the arcs throw real light on the desks and chairs, pulsing with each re-strike
  const lights = Array.from({ length: lite ? 0 : 3 }, () => {
    const l = new THREE.PointLight(accent, 0, 4.5, 1.7);
    root.add(l);
    return l;
  });
  let nextLight = 0;
  const lightLife = [0, 0, 0];

  const AFTER = 0.35; // afterglow after the last strike, seconds
  const TAPER = 0.68; // the channel narrows to a third of its width at the tip
  const slots = Array.from({ length: MAX_ARCS }, () => ({
    live: false, kind: 'main', parent: null, t0: 0, t: 0, dur: 0, hits: [0], hit: -1, light: -1, sparks: 0, rejag: 0, last: 0,
    a: new THREE.Vector3(), b: new THREE.Vector3(), width: 0.05, amp: 0.2,
    pts: Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3()),
  }));
  const stats = { strikes: 0, flashes: 0, branches: 0, crawls: 0 };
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

  // the channel between two ends: midpoint displacement, so big kinks first and finer crackle on top
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const FLOOR = DIM.stageH + 0.01;
  function jag(arc) {
    const pts = arc.pts;
    pts[0].copy(arc.a);
    pts[SEGMENTS].copy(arc.b);
    dir.subVectors(arc.b, arc.a);
    const len = dir.length();
    side.set(-dir.z, 0, dir.x);
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
    side.normalize();
    up.crossVectors(dir, side);
    if (up.lengthSq() < 1e-8) up.set(0, 1, 0);
    up.normalize();
    let scale = arc.amp * Math.min(len, 1.6) * 0.62;
    for (let step = SEGMENTS; step > 1; step >>= 1) {
      const half = step >> 1;
      for (let i = half; i < SEGMENTS; i += step) {
        pts[i].lerpVectors(pts[i - half], pts[i + half], 0.5)
          .addScaledVector(side, rand(-1, 1) * scale)
          .addScaledVector(up, rand(-1, 1) * scale);
      }
      scale *= 0.55;
    }
    for (const p of pts) if (p.y < FLOOR) p.y = FLOOR;
  }

  const free = () => slots.find((s) => !s.live);
  function dropBranches(main) {
    for (const s of slots) if (s.live && s.parent === main) s.live = false;
  }
  // forks off the main channel: thinner, shorter, heading out sideways and a little down
  function branch(main) {
    const n = lite ? (Math.random() < 0.45 ? 1 : 0) : Math.random() < 0.22 ? 0 : Math.random() < 0.62 ? 1 : 2 + (Math.random() < 0.3 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const br = free();
      if (!br) return;
      const f = Math.round(rand(0.16, 0.66) * SEGMENTS);
      br.live = true;
      br.kind = 'branch';
      br.parent = main;
      br.t0 = f / SEGMENTS;
      br.a.copy(main.pts[f]);
      dir.subVectors(main.b, main.a);
      const len = dir.length() * rand(0.22, 0.42) * (1 - 0.5 * br.t0);
      dir.normalize();
      dir.x += rand(-0.9, 0.9);
      dir.z += rand(-0.9, 0.9);
      dir.y += rand(-0.7, 0.15);
      dir.normalize();
      br.b.copy(br.a).addScaledVector(dir, len);
      br.b.y = Math.max(FLOOR + 0.02, br.b.y);
      br.width = main.width * 0.5;
      br.amp = main.amp * 0.9;
      jag(br);
      stats.branches++;
    }
  }

  // a strike: 2-4 flashes in about a fifth of a second, each on a new path, then the afterglow
  function strike(a, b, { width = 0.085, amp = 0.23, sparks = 26, light = true, hits = 0 } = {}) {
    const arc = free();
    if (!arc) return;
    const n = hits || 2 + ((Math.random() * 3) | 0);
    arc.hits.length = 0;
    for (let i = 0, t = 0; i < n; i++, t += rand(0.04, 0.07)) arc.hits.push(t);
    arc.live = true;
    arc.kind = 'main';
    arc.parent = null;
    arc.t = 0;
    arc.hit = -1;
    arc.dur = arc.hits[n - 1] + AFTER;
    arc.a.copy(a);
    arc.b.copy(b);
    arc.width = width;
    arc.amp = amp;
    arc.sparks = sparks;
    arc.light = light && lights.length ? (nextLight = (nextLight + 1) % lights.length) : -1;
    jag(arc);
    stats.strikes++;
  }

  // a crackle that runs along a desk edge, its bright head travelling from one corner to the other
  function crawl(pod) {
    const c = pod.strikes.corners;
    const back = Math.random() < 0.5;
    const arc = free();
    if (!arc) return;
    const fwd = Math.random() < 0.5;
    arc.live = true;
    arc.kind = 'crawl';
    arc.parent = null;
    arc.t = 0;
    arc.dur = rand(0.7, 1.1);
    arc.a.copy(c[back ? (fwd ? 0 : 1) : (fwd ? 2 : 3)]);
    arc.b.copy(c[back ? (fwd ? 1 : 0) : (fwd ? 3 : 2)]);
    arc.a.y += 0.012;
    arc.b.y += 0.012;
    arc.width = 0.05;
    arc.amp = 0.05;
    arc.rejag = 0;
    arc.last = 0;
    arc.light = lights.length ? (nextLight = (nextLight + 1) % lights.length) : -1;
    jag(arc);
    stats.crawls++;
  }

  // an arc beside one station: monitor to desk corner, chair to floor, desk to floor, or along the desk
  function strikePod(pod, opts) {
    const s = pod.strikes;
    if (Math.random() < 0.13) { crawl(pod); return; }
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

  function pulse(arc, at) {
    if (arc.light < 0) return;
    lights[arc.light].position.copy(at);
    lights[arc.light].position.y += 0.25;
    lightLife[arc.light] = 1;
  }

  const view = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const off = new THREE.Vector3();
  const mid = new THREE.Vector3();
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

    // advance every channel: flashes, branches, the crawl
    for (const arc of slots) {
      if (!arc.live || arc.kind === 'branch') continue;
      arc.t += dt;
      if (arc.t >= arc.dur) {
        arc.live = false;
        dropBranches(arc);
        continue;
      }
      if (arc.kind === 'crawl') {
        arc.rejag += dt;
        if (arc.rejag > 0.045) { arc.rejag = 0; jag(arc); }
        const k = arc.t / arc.dur;
        if (arc.t - arc.last > 0.08) {
          arc.last = arc.t;
          const at = arc.pts[Math.min(SEGMENTS, Math.round(k * SEGMENTS))];
          emit(at, lite ? 1 : 3, 0.5);
          pulse(arc, at);
        }
        continue;
      }
      while (arc.hit + 1 < arc.hits.length && arc.t >= arc.hits[arc.hit + 1]) {
        arc.hit++;
        if (arc.hit > 0) jag(arc);
        dropBranches(arc);
        branch(arc);
        emit(arc.b, Math.round(arc.sparks * (lite ? 0.4 : 1) * (arc.hit === 0 ? 1 : 0.35)));
        pulse(arc, mid.lerpVectors(arc.a, arc.b, 0.5));
        stats.flashes++;
      }
    }

    // rebuild the ribbons
    const posA = arcs.geometry.attributes.position;
    const glowA = arcs.geometry.attributes.aGlow;
    const tA = arcs.geometry.attributes.aT;
    slots.forEach((arc, a) => {
      const base = a * (SEGMENTS + 1) * 2;
      if (arc.live && arc.kind === 'branch' && !(arc.parent && arc.parent.live)) arc.live = false;
      if (!arc.live) {
        for (let s = 0; s < (SEGMENTS + 1) * 2; s++) glowA.array[base + s] = 0;
        return;
      }
      // brightness: a flash on every strike that sinks to about half before the next (never dark),
      // then the afterglow; branches flash with their channel and die quickly
      const host = arc.kind === 'branch' ? arc.parent : arc;
      let g = 1;
      let widen = 1;
      let head = -1;
      if (host.kind === 'crawl') {
        head = host.t / host.dur;
        g = Math.min(1, host.t * 10) * Math.min(1, (host.dur - host.t) * 6);
      } else {
        const since = Math.max(0, host.t - host.hits[Math.max(0, host.hit)]);
        const lastHit = host.hit >= host.hits.length - 1;
        g = 0.45 + 0.55 * Math.exp(-since * 30);
        if (lastHit) {
          g = Math.max(g * Math.exp(-since * 12), 0.18 * Math.max(0, 1 - since / AFTER));
          widen = 1 + Math.min(1, since / 0.12) * 0.5;
        }
        if (arc.kind === 'branch') g = (lastHit && since > 0.08 ? 0 : 0.75) * Math.exp(-since * 18);
      }
      for (let s = 0; s <= SEGMENTS; s++) {
        const p = arc.pts[s];
        const along = arc.kind === 'branch' ? arc.t0 + (1 - arc.t0) * (s / SEGMENTS) : s / SEGMENTS;
        let gv = g;
        if (head >= 0) gv *= 0.14 + (along <= head ? Math.exp(-(head - along) * 9) : Math.exp(-(along - head) * 60));
        tan.subVectors(arc.pts[Math.min(SEGMENTS, s + 1)], arc.pts[Math.max(0, s - 1)]);
        view.subVectors(camera.position, p);
        off.crossVectors(tan, view).normalize().multiplyScalar(arc.width * widen * (1 - TAPER * Math.pow(along, 0.85)));
        const i = base + s * 2;
        posA.array[i * 3] = p.x - off.x;
        posA.array[i * 3 + 1] = p.y - off.y;
        posA.array[i * 3 + 2] = p.z - off.z;
        posA.array[i * 3 + 3] = p.x + off.x;
        posA.array[i * 3 + 4] = p.y + off.y;
        posA.array[i * 3 + 5] = p.z + off.z;
        glowA.array[i] = gv;
        glowA.array[i + 1] = gv;
        tA.array[i] = along;
        tA.array[i + 1] = along;
      }
    });
    posA.needsUpdate = true;
    glowA.needsUpdate = true;
    tA.needsUpdate = true;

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
      lightLife[i] = Math.max(0, lightLife[i] - dt * 7);
      l.intensity = 11 * lightLife[i];
    });
  }

  // for the checks: how the strikes have looked so far
  const report = () => ({ ...stats, taper: 1 / (1 - TAPER) });

  return { root, update, strike, strikePod, emit, stats: report };
}
