// What makes the tournament stage read as a real place: worn surfaces, the light calculated in
// Blender (tools/bake), a wet-black stage deck that mirrors what stands on it, and lights that
// throw shadows. Everything here is live 3D; nothing is a picture of a scene.
import * as THREE from 'three';
import lightText from './baked/station-light.b64.txt?raw'; // carried inside the script: no extra download to wait for
import lightMap from './baked/station-light.json';

// ---------- worn surfaces ----------
// one tiling texture: R = smudges and cloudy wear, G = hairline scratches, B = fine grain
let wearTex = null;
export function wearTexture() {
  if (wearTex) return wearTex;
  const N = 512;
  let seed = 90211;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  g.lineCap = 'round';
  for (let k = 0; k < 420; k++) {
    // hairlines: mostly short and faint, a few long ones, each slightly curved
    const x = rnd() * N, y = rnd() * N, a = rnd() * 6.283, l = k % 14 ? 8 + rnd() * 46 : 90 + rnd() * 160, b = (rnd() - 0.5) * 0.25;
    g.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * rnd() * 0.75})`;
    g.lineWidth = 0.5 + rnd() * 0.7;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + Math.cos(a + b) * l * 0.5, y + oy + Math.sin(a + b) * l * 0.5, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
      g.stroke();
    }
  }
  const img = g.getImageData(0, 0, N, N);
  const cloud = new Float32Array(N * N);
  let amp = 0.5;
  for (const f of [4, 8, 16, 32, 64, 128]) {
    const lat = new Float32Array(f * f).map(rnd);
    for (let y = 0; y < N; y++) {
      const v = (y / N) * f, y0 = Math.floor(v), ty = v - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < N; x++) {
        const u = (x / N) * f, x0 = Math.floor(u), tx = u - x0, sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % f, y1 = (y0 + 1) % f;
        cloud[y * N + x] += amp * ((lat[y0 * f + x0] * (1 - sx) + lat[y0 * f + x1] * sx) * (1 - sy) + (lat[y1 * f + x0] * (1 - sx) + lat[y1 * f + x1] * sx) * sy);
      }
    }
    amp *= 0.55;
  }
  for (let i = 0; i < N * N; i++) {
    const s = img.data[i * 4];
    img.data[i * 4] = Math.max(0, Math.min(255, (cloud[i] - 0.28) * 440 - 10));
    img.data[i * 4 + 1] = s;
    img.data[i * 4 + 2] = rnd() * 255;
    img.data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(new Uint8Array(img.data.buffer.slice(0)), N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  wearTex = t;
  return t;
}

// Gives a material wear and (with `light`) the calculated light in the aLight vertex attribute.
//   scale: texture repeats per metre; smudge / scratch: how much gloss varies; dust: grey film on upward faces
export function worn(mat, { scale = 1.6, smudge = 0.35, scratch = 0.3, dust = 0.0, tint = 0.25, light = true, local = false } = {}) {
  const prev = mat.onBeforeCompile;
  const id = [scale, smudge, scratch, dust, tint, light, local].join(',');
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    shader.uniforms.uWear = { value: wearTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWearP; varying vec3 vWearN;${light ? '\nattribute float aLight; varying float vLight;' : ''}`)
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        {
          vec4 wP = vec4(transformed, 1.0); vec3 wN = objectNormal;
          #ifdef USE_INSTANCING
            wP = instanceMatrix * wP; wN = mat3(instanceMatrix) * wN;
          #endif
          ${local ? '' : 'wP = modelMatrix * wP; wN = mat3(modelMatrix) * wN;'}
          vWearP = wP.xyz; vWearN = wN;
          ${light ? 'vLight = aLight;' : ''}
        }`);
    const f = (v) => v.toFixed(3);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D uWear; varying vec3 vWearP; varying vec3 vWearN; ${light ? 'varying float vLight;' : ''}
        vec3 wearW, wearA;
        vec3 wearAt(float s){
          return texture2D(uWear, vWearP.zy * s).rgb * wearW.x + texture2D(uWear, vWearP.xz * s + 0.37).rgb * wearW.y + texture2D(uWear, vWearP.xy * s + 0.71).rgb * wearW.z;
        }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        wearW = pow(abs(normalize(vWearN)), vec3(4.0)); wearW /= wearW.x + wearW.y + wearW.z;
        wearA = wearAt(${f(scale)});
        wearA.r = mix(wearA.r, wearAt(${f(scale * 0.31)}).r, 0.5);
        diffuseColor.rgb *= 1.0 + (wearA.r - 0.5) * ${f(tint)};
        diffuseColor.rgb += ${f(dust)} * vec3(0.05, 0.052, 0.06) * smoothstep(0.35, 0.95, normalize(vWearN).y) * (0.3 + wearA.r) * (0.7 + 0.6 * wearA.b);
        diffuseColor.rgb += vec3(0.05) * wearA.g * ${f(scratch * 0.5)};`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (1.0 + (wearA.r - 0.45) * ${f(smudge * 2)}) + wearA.g * ${f(scratch * 0.45)} + (wearA.b - 0.5) * 0.05, 0.03, 1.0);`);
    if (light) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', /* glsl */ `#include <aomap_fragment>
        {
          // light that has to find its way in: full in the open, little under the desk and between cushions
          float reach = 0.06 + 0.94 * smoothstep(0.0, 0.85, vLight);
          reflectedLight.indirectDiffuse *= reach;
          reflectedLight.indirectSpecular *= mix(reach, 1.0, 0.12);
          reflectedLight.directDiffuse *= mix(reach, 1.0, 0.35);
          reflectedLight.directSpecular *= mix(reach, 1.0, 0.25);
        }`);
    }
  };
  mat.customProgramCacheKey = () => `worn:${id}:${mat.type}:${prev ? 'p' : ''}`;
  return mat;
}

// ---------- the light Blender calculated ----------
let lightData = null;
export async function loadStationLight() {
  lightData = Uint8Array.from(atob(lightText), (c) => c.charCodeAt(0));
}
// attach it to a piece's geometries ({ leather, metal, ... }); without the file everything counts as open
export function applyLight(piece, detail, geos) {
  let off = 0;
  const found = {};
  for (const m of lightMap) {
    if (m.piece === piece && m.detail === detail) found[m.key] = [off, m.verts];
    off += m.verts;
  }
  for (const [key, g] of Object.entries(geos)) {
    const n = g.attributes.position.count;
    const hit = found[key];
    const ok = lightData && hit && hit[1] === n && lightData.length === off;
    if (lightData && !ok) console.warn(`station light out of date for ${piece}/${key}: run tools/bake`);
    g.setAttribute('aLight', new THREE.BufferAttribute(ok ? lightData.slice(hit[0], hit[0] + n) : new Uint8Array(n).fill(200), 1, true));
  }
  return geos;
}

// ---------- the stage deck ----------
// Black lacquered deck panels: a live mirror of the desks, trophy and lights, drawn out into long
// streaks where the lacquer is worn, with seams between the panels and real shadows falling on it.
export function deckMaterial({ taps = 9 } = {}) {
  const u = { tRefl: { value: null }, tReflBlur: { value: null }, uTexMatrix: { value: new THREE.Matrix4() }, uWear: { value: null }, uMirror: { value: 1 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0x060709, roughness: 0.5, metalness: 0, envMapIntensity: 0.06 });
  mat.onBeforeCompile = (shader) => {
    u.uWear.value = wearTexture();
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uTexMatrix; varying vec4 vMir; varying vec3 vDeck;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMir = uTexMatrix * vec4(position, 1.0); vDeck = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D tRefl, tReflBlur, uWear; uniform float uMirror; varying vec4 vMir; varying vec3 vDeck;
        float deckSeam, deckWorn; vec3 deckFine;`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          vec2 p = vDeck.xz;
          vec3 big = texture2D(uWear, p * 0.085).rgb;
          vec3 mid = texture2D(uWear, p * 0.37 + 0.4).rgb;
          deckFine = texture2D(uWear, p * 1.7).rgb;
          deckWorn = clamp(big.r * 0.65 + mid.r * 0.5 - 0.12, 0.0, 1.0);
          // 2.44 x 1.22 m deck panels, laid staggered, each a touch different from the next
          vec2 cell = vec2(p.x / 2.44 + 0.5 * mod(floor(p.y / 1.22), 2.0), p.y / 1.22);
          vec2 q = abs(fract(cell) - 0.5) * vec2(2.44, 1.22);
          float d = min(1.22 - q.x, 0.61 - q.y);
          float px = max(fwidth(d), 1e-4);
          deckSeam = 1.0 - smoothstep(0.002, 0.004 + px, d);
          deckSeam *= clamp(0.012 / px, 0.0, 1.0);
          float id = fract(sin(dot(floor(cell), vec2(12.98, 78.23))) * 43758.5);
          diffuseColor.rgb *= (0.8 + 0.4 * id) * (0.7 + 0.8 * deckWorn) * (1.0 - 0.75 * deckSeam);
          diffuseColor.rgb += vec3(0.02) * deckFine.g;
          deckWorn = clamp(deckWorn + (id - 0.5) * 0.22, 0.0, 1.0);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(0.3 + 0.35 * deckWorn + 0.2 * deckFine.g, 0.05, 1.0);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        {
          vec2 uv = vMir.xy / vMir.w;
          vec3 V = normalize(cameraPosition - vDeck);
          float ndv = clamp(V.y, 0.0, 1.0);
          float fres = 0.045 + 0.955 * pow(1.0 - ndv, 5.0);
          // the lacquer is never quite flat: slow ripples bend the image, mostly up and down
          vec2 rip = vec2(texture2D(uWear, vDeck.xz * 0.55).r, texture2D(uWear, vDeck.xz * 0.55 + 0.31).r) - 0.5;
          uv += rip * vec2(0.006, 0.02);
          float len = mix(0.012, 0.11, deckWorn);
          vec3 acc = vec3(0.0); float wsum = 0.0;
          float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
          jit *= 0.45;
          for (int i = 0; i < ${taps}; i++) {
            float k = (float(i) + jit) / float(${taps - 1}) * 2.0 - 1.0;
            float w = exp(-k * k * 2.2);
            vec2 o = vec2(k * len * 0.05, k * len);
            acc += min(mix(texture2D(tRefl, uv + o).rgb, texture2D(tReflBlur, uv + o).rgb, 0.25 + 0.6 * deckWorn), vec3(3.0)) * w;
            wsum += w;
          }
          acc /= wsum;
          float k = mix(0.5, 1.0, fres) * (1.0 - 0.4 * deckWorn) * (1.0 - 0.8 * deckSeam) * (0.9 + 0.2 * deckFine.b);
          totalEmissiveRadiance += acc * k * uMirror;
        }`);
  };
  mat.customProgramCacheKey = () => `deck-${taps}`;
  mat.userData.u = u;
  return mat;
}

// ---------- show lighting with shadows ----------
// A cool white key from the house-left truss and a blue back light from the far side. The key throws
// real shadows on every device; the back light joins it on strong graphics cards.
export function showLights(scene, { strong, mobile }) {
  const spot = (hex, x, y, z, angle, pen, size) => {
    const l = new THREE.SpotLight(hex, 0, 0, angle, pen, 2);
    l.position.set(x, y, z);
    l.target.position.set(0, 0.9, 0);
    if (size) {
      l.castShadow = true;
      l.shadow.mapSize.set(size, size);
      l.shadow.camera.near = 6;
      l.shadow.camera.far = 30;
      // a coarser shadow map needs a bigger step off the surface, or curved leather speckles (seen on a phone)
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.012 * Math.max(1, 4096 / size);
      l.shadow.radius = 3;
    }
    scene.add(l, l.target);
    return l;
  };
  const key = spot(0xf2f4ff, -7.5, 13.5, 7.5, 0.56, 0.75, strong ? 4096 : mobile ? 1024 : 2048);
  const back = spot(0x4f7dff, 8.5, 12.5, -9.5, 0.6, 0.8, strong ? 2048 : 0);
  return { key, back };
}
