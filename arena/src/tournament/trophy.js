// The Higher Rank trophy: the Reactor, built to the owner's chosen sketch (12 Dec, take 2 "Atom").
// The Higher Rank mark as a crystal core (two wide chevrons: ice-blue left wings, pearl-pink right
// wings, a cyan light along the top edges, magenta along the bottom, an amber glow between them)
// faces the camera and sways, floating over a dark turned plinth with a cone neck. Three tall rings
// of pure light (cyan, blue, violet, magenta) with a white streak running round each precess round it,
// sparks drift up off the top, and lightning jumps from the rings into the core (sparks.js draws it).
// Drop in: the core whips round once and the rings fold flat into one halo, then drift back.
import * as THREE from 'three';
import { DIM, merge } from '../arena.js';
import { DISPLAY } from '../textures.js';

const PED_TOP = DIM.stageH + 0.32;
const SCALE = 1.26;
// The core: the Higher Rank mark as a crystal, two thick chevrons cut with rounded (bevelled) edges.
// Local space: centred on x/z, bottom at y = 0, top at CORE_H.
// count: how many chevrons are stacked (three, like a rank badge, at the owner's request 12 Dec)
const CORE = { w: 0.62, rise: 0.34, thick: 0.28, step: 0.44, depth: 0.12, count: 3 };
const CORE_H = CORE.rise + CORE.thick + CORE.step * (CORE.count - 1);
function chevronCore(fine) {
  const { w, rise, thick, step, depth } = CORE;
  const shape = (top) => {
    const s = new THREE.Shape();
    s.moveTo(0, top);
    s.lineTo(w, top - rise);
    s.lineTo(w, top - rise - thick);
    s.lineTo(0, top - thick);
    s.lineTo(-w, top - rise - thick);
    s.lineTo(-w, top - rise);
    s.closePath();
    return s;
  };
  const g = new THREE.ExtrudeGeometry(Array.from({ length: CORE.count }, (_, k) => shape(CORE_H - k * step)), {
    depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.022, bevelSegments: fine ? 3 : 1, curveSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  return g.index ? g.toNonIndexed() : g;
}

// The light channel along each ring: dim all round, with a comet that runs round it (uHead 0-1),
// a white-hot head and a magenta tail.
function ringLightMaterial(accent) {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color(accent) }, uHead: { value: 0 }, uPower: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uHead, uPower;
      varying vec2 vUv;
      void main(){
        float behind = fract(uHead - vUv.x);
        float tail = exp(-behind * 9.0);
        float head = exp(-min(behind, 1.0 - behind) * 140.0);
        vec3 magenta = vec3(1.0, 0.22, 0.85);
        vec3 col = uColor * 0.35 + mix(magenta, vec3(1.0, 0.95, 1.0), head) * (tail * 2.2 + head * 3.0);
        gl_FragColor = vec4(col * uPower, 1.0);
      }
    `,
  });
}

// a closed oval tube (half-width a, half-height b) in the XY plane; uv.x runs round it
function ovalTube(a, b, radius, segments, radial) {
  const pts = Array.from({ length: 72 }, (_, i) => {
    const t = (i / 72) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(t) * a, Math.sin(t) * b, 0);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), segments, radius, radial, true);
}

// a violet aura round the whole core
function auraTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(150,180,255,0.5)');
  r.addColorStop(0.45, 'rgba(90,70,255,0.26)');
  r.addColorStop(1, 'rgba(60,80,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// a soft hot glow at the heart of the core
function heartTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,236,190,1)');
  r.addColorStop(0.25, 'rgba(255,165,50,0.85)');
  r.addColorStop(0.6, 'rgba(110,90,255,0.22)');
  r.addColorStop(1, 'rgba(60,90,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The core as in the owner's chosen sketch: each chevron reads as folded along its centre, the left
// wing ice-blue to lilac, the right wing pearl to pink, a cyan-to-blue light along the top edge, a
// magenta line along the bottom, fine facet lines from the apex, deep violet sides. Lit like glass
// in the rig: reflections and glints on top, brighter as the stone ignites.
function coreMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIgnite: { value: 0 },
      uSurge: { value: 0 },
      uCam: { value: new THREE.Vector3(0, 1, 5) },
      uRot: { value: new THREE.Matrix3() },
      uDims: { value: new THREE.Vector4(CORE.w, CORE.rise, CORE.thick, CORE.step) },
      uTop: { value: CORE_H },
      uCount: { value: CORE.count },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main(){ vLocal = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIgnite, uSurge, uTop, uCount;
      uniform vec3 uCam;
      uniform mat3 uRot;
      uniform vec4 uDims; // half-width, rise, bar thickness, step between the two chevrons
      varying vec3 vLocal;
      vec3 ramp3(vec3 a, vec3 b, vec3 c, float t){ t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0); }
      void main(){
        vec3 n = cross(dFdx(vLocal), dFdy(vLocal));
        n = dot(n, n) > 1e-12 ? normalize(n) : vec3(0.0, 0.0, 1.0);
        vec3 v = normalize(uCam - vLocal);
        if (dot(n, v) < 0.0) n = -n;
        float w = uDims.x, rise = uDims.y, thick = uDims.z, stp = uDims.w;
        float ax = abs(vLocal.x);
        float u = clamp(ax / w, 0.0, 1.0);
        // which chevron, and how far down its bar this point sits (0 at the top edge, 1 at the bottom)
        float bar = 9.0;
        float apexY = uTop;
        for (int k = 0; k < 4; k++) {
          if (float(k) >= uCount) break;
          float yk = uTop - float(k) * stp;
          float bk = (yk - rise * u - vLocal.y) / thick;
          if (bk > -0.3 && bk < 1.3) { bar = bk; apexY = yk; }
        }
        vec3 col;
        if (abs(n.z) > 0.55) {
          vec3 left = ramp3(vec3(0.9, 0.96, 1.0), vec3(0.35, 0.67, 1.0), vec3(0.25, 0.12, 1.0), 0.22 + 0.55 * u + 0.45 * bar);
          vec3 right = ramp3(vec3(0.94, 0.86, 1.0), vec3(0.58, 0.42, 1.0), vec3(0.3, 0.1, 1.0), 0.18 + 0.45 * u + 0.45 * bar);
          col = vLocal.x < 0.0 ? left : right;
          // the fold down the middle catches a little more light
          col += vec3(0.12) * exp(-ax / 0.025);
          // light along the top edge: cyan to blue on the left, pearl on the right
          float topEdge = 1.0 - smoothstep(0.03, 0.09, bar);
          col = mix(col, vLocal.x < 0.0 ? mix(vec3(0.03, 0.9, 0.64), vec3(0.1, 0.27, 1.0), u) : vec3(1.0, 0.88, 0.97), topEdge * 0.9);
          // the magenta line along the bottom edge
          float lowEdge = smoothstep(0.84, 0.9, bar) * (1.0 - smoothstep(0.96, 1.02, bar));
          col = mix(col, vec3(0.62, 0.05, 1.0), lowEdge * 0.75);
          // fine facet lines running down from the apex
          float facet = abs(ax - 0.62 * (apexY - vLocal.y));
          col += vec3(0.35) * (1.0 - smoothstep(0.0, 0.006, facet)) * step(0.08, bar) * step(bar, 0.85);
        } else {
          // sides and bevels: deep violet glass, its rims lit
          col = mix(vec3(0.045, 0.01, 0.2), vec3(0.006, 0.002, 0.03), clamp(bar, 0.0, 1.0));
        }
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fres = pow(clamp(1.0 - ndv, 0.0, 1.0), 4.0);
        vec3 r = normalize(uRot * reflect(-v, n));
        float g1 = pow(clamp(dot(r, normalize(vec3(0.5, 0.7, 0.6))), 0.0, 1.0), 40.0);
        float g2 = pow(clamp(dot(r, normalize(vec3(-0.6, 0.5, 0.6))), 0.0, 1.0), 24.0);
        vec3 lit = col * (0.26 + 0.52 * uIgnite + 0.35 * uSurge) + vec3(0.95, 0.9, 1.0) * (g1 * 1.4 + g2 * 0.45 + fres * 0.22) * (0.3 + 0.7 * uIgnite);
        gl_FragColor = vec4(max(lit, vec3(0.0)), 1.0);
      }
    `,
  });
}

// A ring of pure light as in the sketch, drawn like a neon tube: brightest down its middle, soft at
// its edges (no hard, aliased silhouette), its colour running round it (cyan, blue, violet, a short
// run of magenta), a white streak travelling round (uHead), the half behind the core dimmer.
const RING_PALETTE = /* glsl */ `
  vec3 palette(float t){
    t = fract(t);
    vec3 cyan = vec3(0.03, 0.9, 0.64), blue = vec3(0.1, 0.27, 1.0), violet = vec3(0.53, 0.07, 1.0), magenta = vec3(1.0, 0.024, 0.67);
    if (t < 0.38) return mix(cyan, blue, t / 0.38);
    if (t < 0.68) return mix(blue, violet, (t - 0.38) / 0.3);
    if (t < 0.84) return mix(violet, magenta, (t - 0.68) / 0.16);
    return mix(magenta, cyan, (t - 0.84) / 0.16);
  }
`;
const RING_VERT = /* glsl */ `
  varying vec2 vUv; varying float vFront; varying float vFacing;
  void main(){
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec3 c = modelMatrix[3].xyz;
    vec3 v = normalize(cameraPosition - wp.xyz);
    vFront = dot(normalize(wp.xyz - c), normalize(cameraPosition - c));
    vFacing = abs(dot(normalize(mat3(modelMatrix) * normal), v));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
function atomRingMaterial(offset) {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { uHead: { value: 0 }, uPower: { value: 0 }, uOffset: { value: offset } },
    vertexShader: RING_VERT,
    fragmentShader: /* glsl */ `
      uniform float uHead, uPower, uOffset;
      varying vec2 vUv; varying float vFront; varying float vFacing;
      ${RING_PALETTE}
      void main(){
        vec3 col = palette(vUv.x + uOffset);
        float d = fract(uHead - vUv.x);
        float streak = smoothstep(0.0, 0.015, d) * (1.0 - smoothstep(0.1, 0.14, d));
        float core = pow(clamp(vFacing, 0.0, 1.0), 6.0);
        col = mix(col, vec3(1.0, 0.98, 1.0), clamp(streak + core * 0.45, 0.0, 1.0));
        float body = 0.35 + 0.65 * pow(clamp(vFacing, 0.0, 1.0), 0.8);
        float side = mix(0.35, 1.0, smoothstep(-0.35, 0.25, vFront));
        gl_FragColor = vec4(col * body * side * uPower * (1.0 + 0.5 * streak), 1.0);
      }
    `,
  });
}
// the soft glow round each ring, in the ring's own colours, fading to nothing at its edges
function atomGlowMaterial(offset) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uPower: { value: 0 }, uOffset: { value: offset } },
    vertexShader: RING_VERT,
    fragmentShader: /* glsl */ `
      uniform float uPower, uOffset;
      varying vec2 vUv; varying float vFront; varying float vFacing;
      ${RING_PALETTE}
      void main(){
        float a = pow(clamp(vFacing, 0.0, 1.0), 2.6) * 0.32;
        float side = mix(0.4, 1.0, smoothstep(-0.35, 0.25, vFront));
        gl_FragColor = vec4(palette(vUv.x + uOffset) * a * side * uPower, 1.0);
      }
    `,
  });
}

// rising light over the core: many small sparks, each a sharp bright point in a soft halo with a
// short trail below it, sized in the world (smaller further away) and twinkling as they climb
function motesMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uScale: { value: 600 }, uPower: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aLife; attribute float aTint; attribute float aSize;
      uniform float uScale, uTime;
      varying float vLife; varying float vTint; varying float vTw;
      void main(){
        vLife = aLife; vTint = aTint;
        vTw = 0.7 + 0.3 * sin(uTime * 9.0 + aTint * 40.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 2.0, 26.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      varying float vLife; varying float vTint; varying float vTw;
      void main(){
        vec2 p = gl_PointCoord - 0.5;
        float r2 = dot(p, p);
        float core = exp(-r2 * 75.0);
        float halo = exp(-r2 * 16.0) * 0.32;
        float tail = exp(-p.x * p.x * 500.0) * smoothstep(0.5, 0.0, p.y) * step(0.0, p.y) * 0.7;
        float life = sin(3.14159 * clamp(vLife, 0.0, 1.0));
        vec3 cool = vec3(0.55, 0.88, 1.0), warm = vec3(1.0, 0.92, 0.75), lav = vec3(0.78, 0.66, 1.0);
        vec3 col = vTint < 0.5 ? mix(cool, lav, vTint * 2.0) : mix(lav, warm, vTint * 2.0 - 1.0);
        col = mix(col, vec3(1.0), core * 0.6);
        gl_FragColor = vec4(col * (core * 1.6 + halo + tail) * life * vTw * uPower, 1.0);
      }
    `,
  });
}

// An expanding ring of light across the stage floor.
export function shockMaterial(accent) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(accent) }, uK: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uK;
      varying vec2 vP;
      void main(){
        float r = length(vP);
        float front = 1.1 + uK * 6.3;
        float d = r - front;
        float ring = exp(-d * d * 22.0) + 0.35 * exp(-max(-d, 0.0) * 2.2) * step(d, 0.0);
        float fade = (1.0 - uK) * (1.0 - uK) * (1.0 - smoothstep(6.9, 7.45, r)) * smoothstep(1.0, 1.4, r);
        gl_FragColor = vec4(uColor * ring * fade * 3.4, 1.0);
      }
    `,
  });
}

// The name band on the pedestal: a smooth collar round the middle step with the name three times;
// it turns gently so one name always faces the camera, from the front and from every team's close-up. Higher Rank chevrons at each end, dark glass edged in the site's
// colours (blue, ultraviolet, magenta, gold). No soft glows: they bloomed into a haze.
export function nameplate() {
  const W = 2048, H = 260; // layout units; the canvas is drawn at twice this so the name stays sharp
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#22103d');
  bg.addColorStop(1, '#09051a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const rim = g.createLinearGradient(0, 0, W, 0);
  ['#2f7dff', '#9d00ff', '#ff3d9a', '#ffb547', '#ff3d9a', '#9d00ff', '#2f7dff'].forEach((col, k, all) => rim.addColorStop(k / (all.length - 1), col));
  g.fillStyle = rim;
  g.fillRect(0, 0, W, 11);
  g.fillRect(0, H - 11, W, 11);
  g.fillStyle = 'rgba(255,255,255,0.4)';
  g.fillRect(0, 18, W, 2);
  g.fillRect(0, H - 20, W, 2);
  // the brand chevrons (the site's 20x20 mark)
  const mark = new Path2D('M2 9.2 10 3.6l8 5.6v3.1l-8-5.6-8 5.6zM2 14.9l8-5.6 8 5.6V18l-8-5.6L2 18z');
  const chev = (x, warm) => {
    g.save();
    g.translate(x, H / 2 - 10.8 * 6.4);
    g.scale(6.4, 6.4);
    const cg = g.createLinearGradient(0, 3, 0, 18);
    cg.addColorStop(0, warm ? '#ffd48a' : '#9fd0ff');
    cg.addColorStop(0.5, '#c04bff');
    cg.addColorStop(1, '#ff3d9a');
    g.fillStyle = cg;
    g.fill(mark);
    g.restore();
  };
  // four marks: one at each end and one either side of the name
  const tg = g.createLinearGradient(0, H / 2 - 62, 0, H / 2 + 62);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(1, '#dcc4ff');
  g.fillStyle = tg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // the name as large as the band allows: bigger letters read more clearly than more pixels
  const room = W - 2 * 330;
  let size = 152;
  g.font = `800 ${size}px ${DISPLAY}`;
  size = Math.floor(size * Math.min(1, room / g.measureText('HIGHER RANK').width));
  g.font = `800 ${size}px ${DISPLAY}`;
  const tw = g.measureText('HIGHER RANK').width;
  chev(W / 2 - tw / 2 - 170, false);
  chev(W / 2 + tw / 2 + 40, true);
  // a soft dark shadow lifts the letters off the band; an outline would eat into their shapes
  g.shadowColor = 'rgba(4, 1, 14, 0.95)';
  g.shadowBlur = 8;
  g.shadowOffsetY = 3;
  g.fillText('HIGHER RANK', W / 2, H / 2 + 7);
  g.shadowColor = 'transparent';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

// Four takes on the Reactor for the owner to compare (?reactor=1-4 on the tournament page).
// look: silver = polished rings with a light channel; light = rings of pure light; gimbal = nested
// silver rings on pivots like a gyroscope; arcs = broken arcs of light that roll round, over a beam.
export const REACTORS = {
  1: { name: 'Gyro', core: 0.8, heart: 1.5, look: 'silver', tube: 0.022, arcRate: 1.6, rings: [
    { r: 1.0, tilt: 1.35, turn: 0.0, speed: 0.42, comet: 0.6 },
    { r: 0.92, tilt: -1.15, turn: 2.1, speed: -0.34, comet: -0.75 },
    { r: 0.84, tilt: 0.9, turn: 4.2, speed: 0.28, comet: 0.9 }] },
  // a / b: half-width / half-height of each oval; yaw turns it away from the viewer, lean tips it
  // left or right; osc sways the yaw so the arches move without losing the fan seen in the sketch
  2: { name: 'Atom', core: 1.0, heart: 1.7, look: 'light', oval: true, motes: true, centre: 2.16, arcRate: 1.3, rings: [
    // three distinct arches seen from the front: one leaning left, one right, one upright and
    // slimmer; none ever turns edge-on (yaw stays within about 50 degrees)
    { r: 1.0, a: 0.84, b: 1.12, yaw: 0.3, lean: 0.44, osc: 0.14, oscSpeed: 0.5, comet: 0.45 },
    { r: 1.0, a: 0.84, b: 1.12, yaw: -0.36, lean: -0.44, osc: 0.14, oscSpeed: 0.43, comet: -0.55 },
    { r: 1.0, a: 0.6, b: 1.26, yaw: 0.5, lean: 0.0, osc: 0.18, oscSpeed: 0.36, comet: 0.6 }] },
  3: { name: 'Gimbal', core: 0.85, heart: 1.1, look: 'gimbal', tube: 0.04, arcRate: 1.0, rings: [
    { r: 1.06, speed: 0.3, comet: 0.5 },
    { r: 0.93, speed: 0.55, comet: -0.65 },
    { r: 0.8, speed: -0.8, comet: 0.8 }] },
  4: { name: 'Arc reactor', core: 0.85, heart: 1.4, look: 'arcs', beam: true, arcRate: 1.4, rings: [
    { r: 1.0, tilt: 0.6, turn: 0.0, speed: 0.22, roll: 1.3, comet: 0.9 },
    { r: 0.9, tilt: -0.55, turn: 2.1, speed: -0.18, roll: -1.8, comet: -1.1 },
    { r: 0.8, tilt: 0.15, turn: 4.2, speed: 0.14, roll: 2.4, comet: 1.3 }] },
};
export const REACTOR_NAMES = Object.keys(REACTORS).map((k) => REACTORS[k].name);

// the energy beam from the plinth up into the core (Arc reactor): brightest where you look
// straight at it, bands of light flowing upward
function beamMaterial(accent) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color(accent) }, uTime: { value: 0 }, uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vFace;
      void main(){
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vFace = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uPower;
      varying vec2 vUv; varying float vFace;
      void main(){
        float flow = 0.55 + 0.45 * sin(vUv.y * 26.0 - uTime * 9.0);
        float ends = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
        float core = pow(clamp(vFace, 0.0, 1.0), 1.6);
        vec3 col = mix(uColor, vec3(1.0, 0.85, 1.0), core * 0.6) * core * flow * ends * uPower * 1.6;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _qf = new THREE.Quaternion();
const _X = new THREE.Vector3(1, 0, 0);
const _Y = new THREE.Vector3(0, 1, 0);
const _Z = new THREE.Vector3(0, 0, 1);

// The plinth's turned profile (radius, height), smoothed: rolled foot, shelf with a groove light,
// a drum the name collar wraps, a second shelf, then a coved neck up to a small lip.
const FOOT = [[0.9, 0.0], [0.972, 0.022], [0.986, 0.08], [0.962, 0.168], [0.9, 0.204], [0.8, 0.214], [0.735, 0.232]];
const BODY = [[0.735, 0.232], [0.708, 0.27], [0.705, 0.39], [0.708, 0.51], [0.682, 0.545], [0.57, 0.558], [0.5, 0.578], [0.42, 0.66], [0.33, 0.78], [0.25, 0.9], [0.235, 0.94], [0.2, 0.958], [0.0, 0.962]];
function turned(points, samples, segments) {
  const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const pts = curve.getPoints(samples).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(pts, segments);
}

export function buildTrophy({ accent, accentCss, detail = 1, variant = 1 }) {
  const V = REACTORS[variant] || REACTORS[1];
  const root = new THREE.Group();
  const body = new THREE.Group(); // everything that rises out of the pedestal
  root.add(body);
  const accentCol = new THREE.Color(accent);
  const fine = detail > 0;

  // brushed metal foot, black lacquer above, polished silver rings
  const forged = new THREE.MeshPhysicalMaterial({ color: 0x2a2240, metalness: 1.0, roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 1.8 });
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x120c1e, metalness: 0.25, roughness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.5 });
  const silver = fine
    ? new THREE.MeshPhysicalMaterial({ color: 0xdcd4f2, metalness: 1.0, roughness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.12, iridescence: 0.55, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 440, envMapIntensity: 2.3, emissive: accentCol, emissiveIntensity: 0 })
    : new THREE.MeshStandardMaterial({ color: 0xdcd4f2, metalness: 1.0, roughness: 0.18, envMapIntensity: 2.3, emissive: accentCol, emissiveIntensity: 0 });
  const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0), toneMapped: false });

  // plinth: one turned piece, with light rings set in its grooves
  const S = fine ? 52 : 34;
  const R = fine ? 72 : 40;
  body.add(new THREE.Mesh(turned(FOOT, Math.round(S * 0.35), R), forged));
  body.add(new THREE.Mesh(turned(BODY, S, R), lacquer));
  const ring = (r, y, tube) => new THREE.TorusGeometry(r, tube, 6, fine ? 72 : 48).rotateX(Math.PI / 2).translate(0, y, 0);
  body.add(new THREE.Mesh(merge([ring(0.85, 0.215, 0.009), ring(0.61, 0.559, 0.007), ring(0.205, 0.93, 0.006)]), trim));
  // the name collar: a smooth ring just outside the drum, the name three times round
  // (one centred on the front at rest). Kept under the bloom threshold so the letters stay crisp.
  const band = new THREE.CylinderGeometry(0.712, 0.712, 0.17, 96, 1, true, -Math.PI, 2 * Math.PI);
  const bandMap = nameplate();
  bandMap.wrapS = THREE.RepeatWrapping;
  bandMap.repeat.x = 3;
  const plate = new THREE.Mesh(band, new THREE.MeshBasicMaterial({ map: bandMap, color: new THREE.Color(0.66, 0.66, 0.66), toneMapped: false }));
  plate.position.y = 0.39;
  body.add(plate);

  // the core: the Higher Rank mark in crystal, floating above the plinth's neck and turning
  const CENTRE = V.centre || 2.1; // height of the core's middle above the plinth base (before SCALE): the rings clear the neck
  const head = new THREE.Group();
  head.position.y = CENTRE;
  body.add(head);
  const gemMat = coreMaterial();
  const crystal = new THREE.Mesh(chevronCore(fine), gemMat);
  crystal.position.y = -CORE_H / 2;
  head.add(crystal);
  head.scale.setScalar(V.core);
  const _m4 = new THREE.Matrix4();
  crystal.onBeforeRender = (renderer, scene, camera) => {
    // the camera in the stone's own space, and the turn from there back to the arena
    gemMat.uniforms.uCam.value.copy(camera.position);
    crystal.worldToLocal(gemMat.uniforms.uCam.value);
    _m4.extractRotation(crystal.matrixWorld);
    gemMat.uniforms.uRot.value.setFromMatrix4(_m4);
  };
  const heart = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTexture(), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 }));
  heart.scale.setScalar(1.15 * V.heart);
  body.add(heart);
  heart.position.y = CENTRE;
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: auraTexture(), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 }));
  aura.scale.set(2.3, 2.6, 1);
  aura.position.y = CENTRE;
  body.add(aura);
  // light rising off the core: many small sparks drifting up through the arches
  let motes = null;
  const MOTES = fine ? 140 : 60;
  const mote = [];
  const _buf = new THREE.Vector2();
  if (V.motes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(MOTES), 1).setUsage(THREE.DynamicDrawUsage));
    const tint = new Float32Array(MOTES);
    const size = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i++) {
      tint[i] = Math.random();
      size[i] = 0.03 + Math.random() * 0.04;
      mote.push({ life: Math.random(), speed: 0, x: 0, y: 0, z: 0, ph: Math.random() * 6.28, sway: 0 });
    }
    g.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    motes = new THREE.Points(g, motesMaterial());
    motes.frustumCulled = false;
    // the sparks keep their size in the world: pixels per unit at one unit away, for this camera
    motes.onBeforeRender = (renderer, scene, camera) => {
      renderer.getDrawingBufferSize(_buf);
      motes.material.uniforms.uScale.value = _buf.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov || 40) / 2));
    };
    body.add(motes);
  }

  // three rings round the core; each one is a holder whose orientation is worked out every frame
  // (see update) and whose scale is the ring's radius, so every look shares the fold into a halo
  const HALO = 0.98; // the radius they all fold to on the Drop in
  const tubular = fine ? 160 : 72;
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(V.look === 'light' ? 0x4f7dff : accent), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const rings = V.rings.map((d, i) => {
    const holder = new THREE.Group();
    holder.position.y = CENTRE;
    body.add(holder);
    const lightMat = ringLightMaterial(accent);
    if (V.look === 'silver' || V.look === 'gimbal') {
      const tube = V.tube;
      holder.add(new THREE.Mesh(new THREE.TorusGeometry(1, tube, fine ? 14 : 8, tubular), silver));
      if (V.look === 'silver') {
        holder.add(new THREE.Mesh(new THREE.TorusGeometry(1 + tube + 0.004, 0.011, 6, tubular), lightMat));
      } else {
        // light channels set in both faces of the heavier gimbal rings
        for (const z of [-1, 1]) {
          const ch = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, tubular), lightMat);
          ch.position.z = z * (tube - 0.004);
          holder.add(ch);
        }
      }
    } else if (V.look === 'light') {
      const atom = atomRingMaterial(i * 0.31);
      if (V.oval) {
        const glow = atomGlowMaterial(i * 0.31);
        holder.add(new THREE.Mesh(ovalTube(d.a, d.b, 0.018, fine ? 256 : 120, fine ? 10 : 8), atom));
        holder.add(new THREE.Mesh(ovalTube(d.a, d.b, 0.075, fine ? 160 : 96, fine ? 8 : 6), glow));
        return { d, holder, lightMat: atom, glow, head: Math.random(), turn: d.turn || 0, roll: 0, a: 0 };
      } else {
        holder.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.015, 8, tubular), atom));
        holder.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 10, tubular), glowMat));
      }
      return { d, holder, lightMat: atom, head: Math.random(), turn: d.turn || 0, roll: 0, a: 0 };
    } else {
      // three arcs with gaps between them, rolling round; a faint full ring of glow behind
      const arc = ((Math.PI * 2) / 3) * 0.78;
      for (let k = 0; k < 3; k++) {
        const g = new THREE.TorusGeometry(1, 0.024, 8, Math.round(tubular / 3), arc);
        g.rotateZ((k * Math.PI * 2) / 3);
        holder.add(new THREE.Mesh(g, lightMat));
      }
      holder.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, tubular), glowMat));
    }
    return { d, holder, lightMat, head: Math.random(), turn: d.turn || 0, roll: 0, a: 0 };
  });
  // the gimbal's pivots: pins between neighbouring rings, and a post from the plinth up to the outer ring
  const pins = [];
  let post = null;
  if (V.look === 'gimbal') {
    const pinGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 10);
    for (let i = 1; i < rings.length; i++) {
      const g = new THREE.Group();
      g.position.y = CENTRE;
      body.add(g);
      const inner = V.rings[i].r, outer = V.rings[i - 1].r;
      for (const sgn of [-1, 1]) {
        const m = new THREE.Mesh(pinGeo, silver);
        m.scale.y = outer - inner + 0.06;
        m.position.set(sgn * (inner + outer) / 2, 0, 0);
        m.rotation.z = Math.PI / 2;
        if (i === 2) { m.position.set(0, sgn * (inner + outer) / 2, 0); m.rotation.z = 0; }
        g.add(m);
      }
      pins.push(g);
    }
    post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 1, 12), silver);
    body.add(post);
  }
  let beam = null;
  if (V.beam) {
    const h = CENTRE - (CORE_H * V.core) / 2 - 0.96;
    beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, h, 24, 1, true), beamMaterial(accent));
    beam.position.y = 0.96 + h / 2;
    body.add(beam);
  }
  const keyLight = new THREE.PointLight(0xe9ddff, 0, 9, 1.4);
  keyLight.position.set(2.4, 3.8, 2.8);
  // the core's own light: its colour falls on the rings, the plinth and the stage
  const stoneLight = new THREE.PointLight(accent, 0, 7, 1.4);
  root.add(keyLight, stoneLight);

  const shock = new THREE.Mesh(new THREE.CircleGeometry(DIM.stageR, 128), shockMaterial(accent));
  shock.rotation.x = -Math.PI / 2;
  shock.position.y = DIM.stageH + 0.012;
  shock.visible = false;
  shock.renderOrder = 2;
  root.add(shock);

  let shockAt = -10;
  let spin = 0.0;
  let faceAz = 0;

  return {
    root,
    top: new THREE.Vector3(0, PED_TOP + 3.57 * SCALE, 0),
    arcRate: V.arcRate,
    pulse(time) { shockAt = time; },
    // where the lightning jumps: a point on one of the rings and (optionally) a point in the core
    sample(onRing, inCore) {
      const r = rings[(Math.random() * rings.length) | 0];
      const a = Math.random() * Math.PI * 2;
      onRing.set(Math.cos(a) * (r.d.a || 1), Math.sin(a) * (r.d.b || 1), 0);
      r.holder.localToWorld(onRing);
      if (inCore) {
        inCore.set((Math.random() - 0.5) * CORE.w * 1.2, CORE_H / 2 + (Math.random() - 0.5) * CORE_H * 0.7, (Math.random() - 0.5) * CORE.depth);
        crystal.localToWorld(inCore);
      }
    },
    // rise: 0 hidden in the pedestal, 1 standing. ignite: the stone lights. surge: the drop-in burst.
    // turn the collar so the nearest of its three names faces the camera
    faceName(camera, dt, motion) {
      plate.getWorldPosition(_p);
      const az = Math.atan2(camera.position.x - _p.x, camera.position.z - _p.z) - root.rotation.y - body.rotation.y;
      const step = (2 * Math.PI) / 3;
      let d = az - plate.rotation.y;
      d -= Math.round(d / step) * step;
      plate.rotation.y += motion ? d * Math.min(1, dt * 3) : d;
      faceAz += motion ? (az - faceAz - Math.round((az - faceAz) / (2 * Math.PI)) * 2 * Math.PI) * Math.min(1, dt * 2) : az - faceAz;
    },
    update({ time, dt, rise, ignite, surge, motion }) {
      const k = 1 - Math.pow(1 - rise, 3);
      body.visible = rise > 0.001;
      body.position.y = PED_TOP - (1 - k) * (3.6 * SCALE);
      body.scale.setScalar(SCALE);
      // the core shows its face to the camera, swaying; the Drop in whips it round once
      spin += dt * motion * (7 * surge);
      if (surge < 0.05) spin += (Math.round(spin / (Math.PI * 2)) * Math.PI * 2 - spin) * Math.min(1, dt * 2);
      head.rotation.y = faceAz + (motion ? Math.sin(time * 0.6) * 0.3 + spin : 0);
      // the core breathes; on the Drop in the rings spin up and fold flat into one halo
      head.position.y = CENTRE + (motion ? Math.sin(time * 1.3) * 0.035 : 0);
      const fold = surge * surge * (3 - 2 * surge);
      rings.forEach((r, i) => {
        const d = r.d;
        const sp = dt * motion * (1 + 5 * surge);
        if (V.oval) {
          // the fan of arches turns with the viewer (like the core), each one swaying on its own
          // two slow swings at unrelated rates (never quite repeating) turn each arch a little
          // further one way, then back; the lean breathes too
          const t = motion ? time : 0;
          const yaw = d.yaw + Math.sin(t * d.oscSpeed + i * 1.7) * (d.osc + 0.3) + Math.sin(t * d.oscSpeed * 2.37 + i * 4.1) * 0.12;
          const lean = d.lean + Math.sin(t * 0.47 + i * 2.3) * 0.07;
          _q.setFromAxisAngle(_Y, faceAz + yaw).multiply(_q2.setFromAxisAngle(_Z, lean));
        } else if (V.look === 'gimbal') {
          // nested: the outer ring yaws, the middle one swings in it, the inner one in that
          r.a += sp * d.speed;
          if (i === 0) _q.setFromAxisAngle(_Y, motion ? r.a : 0.4);
          else _q.copy(rings[i - 1].q).multiply(_q2.setFromAxisAngle(i === 1 ? _X : _Y, motion ? r.a : 0.9));
        } else {
          r.turn += sp * d.speed;
          r.roll += sp * (d.roll || 0);
          _q.setFromAxisAngle(_Y, motion ? r.turn : d.turn)
            .multiply(_q2.setFromAxisAngle(_X, d.tilt + Math.PI / 2))
            .multiply(_q3.setFromAxisAngle(_Z, r.roll));
        }
        r.q = r.q || new THREE.Quaternion();
        r.q.copy(_q);
        // Drop in: every ring folds flat into one halo round the core
        _qf.setFromAxisAngle(_X, Math.PI / 2).multiply(_q3.setFromAxisAngle(_Z, r.roll));
        r.holder.quaternion.copy(_q).slerp(_qf, fold);
        if (V.oval) {
          // on the fold each oval rounds out into the halo
          const h = HALO + (i - 1) * 0.035;
          r.holder.scale.set(1 + (h / d.a - 1) * fold, 1 + (h / d.b - 1) * fold, 1);
        } else r.holder.scale.setScalar(d.r + (HALO + (i - 1) * 0.035 - d.r) * fold);
        r.holder.position.y = CENTRE + (i - 1) * 0.03 * fold;
        r.head = (r.head + dt * motion * d.comet * (1 + 3 * surge) + 1) % 1;
        r.lightMat.uniforms.uHead.value = r.head;
        if (r.glow) r.glow.uniforms.uPower.value = 0.25 + 0.8 * ignite + 1.0 * surge;
        r.lightMat.uniforms.uPower.value = V.look === 'light' ? 0.25 + 0.8 * ignite + 1.0 * surge : 0.25 + 1.4 * ignite + 1.6 * surge;
      });
      pins.forEach((g, j) => {
        _qf.setFromAxisAngle(_X, Math.PI / 2);
        g.quaternion.copy(rings[j + 1].q).slerp(_qf, fold);
      });
      if (post) {
        const top = CENTRE - V.rings[0].r * (1 - fold);
        post.scale.y = top - 0.95;
        post.position.y = 0.95 + (top - 0.95) / 2;
      }
      if (beam) {
        beam.material.uniforms.uTime.value = time * motion;
        beam.material.uniforms.uPower.value = 0.3 + 1.2 * ignite + 1.5 * surge;
      }
      glowMat.opacity = 0.05 + 0.1 * ignite + 0.12 * surge;
      heart.material.opacity = Math.min(1, (0.75 * ignite + 0.5 * surge) * Math.min(1.25, V.heart)) * (motion ? 0.85 + 0.15 * Math.sin(time * 4.1) : 0.9);
      heart.position.y = head.position.y;
      aura.position.y = head.position.y;
      aura.material.opacity = Math.min(1, 0.45 * ignite + 0.4 * surge);
      if (motes) {
        const pos = motes.geometry.attributes.position.array;
        const life = motes.geometry.attributes.aLife.array;
        mote.forEach((m, i) => {
          m.life += dt * (motion ? 0.32 : 0);
          if (m.life >= 1 || m.speed === 0) {
            m.life = m.speed === 0 ? Math.random() : 0;
            // round the core and through the arches, not inside the core where they'd be hidden
            const a = Math.random() * Math.PI * 2, rr = 0.32 + Math.random() * 0.6;
            m.x = Math.cos(a) * rr;
            m.z = Math.sin(a) * rr * 0.7;
            m.y = CENTRE - 0.9 + Math.random() * 1.0;
            m.speed = 0.5 + Math.random() * 0.7;
            m.sway = 0.02 + Math.random() * 0.05;
          }
          pos[i * 3] = m.x + Math.sin(time * 1.3 + m.ph) * m.sway;
          pos[i * 3 + 1] = m.y + m.life * m.speed * 2.0;
          pos[i * 3 + 2] = m.z + Math.cos(time * 1.1 + m.ph) * m.sway;
          life[i] = m.life;
        });
        motes.geometry.attributes.position.needsUpdate = true;
        motes.geometry.attributes.aLife.needsUpdate = true;
        motes.material.uniforms.uPower.value = (2.2 * ignite + 1.6 * surge) * (motion ? 1 : 0);
        motes.material.uniforms.uTime.value = time;
      }
      gemMat.uniforms.uIgnite.value = ignite;
      gemMat.uniforms.uSurge.value = surge;
      trim.color.copy(accentCol).multiplyScalar(0.25 + 3.0 * ignite + 4.5 * surge);
      silver.emissiveIntensity = 0.03 * ignite + 0.28 * surge;
      keyLight.intensity = 20 * rise;
      stoneLight.position.set(0, body.position.y + head.position.y * SCALE, 0);
      stoneLight.intensity = 7 * ignite + 18 * surge;
      const s = (time - shockAt) / 1.5;
      shock.visible = s >= 0 && s < 1 && !!motion;
      shock.material.uniforms.uK.value = Math.min(1, Math.max(0, s));
    },
  };
}
