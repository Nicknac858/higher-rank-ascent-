// Walkout intro: a title-fight entrance through a tunnel under the lower bowl, out onto the floor,
// then a crane up and back that lands exactly on the site's opening view (placeCamera at T = 0).
// Rendered offline to video (tools/render_walkout.py); the live site never animates this itself.
//
// World: the tunnel runs along +z at x = 0 (the hero camera's side of the bowl). Its mouth opens at the
// front wall of the lower bowl (r = DIM.floorR) through a gap in the crowd barrier.
import * as THREE from 'three';
import { DIM } from './dims.js';
import { merge } from './arena.js';
import { stripMaterial } from './materials.js';
import { drawChevrons } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { placeCamera } from './choreography.js';

// seconds into the walk, shared by everything that moves with it (-1: not walking)
export const walkU = { uT: { value: -1 } };

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const ramp = (start, dur, t) => clamp((t - start) / dur, 0, 1);

// a phone held upright sees a narrow slice of the hall: there the walkway's people, rails and fountains stand closer in
export const NARROW = 0.66;

// tunnel shape, metres
export const TUNNEL = {
  halfW: 1.7, // clear half width
  wall: 0.8, // side wall thickness
  h: 2.9, // clear height
  slab: 0.3, // ceiling thickness
  z0: DIM.floorR, // mouth
  z1: 37.5, // back
};
// half-angles of the gaps cut for the tunnel: lower bowl (at the front wall) and crowd barrier (r 24.3)
export const BOWL_GAP = Math.asin((TUNNEL.halfW + 0.25) / DIM.floorR);
export const BARRIER_GAP = Math.asin(1.9 / 24.3);

// height of the lower bowl's seating surface at radius r (smooth line through the stepped profile)
const bowlY = (r) => 1.5 + Math.max(0, r - DIM.floorR) * (0.42 / 0.95);

// arches: a frame every so often, each one peaked like the Higher Rank chevron
const ARCH = { step: 1.15, first: TUNNEL.z0 + 0.95, n: 9, side: 2.2, peak: 2.82 };

export function buildTunnel(M, accentHex = null, floorMat = null) {
  const T = TUNNEL;
  const g = new THREE.Group();
  const strips = [];
  const len = T.z1 - T.z0;
  const zc = (T.z0 + T.z1) / 2;
  const wallH = (z) => Math.max(T.h + T.slab, bowlY(z) + 0.05);

  // side walls: a portal block at the mouth, then following the bowl's rake
  const side = new THREE.Shape();
  side.moveTo(T.z0, 0);
  side.lineTo(T.z1, 0);
  side.lineTo(T.z1, wallH(T.z1));
  const steps = 24;
  for (let i = steps; i >= 0; i--) {
    const z = T.z0 + (len * i) / steps;
    side.lineTo(z, wallH(z));
  }
  side.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(side, { depth: T.wall, bevelEnabled: false });
  // shape x -> world z, shape y -> world y, extrude z -> world x
  wallGeo.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  const left = wallGeo.clone().translate(-T.halfW - T.wall, 0, 0);
  const right = wallGeo.clone().translate(T.halfW, 0, 0);

  // ceiling slab and, behind the portal, a raked cover that closes the slot up to the seats
  const slab = new THREE.BoxGeometry(T.halfW * 2, T.slab, len).translate(0, T.h + T.slab / 2, zc);
  const coverZ0 = T.z0 + (T.h + T.slab - 1.5) / (0.42 / 0.95);
  const coverLen = T.z1 - coverZ0;
  const cover = new THREE.BoxGeometry(T.halfW * 2, 0.12, Math.hypot(coverLen, bowlY(T.z1) - bowlY(coverZ0)));
  cover.rotateX(-Math.atan2(bowlY(T.z1) - bowlY(coverZ0), coverLen));
  cover.translate(0, (bowlY(T.z1) + bowlY(coverZ0)) / 2 - 0.02, (T.z1 + coverZ0) / 2);
  const back = new THREE.BoxGeometry(T.halfW * 2, T.h, 0.3).translate(0, T.h / 2, T.z1 + 0.15);
  // near-black and rough: the arena's spots reach in here (no shadows), so keep the walls from greying out
  // (unlit: the arena's spots have no shadows and would light the inside of a closed tunnel)
  const shell = new THREE.MeshBasicMaterial({ color: 0x020306 });
  g.add(new THREE.Mesh(merge([left, right, slab, cover, back]), shell));

  const accent = new THREE.Color(accentHex ?? 0x9d00ff);
  // When each arch comes on: from behind you to the way out, then a pulse of light keeps running the same way.
  // Each one rises over half a second and overlaps the next, one sweep of light. Switched on in single frames,
  // one after another, they read as a stutter in the first second (owner and friends, every device, 2026-12-31).
  const ARCH_GLSL = /* glsl */ `
    uniform float uT; uniform vec3 uAccent;
    float archOn(float k){ float s = clamp((uT - 0.04 - max(0.0, 5.0 - k) * 0.11) / 0.46, 0.0, 1.0); return s * s * (3.0 - 2.0 * s); }
    float archRun(float k){ float x = fract((k + uT * 11.0) / 7.0); return smoothstep(0.55, 1.0, x) * smoothstep(0.7, 1.4, uT); }
    vec3 archCol(float k){ return mix(vec3(0.95, 0.12, 0.78), uAccent * 1.2 + vec3(0.02, 0.03, 0.06), smoothstep(0.0, 4.0, k)); }`;
  const archU = { uT: walkU.uT, uAccent: { value: accent } };

  // floor: the arena's own wet black floor, carried on into the tunnel, so the arches run on beneath you
  if (floorMat) {
    const mat = floorMat.clone();
    mat.uniforms = { ...floorMat.uniforms, uDeck: { value: 1 } };
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(T.halfW * 2, len + 0.4).translate(0, -zc, 0), mat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.004;
    g.add(floor);
    g.userData.floor = floor;
  }

  // walls and ceiling: black acoustic panels, scuffed, lit only by what is in here with them
  const inside = merge([
    new THREE.PlaneGeometry(len, T.h).rotateY(Math.PI / 2).translate(-T.halfW + 0.012, T.h / 2, zc),
    new THREE.PlaneGeometry(len, T.h).rotateY(-Math.PI / 2).translate(T.halfW - 0.012, T.h / 2, zc),
    new THREE.PlaneGeometry(T.halfW * 2, len).rotateX(Math.PI / 2).translate(0, T.h - 0.012, zc),
  ]);
  const wallMat = new THREE.ShaderMaterial({
    uniforms: { ...archU },
    vertexShader: 'varying vec3 vW; varying vec3 vN; void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN;
      ${ARCH_GLSL}
      float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        bool roof = abs(vN.y) > 0.5;
        vec2 q = roof ? vec2(vW.z, vW.x) : vec2(vW.z, vW.y);
        // upright ribs like corrugated steel, a seam at every arch and one along the wall
        float rib = 0.5 + 0.5 * cos(q.x * 6.28318 / 0.115);
        float px = fwidth(q.x) / 0.115; rib = mix(rib, 0.5, smoothstep(0.25, 0.7, px));
        float scuff = 0.55 + 0.45 * vn(q * vec2(1.7, 3.1)) + 0.35 * (vn(q * vec2(11.0, 2.0)) - 0.5);
        float seam = roof ? 1.0 : smoothstep(0.0, 0.02, abs(vW.y - 1.02)) * 0.7 + 0.3;
        vec3 alb = vec3(0.024, 0.025, 0.033) * scuff * (0.45 + 0.75 * rib) * seam;
        vec3 light = vec3(0.0);
        float ka = (vW.z - ${ARCH.first.toFixed(3)}) / ${ARCH.step.toFixed(3)};
        for (int i = -1; i <= 2; i++) {
          float k = floor(ka) + float(i); if (k < 0.0 || k > ${(ARCH.n - 1).toFixed(1)}) continue;
          float d = abs(ka - k) * ${ARCH.step.toFixed(3)};
          light += archCol(k) * archOn(k) * (0.75 + 1.1 * archRun(k)) * (0.9 / (0.12 + d * d * 5.0)) * smoothstep(0.03, 0.22, d);
        }
        // daylight from the hall, down the tunnel's mouth
        float m = exp(-(vW.z - ${T.z0.toFixed(2)}) * 0.55);
        light += vec3(0.75, 0.85, 1.25) * m * smoothstep(0.9, 1.4, uT) * 1.4;
        // the curtain of sparks burning across it
        light += vec3(1.0, 0.6, 0.26) * exp(-(vW.z - ${T.z0.toFixed(2)}) * 0.4) * smoothstep(1.55, 1.8, uT) * (1.0 - smoothstep(2.9, 3.3, uT)) * (5.0 + 1.2 * sin(uT * 47.0));
        gl_FragColor = vec4(alb * light, 1.0);
      }`,
  });
  g.add(new THREE.Mesh(inside, wallMat));

  // between the arches, on both walls: the Higher Rank chevrons, lit in turn as you come level with them
  {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
    x.filter = 'blur(26px)'; drawChevrons(x, 116, 96, 280, 320, 3, '#666', 0.34);
    x.filter = 'none'; drawChevrons(x, 116, 96, 280, 320, 3, '#ffffff', 0.34);
    const map = new THREE.CanvasTexture(c);
    map.anisotropy = 16;
    const signs = [];
    for (let k = 0; k < ARCH.n - 1; k++) for (const sx of [-1, 1]) {
      const q = new THREE.PlaneGeometry(0.98, 0.98), e = new Float32Array(4).fill(k + 0.5);
      q.rotateY(-sx * Math.PI / 2).translate(sx * (T.halfW - 0.03), 1.62, ARCH.first + (k + 0.5) * ARCH.step);
      q.setAttribute('aK', new THREE.BufferAttribute(e, 1));
      signs.push(q);
    }
    g.add(new THREE.Mesh(mergeGeometries(signs), new THREE.ShaderMaterial({
      uniforms: { ...archU, map: { value: map } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aK; varying vec2 vUv; varying float vK; void main(){ vUv = uv; vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; varying float vK; uniform sampler2D map; ${ARCH_GLSL} void main(){ float m = texture2D(map, vUv).r; gl_FragColor = vec4(mix(uAccent * 1.6 + vec3(0.12, 0.02, 0.1), vec3(1.0), m * m * 0.35) * m * archOn(vK) * (0.55 + 1.5 * archRun(vK)), 1.0); }`,
    })));
  }

  // the arches themselves: a dark steel frame with a line of light let into its face
  {
    const pts = [[-1.6, 0], [-1.6, ARCH.side], [0, ARCH.peak], [1.6, ARCH.side], [1.6, 0]];
    const steelG = [], ledG = [];
    for (let k = 0; k < ARCH.n; k++) {
      const z = ARCH.first + k * ARCH.step;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0), an = Math.atan2(y1 - y0, x1 - x0);
        const set = (b, dz) => b.rotateZ(an).translate((x0 + x1) / 2, (y0 + y1) / 2, z + dz);
        steelG.push(set(new THREE.BoxGeometry(L + 0.1, 0.13, 0.2), 0));
        const l = new THREE.BoxGeometry(L + 0.036, 0.05, 0.03), uv = l.attributes.uv; // the face you see as you walk toward it
        for (let q = 0; q < uv.count; q++) uv.setXY(q, k, l.attributes.position.getY(q) / 0.025); // across the tube, -1..1
        set(l, 0.1);
        ledG.push(l);
      }
    }
    g.add(new THREE.Mesh(merge(steelG), new THREE.MeshBasicMaterial({ color: 0x05060a })));
    g.add(new THREE.Mesh(merge(ledG), new THREE.ShaderMaterial({
      uniforms: { ...archU },
      vertexShader: 'varying float vK; varying float vA; void main(){ vK = uv.x; vA = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // a neon tube: white-hot along the middle, its colour toward the edges
      fragmentShader: `varying float vK; varying float vA; ${ARCH_GLSL} void main(){ float k = floor(vK + 0.5), run = archRun(k), c = exp(-vA * vA * 5.0);
        vec3 col = archCol(k) * vec3(1.0, 0.55, 1.0) * (1.1 + 0.9 * run) + vec3(1.0, 0.8, 1.0) * c * (1.5 + 3.4 * run);
        gl_FragColor = vec4(col * archOn(k), 1.0); }`,
    })));
  }

  // portal frame around the mouth (reveals up the sides and across the top)
  const frame = merge([
    new THREE.BoxGeometry(0.06, T.h, 0.06).translate(-T.halfW + 0.045, T.h / 2, T.z0 - 0.05),
    new THREE.BoxGeometry(0.06, T.h, 0.06).translate(T.halfW - 0.045, T.h / 2, T.z0 - 0.05),
    new THREE.BoxGeometry(T.halfW * 2 - 0.04, 0.06, 0.06).translate(0, T.h - 0.045, T.z0 - 0.05),
  ]);
  const portal = new THREE.Mesh(frame, stripMaterial({ color: 0xdde9ff, intensity: 3.2 }));
  g.add(portal);
  strips.push({ mat: portal.material, group: 'portal' });

  // rails on the wall tops, glowing down the rake to the mouth (what a phone sees from the opening view)
  const rails = [];
  for (const sx of [-1, 1]) {
    const x = sx * (T.halfW + T.wall / 2);
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const z = T.z0 + (len * i) / 24;
      pts.push(new THREE.Vector3(x, wallH(z) + 0.03, z));
    }
    rails.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.025, 6, false));
  }
  const rail = new THREE.Mesh(merge(rails), stripMaterial({ color: accentHex ?? 0x9d00ff, intensity: 1.3 }));
  g.add(rail);
  strips.push({ mat: rail.material, group: 'tunnel' });

  return { group: g, strips };
}

// ---------- timeline ----------
// t = seconds since the tap. The poster (frame before the tap) is walkPower(0) with nothing struck.
export const WALK = {
  mouth: 3.2, // step out of the tunnel
  walkEnd: 6.2, // stop on the floor
  craneEnd: 9.2, // land on the opening view
  end: 10.2, // hold, then hand over to the live site
  hit2: 6.5, // halo ignites (second bass hit)
};

export function walkPower(t) {
  const p = {
    tunnel: ramp(0.0, 0.6, t),
    portal: ramp(0.95, 0.35, t),
    haze: 0.25 + 0.75 * ramp(1.6, 1.5, t),
    rings: ramp(1.2, 1.2, t),
    dust: 0.2 + 0.8 * ramp(6.8, 1.2, t),
    stage: 0.3 + 0.7 * ramp(3.6, 1.0, t),
    desks: ramp(4.2, 0.6, t),
    halo: ramp(WALK.hit2, 0.6, t),
    under: ramp(1.4, 1.0, t),
    ticker: ramp(1.5, 1.2, t),
    beams: ramp(0.15, 1.2, t),
    crowd: 0.08 + 0.92 * ramp(0.6, 1.4, t),
    waveAngle: 0,
    waveOn: 0,
    waveWidth: 40,
  };
  // the roar: a wave all the way round the bowl as you walk out, another as the halo lights
  for (const [a, d, dir] of [[1.0, 2.4, 1], [7.0, 2.2, -1]]) {
    const w = ramp(a, d, t);
    if (w > 0 && w < 1) {
      p.waveAngle = dir * w * Math.PI * 2;
      p.waveOn = Math.sin(w * Math.PI);
    }
  }
  // concert light show: builds through the walk, the drop (ballyhoo round the stage) on the halo hit,
  // then eases back to the site's own look before the hand-over
  p.show = smooth(0.3, 1.6, t) * (1 - smooth(WALK.craneEnd - 0.4, WALK.end - 0.2, t));
  p.drop = smooth(WALK.hit2 - 0.05, WALK.hit2 + 0.25, t) * (1 - smooth(WALK.hit2 + 1.6, WALK.hit2 + 2.6, t));
  p.showT = t;
  // moving heads sweep the walker's path, then let go as the crane starts
  p.lockOn = smooth(0.15, 0.6, t) * (1 - smooth(WALK.walkEnd - 0.6, WALK.walkEnd + 0.6, t));
  return p;
}

// ---------- camera ----------
const _hero = new THREE.PerspectiveCamera();
const _look = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

const WALK_Z0 = 33.8;
const WALK_Z1 = 19.5;
const EYE = 1.65;

// walker's position along the walk (eased start, steady stride, slowing as they reach the floor)
export function walkZ(t) {
  const u = clamp(t / WALK.walkEnd, 0, 1);
  const e = u < 0.25 ? 2 * u * u : u < 0.8 ? 0.125 + (u - 0.25) : 0.675 + (1 - Math.pow(1 - (u - 0.8) / 0.2, 2)) * 0.1;
  return THREE.MathUtils.lerp(WALK_Z0, WALK_Z1, e / 0.775);
}

export function lockTarget(t, out) {
  // the floor a few metres ahead of the walker; waits at the mouth while they're in the tunnel
  return out.set(0, 0, Math.min(walkZ(t) - 5.0, DIM.floorR - 1.0));
}

export function walkCamera(camera, t, { mobile, time = 20 }) {
  // wide in the tunnel, so the arches rush by; it settles as the hall opens up
  const fovWalk = (mobile ? 66 : 50) + (mobile ? 8 : 13) * (1 - smooth(WALK.mouth - 1.4, WALK.mouth + 0.8, t));
  // pose on the walk
  const z = walkZ(t);
  const stride = 1.7; // steps per second
  const going = smooth(0.0, 0.35, t) * (1 - smooth(WALK.walkEnd - 0.5, WALK.walkEnd, t));
  const bob = Math.abs(Math.sin(t * stride * Math.PI)) * 0.045 * going;
  const sway = Math.sin(t * stride * Math.PI * 0.5) * 0.035 * going;
  // held in the hand: small, slow, never regular
  const hx = (Math.sin(t * 2.3 + 1.0) + 0.6 * Math.sin(t * 3.9)) * 0.006 * going, hy = (Math.sin(t * 2.9) + 0.6 * Math.sin(t * 4.7 + 2.0)) * 0.005 * going;
  const walkPos = new THREE.Vector3(sway, EYE + bob, z);
  _look.set(sway * 0.4, 3.0, 0);

  // the opening view (pointer centred)
  _hero.aspect = camera.aspect;
  placeCamera(_hero, 0, { mobile, time, pointer: { x: 0, y: 0 }, motion: true });

  if (t <= WALK.walkEnd) {
    camera.position.copy(walkPos);
    camera.fov = fovWalk;
    camera.up.copy(_up);
    camera.lookAt(_look);
    // a touch of roll with the stride
    camera.rotateZ(sway * 0.12);
    camera.rotateY(hx);
    camera.rotateX(hy);
  } else {
    const k = smooth(WALK.walkEnd, WALK.craneEnd, t);
    // crane: quadratic curve up and back over the portal to the opening view
    const a = new THREE.Vector3(0, EYE, WALK_Z1);
    const c = new THREE.Vector3(_hero.position.x * 0.4, Math.max(_hero.position.y, 5.6) * 0.95, WALK_Z1 + 1.6);
    const b = _hero.position;
    const s = k;
    camera.position.set(0, 0, 0)
      .addScaledVector(a, (1 - s) * (1 - s))
      .addScaledVector(c, 2 * s * (1 - s))
      .addScaledVector(b, s * s);
    _m.lookAt(a, _look.set(0, 3.0, 0), _up);
    _qa.setFromRotationMatrix(_m);
    _qb.copy(_hero.quaternion);
    camera.quaternion.slerpQuaternions(_qa, _qb, smooth(0.0, 1.0, k));
    camera.fov = THREE.MathUtils.lerp(fovWalk, _hero.fov, k);
  }
  camera.updateProjectionMatrix();
  return Math.hypot(camera.position.x, camera.position.y - DIM.stageH, camera.position.z);
}
