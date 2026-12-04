// The Higher Rank trophy. An original design grown from the Higher Rank mark: three stacked
// chevron collars, each showing an upward V on all four sides, climbing a faceted ultraviolet
// crystal on a dark forged plinth.
import * as THREE from 'three';
import { DIM, merge } from '../arena.js';
import { NOISE } from '../glsl.js';
import { DISPLAY } from '../textures.js';

const PED_TOP = DIM.stageH + 0.32;
const SCALE = 1.26;

// A square band whose edges rise to a point in the middle of every face.
function chevronBand(a, rise, thick, depth) {
  const path = [];
  for (let k = 0; k < 8; k++) {
    const th = (k / 8) * Math.PI * 2;
    const peak = k % 2 === 0;
    const r = peak ? 1 : Math.SQRT2;
    path.push({ x: Math.sin(th) * r, z: Math.cos(th) * r, y: peak ? rise : 0 });
  }
  const corner = (p, outer, top) => {
    const s = outer ? a + depth : a;
    return [p.x * s, p.y + (top ? thick : 0), p.z * s];
  };
  const pos = [];
  const quad = (p0, p1, p2, p3) => pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  for (let k = 0; k < 8; k++) {
    const p = path[k];
    const n = path[(k + 1) % 8];
    quad(corner(p, true, false), corner(n, true, false), corner(n, true, true), corner(p, true, true)); // outside
    quad(corner(n, false, false), corner(p, false, false), corner(p, false, true), corner(n, false, true)); // inside
    quad(corner(p, true, true), corner(n, true, true), corner(n, false, true), corner(p, false, true)); // top
    quad(corner(p, false, false), corner(n, false, false), corner(n, true, false), corner(p, true, false)); // underside
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Six-sided spire: a short point below, a long point above.
function spire() {
  const rings = [[0.0, 0.0], [0.62, 0.17], [1.75, 0.3], [2.25, 0.25], [2.85, 0.0]];
  const pos = [];
  const N = 6;
  const v = (i, k) => {
    const [y, r] = rings[i];
    const th = (k / N) * Math.PI * 2 + (i === 2 ? Math.PI / N * 0.35 : 0);
    return [Math.sin(th) * r, y, Math.cos(th) * r];
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < N; k++) {
      pos.push(...v(i, k), ...v(i, k + 1), ...v(i + 1, k + 1), ...v(i, k), ...v(i + 1, k + 1), ...v(i + 1, k));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function crystalMaterial(accent) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(accent) },
      uTime: { value: 0 },
      uIgnite: { value: 0 },
      uSurge: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vLocal;
      void main(){
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime, uIgnite, uSurge;
      varying vec3 vWorld;
      varying vec3 vLocal;
      ${NOISE}
      void main(){
        vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        vec3 v = normalize(cameraPosition - vWorld);
        if (dot(n, v) < 0.0) n = -n;
        float fres = pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 2.0);
        vec3 r = reflect(-v, n);
        float s1 = pow(max(dot(r, normalize(vec3(0.5, 0.7, 0.6))), 0.0), 30.0);
        float s2 = pow(max(dot(r, normalize(vec3(-0.7, 0.2, 0.5))), 0.0), 18.0);
        float facet = 0.35 + 0.65 * abs(dot(n, normalize(vec3(0.7, 0.25, 0.45))));
        // light climbing inside the stone
        float climb = pow(0.5 + 0.5 * sin(vLocal.y * 5.2 - uTime * (2.2 + 5.0 * uSurge)), 6.0);
        float veins = pow(vnoise3(vLocal * 6.0 + vec3(0.0, -uTime * 0.8, 0.0)), 3.0);
        vec3 deep = uColor * 0.16 * facet;
        vec3 glow = uColor * (0.35 * facet + 1.5 * fres + 1.2 * climb + 2.0 * veins + 2.5 * uSurge);
        vec3 col = deep + glow * uIgnite
                 + vec3(0.85, 0.78, 1.0) * (s1 * 2.6 + s2 * 0.8) * (0.25 + 0.75 * uIgnite)
                 + vec3(1.0, 0.9, 1.0) * climb * fres * uIgnite * 1.4;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// An expanding ring of light across the stage floor.
function shockMaterial(accent) {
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
function nameplate() {
  const W = 2048, H = 260;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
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
  const tg = g.createLinearGradient(0, H / 2 - 50, 0, H / 2 + 50);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(1, '#dcc4ff');
  g.fillStyle = tg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const room = W - 2 * 400;
  let size = 118;
  g.font = `800 ${size}px ${DISPLAY}`;
  size = Math.floor(size * Math.min(1, room / g.measureText('HIGHER RANK').width));
  g.font = `800 ${size}px ${DISPLAY}`;
  const tw = g.measureText('HIGHER RANK').width;
  chev(W / 2 - tw / 2 - 170, false);
  chev(W / 2 + tw / 2 + 40, true);
  g.lineJoin = 'round';
  g.lineWidth = 7;
  g.strokeStyle = '#0b0418';
  g.strokeText('HIGHER RANK', W / 2, H / 2 + 6);
  g.fillText('HIGHER RANK', W / 2, H / 2 + 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

const _p = new THREE.Vector3();

export function buildTrophy({ accent, accentCss }) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // everything that rises out of the pedestal
  root.add(body);
  const accentCol = new THREE.Color(accent);

  const forged = new THREE.MeshPhysicalMaterial({ color: 0x241a36, metalness: 1.0, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 2.0 });
  const chrome = new THREE.MeshPhysicalMaterial({ color: 0xbfa2ee, metalness: 1.0, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.28, envMapIntensity: 2.6, emissive: accentCol, emissiveIntensity: 0, flatShading: true });
  const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0), toneMapped: false });

  // plinth: two eight-sided steps and a neck, with light in the seams
  const step = (r0, r1, h, y, seg = 8) => new THREE.CylinderGeometry(r1, r0, h, seg, 1, false, Math.PI / seg).translate(0, y + h / 2, 0);
  body.add(new THREE.Mesh(merge([step(0.98, 0.92, 0.2, 0), step(0.7, 0.7, 0.3, 0.24), step(0.4, 0.17, 0.36, 0.58)]).toNonIndexed(), forged));
  forged.flatShading = true;
  body.add(new THREE.Mesh(merge([step(0.84, 0.84, 0.04, 0.2), step(0.52, 0.52, 0.04, 0.54), step(0.2, 0.2, 0.03, 0.94)]), trim));
  // the name collar: a smooth ring just outside the middle step's corners, the name three times round
  // (one centred on the front at rest). Kept under the bloom threshold so the letters stay crisp.
  const band = new THREE.CylinderGeometry(0.712, 0.712, 0.17, 96, 1, true, -Math.PI, 2 * Math.PI);
  const bandMap = nameplate();
  bandMap.wrapS = THREE.RepeatWrapping;
  bandMap.repeat.x = 3;
  const plate = new THREE.Mesh(band, new THREE.MeshBasicMaterial({ map: bandMap, color: new THREE.Color(0.66, 0.66, 0.66), toneMapped: false }));
  plate.position.y = 0.39;
  body.add(plate);

  // the turning head: crystal and chevrons
  const head = new THREE.Group();
  body.add(head);
  const crystalMat = crystalMaterial(accent);
  const crystal = new THREE.Mesh(spire(), crystalMat);
  crystal.position.y = 0.72;
  head.add(crystal);
  // widening as they climb, so the silhouette reads as a trophy cup
  const collars = [[0.38, 0.98], [0.48, 1.42], [0.6, 1.86]].map(([a, y]) => {
    const g = new THREE.Group();
    g.position.y = y;
    g.add(new THREE.Mesh(chevronBand(a, 0.36, 0.17, 0.1), chrome));
    const edge = chevronBand(a + 0.092, 0.36, 0.022, 0.016);
    const lo = new THREE.Mesh(edge, trim);
    const hi = new THREE.Mesh(edge, trim);
    hi.position.y = 0.155;
    g.add(lo, hi);
    head.add(g);
    return g;
  });

  const keyLight = new THREE.PointLight(0xe9ddff, 0, 9, 1.4);
  keyLight.position.set(2.4, 3.8, 2.8);
  const underLight = new THREE.PointLight(accent, 0, 7, 1.4);
  underLight.position.set(-1.4, 0.9, 1.4);
  root.add(keyLight, underLight);

  const shock = new THREE.Mesh(new THREE.CircleGeometry(DIM.stageR, 128), shockMaterial(accent));
  shock.rotation.x = -Math.PI / 2;
  shock.position.y = DIM.stageH + 0.012;
  shock.visible = false;
  shock.renderOrder = 2;
  root.add(shock);

  let shockAt = -10;
  let spin = 0.0;

  return {
    root,
    top: new THREE.Vector3(0, PED_TOP + 3.57 * SCALE, 0),
    pulse(time) { shockAt = time; },
    // rise: 0 hidden in the pedestal, 1 standing. ignite: the stone lights. surge: the drop-in burst.
    // turn the collar so the nearest of its three names faces the camera
    faceName(camera, dt, motion) {
      plate.getWorldPosition(_p);
      const az = Math.atan2(camera.position.x - _p.x, camera.position.z - _p.z) - root.rotation.y - body.rotation.y;
      const step = (2 * Math.PI) / 3;
      let d = az - plate.rotation.y;
      d -= Math.round(d / step) * step;
      plate.rotation.y += motion ? d * Math.min(1, dt * 3) : d;
    },
    update({ time, dt, rise, ignite, surge, motion }) {
      const k = 1 - Math.pow(1 - rise, 3);
      body.visible = rise > 0.001;
      body.position.y = PED_TOP - (1 - k) * (3.6 * SCALE);
      body.scale.setScalar(SCALE);
      spin += dt * motion * (0.24 + 3.2 * surge + 2.0 * (1 - k) * (rise > 0 ? 1 : 0));
      head.rotation.y = motion ? spin : 0.38;
      collars.forEach((c, i) => {
        // the chevrons lift apart on a surge, bottom first
        c.position.y = [0.98, 1.42, 1.86][i] + surge * 0.14 * i + (motion ? Math.sin(time * 1.1 - i * 0.9) * 0.012 : 0);
      });
      crystalMat.uniforms.uTime.value = time * motion;
      crystalMat.uniforms.uIgnite.value = ignite;
      crystalMat.uniforms.uSurge.value = surge;
      trim.color.copy(accentCol).multiplyScalar(0.25 + 3.4 * ignite + 5 * surge);
      chrome.emissiveIntensity = 0.05 * ignite + 0.35 * surge;
      keyLight.intensity = 20 * rise;
      underLight.intensity = 10 * ignite + 22 * surge;
      const s = (time - shockAt) / 1.5;
      shock.visible = s >= 0 && s < 1 && !!motion;
      shock.material.uniforms.uK.value = Math.min(1, Math.max(0, s));
    },
  };
}
