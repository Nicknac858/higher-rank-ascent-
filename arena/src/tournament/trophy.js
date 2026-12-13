// The Higher Rank trophy: the Reactor. A crystal core in the shape of the Higher Rank mark (two
// chevrons) floats above a dark turned plinth, held in three silver rings at different tilts. Each ring
// carries a light channel with a comet running round it, and lightning jumps from the rings to the
// core (the stage's sparks module draws it). Always moving: the core turns and breathes, the rings
// precess. Drop in: the rings spin up and fold flat into one halo round the core, then drift back.
// Made the way a silversmith would: polished silver rings, rolled edges on the crystal, one turned
// plinth with soft fillets, a brushed metal foot, black lacquer and light rings in its grooves.
import * as THREE from 'three';
import { DIM, merge } from '../arena.js';
import { DISPLAY } from '../textures.js';

const PED_TOP = DIM.stageH + 0.32;
const SCALE = 1.26;
// The core: the Higher Rank mark as a crystal, two thick chevrons cut with rounded (bevelled) edges.
// Local space: centred on x/z, bottom at y = 0, top at CORE_H.
const CORE = { w: 0.56, rise: 0.44, thick: 0.27, step: 0.5, depth: 0.3 };
const CORE_H = CORE.rise + CORE.thick + CORE.step;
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
  const g = new THREE.ExtrudeGeometry([shape(CORE_H), shape(CORE_H - step)], {
    depth, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: fine ? 3 : 1, curveSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  return g.toNonIndexed();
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

// a soft hot glow at the heart of the core
function heartTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,243,214,1)');
  r.addColorStop(0.25, 'rgba(255,181,71,0.75)');
  r.addColorStop(0.6, 'rgba(255,43,214,0.25)');
  r.addColorStop(1, 'rgba(157,0,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The stone's shader, one pass: no render target, no transmission buffer (kind to built-in graphics).
// Everything is worked out in the stone's own space; uCam is the camera there, uRot turns a direction
// back into the arena so reflections stay put while the stone turns.
function gemMaterial(accent) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(accent) },
      uTime: { value: 0 },
      uIgnite: { value: 0 },
      uSurge: { value: 0 },
      uCam: { value: new THREE.Vector3(0, 1, 5) },
      uRot: { value: new THREE.Matrix3() },
      uSpan: { value: 2.85 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main(){
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uCam;
      uniform mat3 uRot;
      uniform float uTime, uIgnite, uSurge, uSpan;
      varying vec3 vLocal;
      // a stand-in for the arena around the trophy: dark bowl, the light ring of the rig overhead,
      // a few hot spots and the coloured band of screens on the horizon
      vec3 env(vec3 d){
        float up = d.y;
        vec3 c = mix(vec3(0.006, 0.004, 0.018), vec3(0.035, 0.025, 0.08), smoothstep(-0.3, 0.7, up));
        c += vec3(0.75, 0.7, 1.0) * pow(clamp(1.0 - abs(up - 0.72) * 7.0, 0.0, 1.0), 3.0) * 1.5;
        c += vec3(1.0, 0.95, 1.0) * pow(clamp(dot(d, normalize(vec3(0.5, 0.7, 0.6))), 0.0, 1.0), 60.0) * 5.0;
        c += vec3(0.6, 0.75, 1.0) * pow(clamp(dot(d, normalize(vec3(-0.7, 0.35, 0.5))), 0.0, 1.0), 40.0) * 2.6;
        c += vec3(1.0, 0.4, 0.9) * pow(clamp(dot(d, normalize(vec3(0.2, 0.25, -0.9))), 0.0, 1.0), 30.0) * 2.2;
        float az = atan(d.z, d.x);
        c += mix(vec3(0.15, 0.35, 1.0), vec3(1.0, 0.2, 0.8), 0.5 + 0.5 * sin(az * 3.0)) * pow(clamp(1.0 - abs(up - 0.08) * 9.0, 0.0, 1.0), 2.0) * 0.8;
        return c;
      }
      // the back facet a ray meets inside the stone: its direction snapped to 12 sides and 5 tiers
      vec3 facet(vec3 d){
        float a = atan(d.z, d.x);
        float sector = 6.2831853 / 12.0;
        float ac = (floor(a / sector) + 0.5) * sector;
        float b = floor(clamp(d.y, -0.999, 0.999) * 2.5 + 0.5) / 2.5;
        float h = sqrt(max(0.0, 1.0 - b * b));
        return normalize(vec3(cos(ac) * h, b, sin(ac) * h));
      }
      // in through the front face, off one or two back facets, out again
      vec3 through(vec3 I, vec3 n, float ior){
        vec3 r = refract(I, n, 1.0 / ior);
        if (dot(r, r) < 1e-4) return reflect(I, n);
        r = normalize(r);
        vec3 nb = facet(r);
        vec3 o = refract(r, -nb, ior);
        if (dot(o, o) < 1e-4) {
          r = reflect(r, nb);
          nb = facet(r);
          o = refract(r, -nb, ior);
          if (dot(o, o) < 1e-4) o = reflect(r, nb);
        }
        return normalize(o);
      }
      vec3 stoneColour(float h){
        vec3 deep = vec3(0.025, 0.0, 0.08);
        vec3 magenta = vec3(1.0, 0.2, 0.8);
        vec3 lilac = vec3(0.92, 0.78, 1.0);
        if (h < 0.45) return mix(deep, uColor, h / 0.45);
        if (h < 0.82) return mix(uColor, magenta, (h - 0.45) / 0.37);
        return mix(magenta, lilac, (h - 0.82) / 0.18);
      }
      void main(){
        vec3 n = cross(dFdx(vLocal), dFdy(vLocal));
        n = dot(n, n) > 1e-12 ? normalize(n) : vec3(0.0, 0.0, 1.0);
        vec3 v = normalize(uCam - vLocal);
        if (dot(n, v) < 0.0) n = -n;
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fres = 0.04 + 0.96 * pow(clamp(1.0 - ndv, 0.0, 1.0), 5.0);
        // each colour bends a little differently: that spread is the fire at the facet edges
        vec3 inner;
        inner.r = env(normalize(uRot * through(-v, n, 2.30))).r;
        inner.g = env(normalize(uRot * through(-v, n, 2.42))).g;
        inner.b = env(normalize(uRot * through(-v, n, 2.56))).b;
        float h = clamp(vLocal.y / uSpan, 0.0, 1.0);
        vec3 body = stoneColour(h);
        float edge = pow(clamp(1.0 - ndv, 0.0, 1.0), 1.5);
        // light seen through the stone takes on its colour; only the thin edges let some white through
        vec3 stone = inner * mix(body * 2.0, vec3(1.0), 0.06 + 0.18 * edge);
        // light rising slowly through the stone
        float band = (mod(uTime * 0.4, 1.6) - 0.3) * uSpan;
        float rise = exp(-pow((vLocal.y - band) / (0.18 * uSpan), 2.0));
        vec3 glow = body * (0.22 + 1.0 * rise + 2.0 * uSurge) * uIgnite;
        vec3 r = normalize(uRot * reflect(-v, n));
        vec3 refl = env(r) * fres;
        // the glints that catch the rig lights as the stone turns
        float s1 = pow(clamp(dot(r, normalize(vec3(0.5, 0.7, 0.6))), 0.0, 1.0), 30.0);
        float s2 = pow(clamp(dot(r, normalize(vec3(-0.7, 0.2, 0.5))), 0.0, 1.0), 18.0);
        vec3 glint = vec3(0.88, 0.8, 1.0) * (s1 * 2.4 + s2 * 0.7) * (0.25 + 0.75 * uIgnite);
        vec3 col = stone * (0.3 + 0.7 * uIgnite) + glow + refl * 1.2 + glint;
        gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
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

// The plinth's turned profile (radius, height), smoothed: rolled foot, shelf with a groove light,
// a drum the name collar wraps, a second shelf, then a coved neck up to a small lip.
const FOOT = [[0.9, 0.0], [0.972, 0.022], [0.986, 0.08], [0.962, 0.168], [0.9, 0.204], [0.8, 0.214], [0.735, 0.232]];
const BODY = [[0.735, 0.232], [0.708, 0.27], [0.705, 0.39], [0.708, 0.51], [0.682, 0.545], [0.57, 0.558], [0.45, 0.584], [0.36, 0.64], [0.262, 0.76], [0.2, 0.875], [0.206, 0.93], [0.17, 0.956], [0.0, 0.962]];
function turned(points, samples, segments) {
  const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const pts = curve.getPoints(samples).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(pts, segments);
}

export function buildTrophy({ accent, accentCss, detail = 1 }) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // everything that rises out of the pedestal
  root.add(body);
  const accentCol = new THREE.Color(accent);
  const fine = detail > 0;

  // brushed metal foot, black lacquer above, polished silver rings
  const forged = new THREE.MeshPhysicalMaterial({ color: 0x2a2240, metalness: 1.0, roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 1.8 });
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x120c1e, metalness: 0.25, roughness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.5 });
  const silver = fine
    ? new THREE.MeshPhysicalMaterial({ color: 0xdcd4f2, metalness: 1.0, roughness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.12, iridescence: 0.55, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 440], envMapIntensity: 2.3, emissive: accentCol, emissiveIntensity: 0 })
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
  const CENTRE = 1.62; // height of the core's middle above the plinth base (before SCALE)
  const head = new THREE.Group();
  head.position.y = CENTRE;
  body.add(head);
  const gemMat = gemMaterial(accent);
  gemMat.uniforms.uSpan.value = CORE_H;
  const crystal = new THREE.Mesh(chevronCore(fine), gemMat);
  crystal.position.y = -CORE_H / 2;
  head.add(crystal);
  const _m4 = new THREE.Matrix4();
  crystal.onBeforeRender = (renderer, scene, camera) => {
    // the camera in the stone's own space, and the turn from there back to the arena
    gemMat.uniforms.uCam.value.copy(camera.position);
    crystal.worldToLocal(gemMat.uniforms.uCam.value);
    _m4.extractRotation(crystal.matrixWorld);
    gemMat.uniforms.uRot.value.setFromMatrix4(_m4);
  };
  const heart = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTexture(), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 }));
  heart.scale.setScalar(1.15);
  body.add(heart);
  heart.position.y = CENTRE;

  // three silver rings round the core, each tilted its own way and slowly precessing; a light
  // channel runs along the outside of each with a comet going round it
  const RINGS = [
    { r: 1.02, tilt: 1.18, turn: 0.0, speed: 0.34, comet: 0.55 },
    { r: 0.93, tilt: -0.62, turn: 2.1, speed: -0.27, comet: -0.7 },
    { r: 0.84, tilt: 0.3, turn: 4.2, speed: 0.21, comet: 0.85 },
  ];
  const HALO = 0.98; // the radius they all fold to on the Drop in
  const rings = RINGS.map((d) => {
    const spin = new THREE.Group(); // turns about the vertical: the precession
    const tilt = new THREE.Group(); // leans the ring off the flat
    spin.position.y = CENTRE;
    spin.add(tilt);
    body.add(spin);
    const flat = new THREE.Group(); // the ring itself, lying flat when tilt = 0
    flat.rotation.x = Math.PI / 2;
    tilt.add(flat);
    const tubular = fine ? 160 : 72;
    const metal = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, fine ? 14 : 8, tubular), silver);
    const lightMat = ringLightMaterial(accent);
    const channel = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.011, 6, tubular), lightMat);
    flat.add(metal, channel);
    return { d, spin, tilt, flat, metal, channel, lightMat, head: Math.random(), turn: d.turn };
  });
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

  return {
    root,
    top: new THREE.Vector3(0, PED_TOP + 3.57 * SCALE, 0),
    pulse(time) { shockAt = time; },
    // where the lightning jumps: a point on one of the rings and (optionally) a point in the core
    sample(onRing, inCore) {
      const r = rings[(Math.random() * rings.length) | 0];
      const a = Math.random() * Math.PI * 2;
      onRing.set(Math.cos(a) * 1.03, Math.sin(a) * 1.03, 0);
      r.flat.localToWorld(onRing);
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
    },
    update({ time, dt, rise, ignite, surge, motion }) {
      const k = 1 - Math.pow(1 - rise, 3);
      body.visible = rise > 0.001;
      body.position.y = PED_TOP - (1 - k) * (3.6 * SCALE);
      body.scale.setScalar(SCALE);
      spin += dt * motion * (0.24 + 3.2 * surge + 2.0 * (1 - k) * (rise > 0 ? 1 : 0));
      head.rotation.y = motion ? spin : 0.38;
      // the core breathes; on the Drop in the rings spin up and fold flat into one halo
      head.position.y = CENTRE + (motion ? Math.sin(time * 1.3) * 0.035 : 0);
      const fold = surge * surge * (3 - 2 * surge);
      rings.forEach((r, i) => {
        r.turn += dt * motion * r.d.speed * (1 + 5 * surge);
        r.spin.rotation.y = motion ? r.turn : r.d.turn;
        r.tilt.rotation.x = r.d.tilt * (1 - fold);
        const rad = r.d.r + (HALO + (i - 1) * 0.035 - r.d.r) * fold;
        r.flat.scale.setScalar(rad);
        r.spin.position.y = CENTRE + (i - 1) * 0.03 * fold;
        r.head = (r.head + dt * motion * r.d.comet * (1 + 3 * surge) + 1) % 1;
        r.lightMat.uniforms.uHead.value = r.head;
        r.lightMat.uniforms.uPower.value = 0.25 + 1.4 * ignite + 1.6 * surge;
      });
      heart.material.opacity = Math.min(1, 0.55 * ignite + 0.5 * surge) * (motion ? 0.85 + 0.15 * Math.sin(time * 4.1) : 0.9);
      heart.position.y = head.position.y;
      gemMat.uniforms.uTime.value = time * motion;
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
