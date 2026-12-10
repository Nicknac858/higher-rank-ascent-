// Depth for the booth, in the main site's language: air you can see (light shafts, haze at the
// glass, dust drifting through the focus), and weight (soft contact shadows under everything that
// stands on a desk or the floor). Each layer is one draw call.
import * as THREE from 'three';
import { bokehMaterial } from '../materials.js';
import { ROOM } from './room.js';

const R = ROOM;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// a soft rounded rectangle in the alpha channel, for contact shadows of any proportion
function softRect() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  // alpha maps read the green channel: white shape on black
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.filter = 'blur(14px)';
  g.fillStyle = '#fff';
  if (g.roundRect) { g.beginPath(); g.roundRect(30, 30, S - 60, S - 60, 18); g.fill(); } else g.fillRect(30, 30, S - 60, S - 60);
  g.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function buildDepth({ room, placed, quality, accent = 0x9d00ff }) {
  const root = new THREE.Group();
  root.name = 'depth';
  room.root.add(root);
  const light = quality.profile === 'light' || quality.mobile;
  const r = rng(77);

  // ---------- contact shadows (one mesh) ----------
  // a soft dark footprint under each piece of equipment, along the foot of the walls and desks
  {
    const pos = [];
    const uv = [];
    const col = [];
    const quad = (cx, y, cz, w, d, yaw, a) => {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
      const tri = [0, 1, 2, 0, 2, 3];
      const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (const i of tri) { pos.push(pts[i][0], y, pts[i][1]); uv.push(...uvs[i]); col.push(0, 0, 0, a); }
    };
    // under equipment (footprint from its bounds, a little larger, on whatever it stands on)
    const box = new THREE.Box3();
    room.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(room.root.matrixWorld).invert();
    for (const o of placed) {
      box.setFromObject(o).applyMatrix4(inv);
      const w = (box.max.x - box.min.x) * 1.25 + 0.06;
      const d = (box.max.z - box.min.z) * 1.25 + 0.06;
      quad((box.min.x + box.max.x) / 2, box.min.y + 0.003, (box.min.z + box.max.z) / 2, w, d, 0, 0.5);
    }
    // the foot of each wall (the band straddles the wall, so only the room side shows)
    quad(-R.hw, 0.004, (R.zs + R.zb) / 2, 0.9, R.zb - R.zs, 0, 0.55);
    quad(R.hw, 0.004, (R.zs + R.zb) / 2, 0.9, R.zb - R.zs, 0, 0.55);
    quad(0, R.tierH + 0.004, R.zb, R.hw * 2, 0.9, 0, 0.55);
    // under the producer's desk and the console wings
    quad(0, R.tierH + 0.004, R.tierZ + 0.4, 4.6, 1.1, 0, 0.6);
    for (const sx of [-1, 1]) {
      const ax = sx * (R.hw - 0.05);
      const bx = sx * R.xc;
      const mx = (ax + bx) / 2;
      const mz = (R.zs + R.zf) / 2;
      const len = Math.hypot(bx - ax, R.zf - R.zs);
      const yaw = Math.atan2(-(R.zf - R.zs), bx - ax);
      const nx = sx < 0 ? 0.467 : -0.467;
      quad(mx + nx * 0.8, 0.004, mz + 0.884 * 0.8, len + 0.4, 1.3, yaw, 0.55);
      quad(sx * 2.37, 0.004, R.zf + 0.8, 1.1, 1.3, 0, 0.55);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: softRect(), transparent: true, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.renderOrder = 1;
    root.add(m);
  }

  // ---------- light shafts under the ceiling lights (one mesh) ----------
  // each light line hangs a soft tent of light: two sheets falling away from the fitting, brightest
  // at the ceiling, gone by desk height
  const shaftU = { uTime: { value: 0 }, uIntensity: { value: light ? 0.03 : 0.036 }, uColor: { value: new THREE.Color(0xdce6ff) } };
  {
    const pos = [];
    const uv = [];
    const tent = (x, z, len, yaw, drop, spread) => {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const along = (t) => [x + (t - 0.5) * len * c, z - (t - 0.5) * len * s];
      for (const side of [-1, 1]) {
        const ox = side * spread * s;
        const oz = side * spread * c;
        const p = [
          [...along(0), R.h - 0.08, 0, 0], [...along(1), R.h - 0.08, 1, 0],
          [along(1)[0] + ox, along(1)[1] + oz, R.h - drop, 1, 1], [along(0)[0] + ox, along(0)[1] + oz, R.h - drop, 0, 1],
        ];
        for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(p[i][0], p[i][2], p[i][1]); uv.push(p[i][3], p[i][4]); }
      }
    };
    const slotZ0 = R.zf - R.lean + 0.55;
    const slotZ1 = R.zb - 0.35;
    for (const x of [-2.9, 0, 2.9]) tent(x, (slotZ0 + slotZ1) / 2, slotZ1 - slotZ0, Math.PI / 2, 1.9, 0.32);
    for (const sx of [-1, 1]) tent(sx * 3.75, -2.0, 2.4, sx * 0.48, 2.2, 0.3);
    tent(0, R.tierZ + 0.45, 2.6, 0, 1.5, 0.28);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: shaftU,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vP; varying float vFacing;
        void main(){
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vP = wp.xyz;
          vec3 n = normalize(mat3(modelMatrix) * normal);
          vFacing = abs(dot(n, normalize(cameraPosition - wp.xyz)));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uIntensity; uniform vec3 uColor;
        varying vec2 vUv; varying vec3 vP; varying float vFacing;
        void main(){
          float fall = pow(max(1.0 - vUv.y, 0.0), 2.4); // max: pow of a hair below zero is NaN
          float ends = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
          // slow drifting density, like haze turning in the air conditioning
          float n = 0.7 + 0.3 * sin(vP.x * 2.3 + vP.z * 1.7 + uTime * 0.35) * sin(vP.y * 3.1 - vP.x * 1.1 - uTime * 0.27);
          // sheets seen edge-on would look like lines: fade them
          float soft = smoothstep(0.08, 0.5, vFacing);
          gl_FragColor = vec4(uColor * uIntensity * fall * ends * n * soft, 1.0);
        }`,
    });
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 3;
    m.frustumCulled = false;
    root.add(m);
  }

  // ---------- haze at the foot of the glass ----------
  // air lit from below by the light line and the arena: a soft purple-blue glow that sits between
  // the room and the view, the way the main site's arena haze sits between layers
  const hazeU = { uTime: { value: 0 }, uIntensity: { value: light ? 0.08 : 0.1 }, uA: { value: new THREE.Color(accent) }, uB: { value: new THREE.Color(0x3a6dff) } };
  {
    const g = new THREE.PlaneGeometry(R.hw * 2, 1.5, 1, 1);
    g.translate(0, 0.75, R.zf + 0.35);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: hazeU,
      vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uIntensity; uniform vec3 uA, uB;
        varying vec2 vUv; varying vec3 vP;
        void main(){
          float h = pow(max(1.0 - vUv.y, 0.0), 2.2);
          float side = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float n = 0.75 + 0.25 * sin(vP.x * 1.3 + uTime * 0.21) * sin(vP.x * 0.7 - uTime * 0.13 + vUv.y * 3.0);
          vec3 c = mix(uB, uA, smoothstep(0.0, 0.6, 1.0 - vUv.y));
          gl_FragColor = vec4(c * uIntensity * h * side * n, 1.0);
        }`,
    });
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 4;
    root.add(m);
  }

  // ---------- dust drifting through the light, in and out of focus ----------
  const dustMat = bokehMaterial();
  {
    const N = light ? 140 : 260;
    const p = new Float32Array(N * 3);
    const d = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      // most of it in the light under the ceiling lines and in front of the glass
      const x = (r() - 0.5) * 9.4;
      const y = 0.5 + Math.pow(r(), 0.7) * 2.5;
      const z = R.zf + 0.3 + r() * 4.6;
      p.set([x, y, z], i * 3);
      d.set([r(), 0.1 + Math.pow(r(), 2.2) * 0.6, 0.004 + r() * 0.008, r()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aData', new THREE.BufferAttribute(d, 4));
    const dust = new THREE.Points(g, dustMat);
    dust.frustumCulled = false;
    dust.renderOrder = 6;
    root.add(dust);
    dustMat.uniforms.uPower.value = 1;
  }

  function update({ time, camera, viewH }) {
    shaftU.uTime.value = time;
    hazeU.uTime.value = time;
    const du = dustMat.uniforms;
    du.uTime.value = time * 0.35; // slower drift: the bokeh shader is tuned for an arena
    du.uScale.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    du.uFocus.value = 4.2; // focus on the glass: motes near you go soft and wide
    du.uAperture.value = 9 * (viewH / 1000);
  }

  return { root, update };
}
