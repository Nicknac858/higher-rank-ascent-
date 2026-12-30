// Ten duo stations around the centre of the stage: desk, two chairs, two monitors, and a lit
// slot drawn into the stage floor. Each station powers up and highlights on its own.
// v4: no two stations are alike. Chairs are left where somebody pushed them, desks sit a degree or
// two off, bottles and cans stand where they were put down, and surfaces are worn.
import * as THREE from 'three';
import { DIM, merge } from '../arena.js';
import { leatherGrain, TEAM_KITS, TEAM_KEYCAPS, KEYBOARD, keyLegends } from '../gear/esports.js';
import { SEATS, DESK_Y, chairGeos, chairPiping, deskGeos, deskLit, propGeos } from './station-geo.js';
import { worn, applyLight } from './real.js';
import floorChairUrl from './baked/floor-chair.png';
import floorDeskUrl from './baked/floor-desk.png';
import { stripMaterial, fogUniforms } from '../materials.js';
import { makeKeyboardTexture, drawChevrons, DISPLAY } from '../textures.js';
import { screenMaterial } from './screens.js';
import { TEAMS, TEAM_ANGLE } from './teams.js';

export const DESK_R = 5.2;
const TOWERS = [[-0.1, 0.03], [0.71, -0.05]]; // where station-geo.js stands the two machines
const CHAIR_Z = 1.0;

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function plateTexture(team, accent) {
  return canvasTexture(256, 128, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 96px ${DISPLAY}`;
    g.fillText(String(team.id).padStart(2, '0'), W / 2, H / 2 + 4);
    g.fillStyle = accent;
    g.fillRect(18, H - 14, W - 36, 8);
  });
}

// A slot on the stage floor: a rounded outline with lit corners that draws itself on.
function slotMaterial(accentColor) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(accentColor) },
      uSize: { value: new THREE.Vector2(2.35, 2.55) },
      uDraw: { value: 0 },
      uPower: { value: 0 },
      uHot: { value: 0 },
      uTime: { value: 0 },
      ...fogUniforms,
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec2 uSize;
      uniform float uDraw, uPower, uHot, uTime;
      varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * uSize;
        vec2 q = abs(p) - (uSize * 0.5 - 0.12);
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.08;
        float px = max(fwidth(d), 1e-4);
        float line = 1.0 - smoothstep(0.012, 0.012 + px * 1.5, abs(d));
        float glow = exp(-abs(d) * 14.0) * 0.22;
        // the outline sweeps round the slot as it draws
        float ang = fract(atan(p.x, p.y) / 6.2831853 + 0.5);
        float on = 1.0 - smoothstep(uDraw * 1.02 - 0.02, uDraw * 1.02, ang);
        float head = exp(-abs(ang - uDraw) * 40.0) * step(0.001, uDraw) * step(uDraw, 0.999);
        // brighter corners, like a targeting bracket
        vec2 c = abs(p) / (uSize * 0.5);
        float corner = step(0.62, c.x) * step(0.62, c.y);
        float chase = 0.8 + 0.2 * sin(ang * 25.0 - uTime * 2.2);
        float inside = 1.0 - smoothstep(-px, px, d);
        float grid = max(
          1.0 - smoothstep(0.0, fwidth(p.x * 3.0) * 1.2, abs(fract(p.x * 3.0) - 0.5)),
          1.0 - smoothstep(0.0, fwidth(p.y * 3.0) * 1.2, abs(fract(p.y * 3.0) - 0.5)));
        // picked: light comes in from the outline and is gone before the middle, so the deck still reads as lacquer
        float fill = inside * (grid * 0.035 + 0.012 + uHot * 0.075 * exp(d * 7.0));
        // v4: at rest only the corner marks show, like tape on a stage; the whole slot lights up when picked
        float rest = 0.1 + 0.2 * uPower;
        float k = (line * (corner * 1.9 * rest + (0.55 + corner * 1.7) * 1.7 * uHot) * chase + glow * (0.12 + 2.0 * uHot)) * on
                + head * line * 4.0 + fill * on * (0.1 + 1.6 * uHot);
        gl_FragColor = vec4(uColor * k * 1.6, 1.0);
      }
    `,
  });
}

// how each seat was left: [sideways, pushed back, turned]. Fixed numbers, so the stage is the same on every visit.
const LEFT = [
  [[0.02, 0.05, 0.12], [0.0, 0.22, -0.5]], [[-0.03, 0.16, 0.42], [0.03, 0.02, -0.08]],
  [[0.0, 0.0, -0.1], [0.05, 0.12, -0.3]], [[-0.06, 0.26, 0.66], [0.0, 0.05, 0.1]],
  [[0.03, 0.1, 0.3], [0.05, 0.3, -0.74]], [[-0.02, 0.02, -0.06], [0.02, 0.18, -0.36]],
  [[-0.05, 0.3, 0.86], [0.04, 0.08, -0.2]], [[0.0, 0.12, 0.24], [0.0, 0.0, 0.07]],
  [[0.02, 0.03, -0.14], [0.06, 0.24, -0.6]], [[-0.04, 0.2, 0.5], [0.02, 0.11, -0.26]],
];
const SKEW = [0.012, -0.022, 0.018, -0.01, 0.026, -0.016, 0.02, -0.026, 0.009, -0.019];
// [what, x, z, turn, colour]
const PROPS = [
  [['bottle', -0.93, 0.16, 0, 0x2f7dff], ['can', 0.06, -0.12, 1.1]], [['can', 0.9, 0.05, 2.0], ['towel', -0.86, -0.2, 0.2, 0x1b1c22]],
  [['bottle', 0.9, -0.12, 0, 0xd9dde8], ['can', -0.95, 0.1, 0.4]], [['towel', 0.87, 0.02, -0.3, 0xb9bcc8], ['bottle', -0.05, -0.18, 0, 0x15161c]],
  [['can', -0.03, 0.02, 2.6], ['can', 0.05, -0.05, 0.3], ['bottle', 0.92, 0.02, 0, 0x9d00ff]], [['bottle', -0.04, -0.1, 0, 0xff2a40]],
  [['towel', -0.86, 0.06, 0.4, 0x2a2d36], ['can', 0.91, -0.06, 1.7]], [['bottle', 0.9, 0.1, 0, 0x2f7dff], ['can', 0.0, -0.16, 0.8]],
  [['can', -0.94, -0.04, 2.2], ['bottle', -0.88, -0.2, 0, 0xd9dde8]], [['bottle', 0.0, -0.14, 0, 0x22e3c7], ['towel', 0.87, -0.1, 0.15, 0x3a1560]],
];

function canTexture(accent) {
  return canvasTexture(512, 256, (g, W, H) => {
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#c9ccd6'); grd.addColorStop(0.09, '#c9ccd6'); grd.addColorStop(0.1, '#0d0e13'); grd.addColorStop(0.9, '#12101c'); grd.addColorStop(0.91, '#c9ccd6'); grd.addColorStop(1, '#c9ccd6');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    for (const x of [40, 296]) drawChevrons(g, x, 60, 110, 130, 3, accent, 0.36);
  });
}
// the front of a machine: three fans turning behind smoked glass, lit rings in the team's colour
function fanFront(kit) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(kit) }, uPower: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vV, vN; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vV = cameraPosition - w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uPower, uTime; varying vec2 vUv; varying vec3 vV, vN;
      void main(){
        vec2 p = vec2((vUv.x - 0.5) * 0.186, vUv.y * 0.405);
        float k = clamp(floor(p.y / 0.135), 0.0, 2.0); vec2 q = p - vec2(0.0, (k + 0.5) * 0.135);
        float r = length(q), a = atan(q.y, q.x), px = fwidth(r);
        float ring = smoothstep(0.0035 + px, 0.0, abs(r - 0.056)), halo = exp(-abs(r - 0.056) * 95.0);
        float blade = smoothstep(0.15, 0.75, sin(a * 7.0 + r * 60.0 - uTime * (5.0 + k)));
        float disc = smoothstep(0.054, 0.05, r) * smoothstep(0.014, 0.018, r);
        vec3 lamp = mix(uColor, vec3(1.0), 0.12) * (0.8 + 0.2 * sin(a + uTime * 1.3 + k * 2.0));
        vec3 c = vec3(0.004, 0.0045, 0.006) + lamp * uPower * (ring * 1.9 + halo * 0.32 + disc * blade * 0.10 * (0.4 + r * 16.0));
        float mesh = 0.72 + 0.28 * step(0.3, fract(p.x * 260.0)) * step(0.3, fract(p.y * 260.0));
        c *= mix(mesh, 0.86, smoothstep(0.0004, 0.0015, fwidth(p.x)));
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 4.0);
        gl_FragColor = vec4(c + vec3(0.02, 0.026, 0.05) * f, 1.0);
      }`,
  });
}
// a loose glow of the monitor falling on the mat and desk in front of it
function screenSpill(accent) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(accent).lerp(new THREE.Color(0x6fa0ff), 0.75) }, uPower: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; varying vec2 vUv; void main(){ float x = abs(vUv.x - 0.5) * 2.0; float a = exp(-x * x * 3.4) * exp(-(1.0 - vUv.y) * 2.6) * smoothstep(1.0, 0.75, x) * smoothstep(0.0, 0.25, vUv.y); gl_FragColor = vec4(uColor * a * uPower * 0.16, 1.0); }',
  });
}
// the violet line under the desk front, falling on the deck: widest at the desk, soft on every side
function deskPool(accent) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(accent) }, uPower: { value: 0 }, uIntensity: { value: 0.7 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower, uIntensity; varying vec2 vUv; void main(){ float d = 1.0 - vUv.y; float x = abs(vUv.x - 0.5) * 2.0; float w = 1.0 - smoothstep(0.45, 1.0, x + (1.0 - d) * 0.3); float a = exp(-(1.0 - d) * 4.2) * w * smoothstep(0.0, 0.25, d); gl_FragColor = vec4(uColor * a * uPower * uIntensity * 0.75, 1.0); }',
  });
}
let loader = null;
const shade = (url) => {
  loader = loader || new THREE.TextureLoader();
  const t = loader.load(url);
  return new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: t, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false, fog: false });
};
const flat = (w, d) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); return g; };

export function buildDuoStage({ accent, accentCss, materials: M, detail = 1, feed }) {
  const root = new THREE.Group();
  const chair = applyLight('chair', detail, chairGeos(detail));
  const desk = applyLight('desk', detail, deskGeos(detail));

  // ---------- materials: the arena's own, worn in ----------
  const grain = leatherGrain();
  const tune = (m, over, wear) => worn(Object.assign(m.clone(), over), wear);
  const leather = tune(M.chair, { roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.45, normalScale: new THREE.Vector2(0.42, 0.42) }, { scale: 2.3, smudge: 0.45, scratch: 0.2, dust: 0.25 });
  const panel = worn(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.42, envMapIntensity: 0.9, normalMap: grain, normalScale: new THREE.Vector2(0.42, 0.42) }), { scale: 2.3, smudge: 0.45, scratch: 0.15, dust: 0.2 });
  const metal = tune(M.chairMetal, { roughness: 0.34 }, { scale: 3.1, smudge: 0.5, scratch: 0.6, dust: 0.2 });
  const plastic = tune(M.plastic, { roughness: 0.46, color: new THREE.Color(0x1d2028) }, { scale: 2.7, smudge: 0.5, scratch: 0.35, dust: 0.35 });
  const keycap = worn(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.7 }), { scale: 6, smudge: 0.5, scratch: 0.05 });
  // the caps let the light under them through, brightest at the skirt: the team's colour, with a few
  // keys picked out in magenta (slide 5 of the proposal)
  const keyU = { uKeys: { value: 0 } }, legend = { value: detail ? keyLegends() : null };
  {
    const wear = keycap.onBeforeCompile;
    keycap.onBeforeCompile = (sh, r) => {
      wear.call(keycap, sh, r);
      sh.uniforms.uKeys = keyU.uKeys;
      sh.uniforms.tLegend = legend;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow; varying vec3 vGlow; varying vec3 vKeyP; varying float vKeyUp; varying float vCap;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow; vCap = dot(instanceColor, vec3(0.333)); vKeyP = position; vKeyUp = normal.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tLegend; float inkOf; uniform float uKeys; varying vec3 vGlow; varying vec3 vKeyP; varying float vKeyUp; varying float vCap;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            inkOf = 0.0;
            ${detail ? `
            // the legends: found from where on the board this bit of cap is (either seat's keyboard)
            vec2 b = vKeyP.xz - vec2(vKeyP.x < ${((SEATS[0] + SEATS[1]) / 2 - 0.06).toFixed(3)} ? ${(SEATS[0] - 0.06).toFixed(3)} : ${(SEATS[1] - 0.06).toFixed(3)}, 0.19);
            b = vec2(b.x * ${Math.cos(0.03).toFixed(5)} - b.y * ${Math.sin(0.03).toFixed(5)}, b.x * ${Math.sin(0.03).toFixed(5)} + b.y * ${Math.cos(0.03).toFixed(5)});
            inkOf = texture2D(tLegend, vec2(b.x / ${KEYBOARD.w} + 0.5, 0.5 - b.y / ${KEYBOARD.d})).r * smoothstep(0.6, 0.9, vKeyUp);` : ''}
            float pale = smoothstep(0.2, 0.5, dot(diffuseColor.rgb, vec3(0.333)));
            diffuseColor.rgb *= 1.0 - 0.55 * pale;                                      // light caps are grey plastic in a dark hall, not lamps
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.5), vec3(0.015), pale), inkOf); // dark print on light caps, light on dark
          }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            vec2 cell = floor(vec2(vKeyP.x, vKeyP.z) / 0.0191);
            float h = fract(sin(dot(cell, vec2(12.99, 78.23))) * 43758.5);
            vec3 g = mix(vGlow, vec3(1.0, 0.06, 0.75), step(0.86, h));
            float top = smoothstep(0.35, 0.95, vKeyUp);
            g = pow(g, vec3(1.35));
            // lit skirts between dark tops; a few tops glow through
            totalEmissiveRadiance += g * (mix(0.85, 0.03 + 0.1 * step(0.8, h) + 0.03 * h, top) + 1.1 * inkOf * (1.0 - smoothstep(0.2, 0.5, vCap))) * uKeys;
          }`);
    };
    keycap.customProgramCacheKey = () => `keycap-lit-${detail}`;
  }
  const mat = tune(M.matte, { roughness: 0.94, color: new THREE.Color(0x0b0c10) }, { scale: 5, smudge: 0.1, scratch: 0, dust: 0.15 });
  const body = worn(new THREE.MeshPhysicalMaterial({ color: 0x0d0e12, roughness: 0.42, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.8 }), { scale: 1.3, smudge: 0.75, scratch: 0.7, dust: 0.5, tint: 0.5 });
  const keyMat = new THREE.MeshBasicMaterial({ map: makeKeyboardTexture(), color: new THREE.Color(0, 0, 0), toneMapped: false });

  // ---------- placement ----------
  const n = TEAMS.length;
  const m4 = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const deskM = TEAMS.map((team, i) => {
    const t = THREE.MathUtils.degToRad(TEAM_ANGLE[i]);
    return new THREE.Matrix4().makeRotationY(t + SKEW[i]).setPosition(DESK_R * Math.sin(t), DIM.stageH, DESK_R * Math.cos(t));
  });
  const seatPose = TEAMS.map((_, i) => SEATS.map((x, k) => { const [dx, back, turn] = LEFT[i][k]; return { x: x + dx, z: CHAIR_Z + back, turn }; }));
  const chairM = seatPose.map((seats, i) => seats.map((s) => new THREE.Matrix4().multiplyMatrices(deskM[i], local.makeRotationY(s.turn).setPosition(s.x, 0, s.z))));

  const put = (geo, material, mats, { cast = true, receive = true } = {}) => {
    const im = new THREE.InstancedMesh(geo, material, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = cast;
    im.receiveShadow = receive;
    im.computeBoundingSphere();
    root.add(im);
    return im;
  };
  const chairs = chairM.flat();
  put(chair.leather, leather, chairs);
  const panelIM = put(chair.panels, panel, chairs);
  put(chair.metal, metal, chairs);
  put(chair.plastic, plastic, chairs);
  {
    // the mark sewn on the back of every chair
    const badge = canvasTexture(128, 160, (g) => { g.clearRect(0, 0, 128, 160); drawChevrons(g, 14, 12, 100, 120, 3, '#ffffff', 0.34); });
    const bg = new THREE.PlaneGeometry(0.15, 0.19);
    bg.rotateY(Math.PI); bg.translate(0, 0.42, -0.0672); bg.rotateX(-0.17); bg.translate(0, 0.52, -0.215); bg.rotateY(Math.PI);
    const bim = put(bg, new THREE.MeshStandardMaterial({ map: badge, transparent: true, roughness: 0.7, emissive: 0xffffff, emissiveMap: badge, emissiveIntensity: 0.05, polygonOffset: true, polygonOffsetFactor: -2 }), chairs, { cast: false });
    const bc = new THREE.Color();
    chairs.forEach((_, i) => bim.setColorAt(i, bc.set(TEAM_KITS[(i >> 1) % TEAM_KITS.length]).lerp(new THREE.Color(0xffffff), 0.35)));
  }
  put(desk.leather, leather, deskM, { cast: false });
  put(desk.metal, metal, deskM);
  put(desk.plastic, plastic, deskM);
  put(desk.pad, mat, deskM, { cast: false });
  put(desk.body, body, deskM);
  const keycapIM = put(desk.keycaps, keycap, deskM, { cast: false });
  const fine = [keycapIM]; // too small to see from the booth
  const col = new THREE.Color();
  {
    const glow = new Float32Array(TEAMS.length * 3);
    TEAMS.forEach((_, i) => {
      const k = new THREE.Color(TEAM_KITS[i % TEAM_KITS.length]).lerp(new THREE.Color(0x1e6bff), 0.3);
      glow.set([k.r, k.g, k.b], i * 3);
    });
    desk.keycaps.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 3));
  }
  TEAMS.forEach((_, i) => {
    // kit colours a shade deeper and dirtier than the lights: dyed leather, not a glowing swatch
    col.set(TEAM_KITS[i % TEAM_KITS.length]);
    const hsl = col.getHSL({});
    col.setHSL(hsl.h, hsl.s * 0.8, Math.min(0.5, hsl.l) * 0.36);
    panelIM.setColorAt(i * 2, col);
    panelIM.setColorAt(i * 2 + 1, col);
    keycapIM.setColorAt(i, col.set(TEAM_KEYCAPS[i % TEAM_KEYCAPS.length]));
  });

  // ---------- what the players left on the desks ----------
  {
    const pg = propGeos(detail);
    const lists = { bottle: [], can: [], towel: [] };
    PROPS.forEach((l, i) => l.forEach(([what, x, z, turn, c]) => lists[what].push([new THREE.Matrix4().multiplyMatrices(deskM[i], local.makeRotationY(turn).setPosition(x, DESK_Y, z)), c])));
    const bottleMat = worn(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.2 }), { scale: 6, scratch: 0.5, light: false });
    const capMat = worn(new THREE.MeshStandardMaterial({ color: 0x101116, roughness: 0.5 }), { scale: 6, light: false });
    const canMat = worn(new THREE.MeshStandardMaterial({ map: canTexture(accentCss), metalness: 0.75, roughness: 0.3 }), { scale: 6, scratch: 0.3, light: false });
    const towelMat = worn(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), { scale: 9, smudge: 0, scratch: 0, tint: 0.7, light: false });
    const mats = (k) => lists[k].map((e) => e[0]);
    const tint = (im, k) => lists[k].forEach((e, i) => im.setColorAt(i, col.set(e[1]).multiplyScalar(0.7)));
    tint(put(pg.bottle, bottleMat, mats('bottle')), 'bottle');
    fine.push(put(pg.cap, capMat, mats('bottle')), put(pg.can, canMat, mats('can')));
    tint(put(pg.towel, towelMat, mats('towel')), 'towel');
  }

  // ---------- the floor under each piece, from the light calculation ----------
  {
    const c = put(flat(1.3, 1.3), shade(floorChairUrl), chairs.map((m) => m.clone().multiply(local.makeTranslation(0, 0.004, 0))), { cast: false, receive: false });
    const d = put(flat(2.9, 1.9), shade(floorDeskUrl), deskM.map((m) => m.clone().multiply(local.makeTranslation(0, 0.003, 0))), { cast: false, receive: false });
    c.renderOrder = 1; d.renderOrder = 1;
  }

  // ---------- everything that lights up, one set per station ----------
  const lit = deskLit(detail);
  const pipe = chairPiping(detail);
  const stripGeo = new THREE.PlaneGeometry(1.9, 0.02);
  stripGeo.rotateY(Math.PI);
  stripGeo.translate(0, 0.688, -0.3775);
  // white light bars up both ends of the desk front, on when the station is on
  const edgeGeo = merge([-1, 1].map((sx) => { const g = new THREE.PlaneGeometry(0.02, 0.46); g.rotateY(Math.PI); g.translate(sx * 0.905, 0.42, -0.3302); return g; }));
  const plateGeo = new THREE.PlaneGeometry(0.72, 0.36);
  plateGeo.rotateY(Math.PI);
  plateGeo.translate(0, 0.42, -0.3305);
  const slotGeo = flat(2.35, 2.55);
  slotGeo.translate(0, 0.006, 0.42);
  const poolGeo = flat(2.5, 0.95);
  poolGeo.translate(0, 0.005, -0.38 - 0.475);
  const spillGeo = merge(SEATS.map((x) => { const g = flat(0.9, 0.5); g.translate(x, DESK_Y + 0.0045, 0.13); return g; }));

  const fanGeo = merge(TOWERS.map(([x, turn]) => { const g = new THREE.PlaneGeometry(0.186, 0.405); g.translate(0, 0.246, 0.2162); g.rotateY(turn); g.translate(x, 0, -0.03); return g; }));
  const pods = TEAMS.map((team, i) => {
    const t = THREE.MathUtils.degToRad(TEAM_ANGLE[i]);
    const group = new THREE.Group();
    deskM[i].decompose(group.position, group.quaternion, group.scale);
    root.add(group);

    const screenMat = screenMaterial(team, i, `#${TEAM_KITS[i % TEAM_KITS.length].toString(16).padStart(6, '0')}`, feed, detail ? 1.25 : 0.75);
    const kitCol = new THREE.Color(TEAM_KITS[i % TEAM_KITS.length]);
    const pipingMat = new THREE.MeshStandardMaterial({ color: kitCol, roughness: 0.5, metalness: 0.1, emissive: kitCol, emissiveIntensity: 0 });
    // the stitching on the chairs is thread: it takes the light, it doesn't give any
    const threadMat = new THREE.MeshStandardMaterial({ color: kitCol.clone().lerp(new THREE.Color(0xffffff), 0.25).multiplyScalar(0.7), roughness: 0.8, emissive: kitCol, emissiveIntensity: 0 });
    const stripMat = stripMaterial({ color: accent, intensity: 3.0 });
    const plateMat = new THREE.MeshBasicMaterial({ map: plateTexture(team, accentCss), transparent: true, color: new THREE.Color(0, 0, 0), toneMapped: false });
    const slot = slotMaterial(accent);
    const spill = screenSpill(accent);
    const edgeMat = stripMaterial({ color: 0xdfeaff, intensity: 1.35 });
    const add = (g, m, order = 0) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; group.add(o); return o; };
    add(lit.screen, screenMat);
    add(lit.piping, pipingMat);
    const fanMat = detail ? fanFront(kitCol.clone().lerp(new THREE.Color(accent), 0.15)) : null;
    if (fanMat) add(fanGeo, fanMat);
    add(lit.keys, keyMat);
    seatPose[i].forEach((s) => { const o = add(pipe, threadMat); o.position.set(s.x, 0, s.z); o.rotation.y = s.turn; });
    add(stripGeo, stripMat);
    add(edgeGeo, edgeMat);
    add(plateGeo, plateMat);
    add(spillGeo, spill, 2);
    const pool = deskPool(accent);
    add(poolGeo, pool, 2);
    add(slotGeo, slot, 1);
    // stitching, lit keys, mat edges and the glow on the desk: nothing you could make out from across the hall
    const small = [1, 2, 3, 4, 5].map((k) => group.children[k]).concat(group.children.find((o) => o.geometry === spillGeo)).filter((o) => o.material !== fanMat && o.geometry !== stripGeo);
    group.updateMatrixWorld(true);

    const world = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld);
    // a point on a chair, wherever that chair ended up
    const onChair = (k, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(chairM[i][k]);
    return {
      team, i, angle: t, group, small, screenMat, pipingMat, threadMat, fanMat, stripMat, edgeMat, plateMat, slot, pool, spill,
      power: 0, hot: 0,
      // where a card's lead line lands, and places electricity can strike
      anchor: world(0, 1.55, 0),
      strikes: {
        monitors: SEATS.flatMap((x) => [world(x - 0.31, 1.3, -0.1), world(x + 0.31, 1.3, -0.1)]),
        chairs: SEATS.flatMap((_, k) => [onChair(k, -0.3, 0.7, 0), onChair(k, 0.3, 0.7, 0), onChair(k, 0, 1.45, 0.34)]),
        corners: [world(-1.0, 0.74, -0.37), world(1.0, 0.74, -0.37), world(-1.0, 0.74, 0.37), world(1.0, 0.74, 0.37)],
        floor: [world(-1.18, 0.01, -0.85), world(1.18, 0.01, -0.85), world(-1.18, 0.01, 1.69), world(1.18, 0.01, 1.69), world(-1.18, 0.01, 0.5), world(1.18, 0.01, 0.5)],
      },
    };
  });

  // power: 0..1 per station, draw: 0..1 floor outline, hot: 0..1 highlight
  function update({ time, motion }) {
    let keys = 0;
    for (const p of pods) {
      const booting = p.power > 0.02 && p.power < 0.98;
      const flick = booting && motion ? (Math.sin(time * 38 + p.i * 7) > 0.1 ? 1 : 0.45) : 1;
      p.screenMat.uniforms.uPower.value = (0.02 + 0.95 * p.power + 0.2 * p.hot) * flick;
      p.spill.uniforms.uPower.value = (p.power + 0.8 * p.hot) * flick;
      p.pipingMat.emissiveIntensity = 0.6 * p.power + 1.4 * p.hot;
      p.threadMat.emissiveIntensity = 0.9 * p.hot;
      if (p.fanMat) { p.fanMat.uniforms.uPower.value = p.power * flick; if (motion) p.fanMat.uniforms.uTime.value = time; }
      p.stripMat.uniforms.uPower.value = p.power;
      p.stripMat.uniforms.uIntensity.value = 1.9 + 4.0 * p.hot;
      p.stripMat.uniforms.uTime.value = time;
      p.edgeMat.uniforms.uPower.value = p.power;
      p.edgeMat.uniforms.uIntensity.value = 1.35 + 1.2 * p.hot;
      p.edgeMat.uniforms.uTime.value = time;
      p.plateMat.color.setScalar(0.12 + 0.85 * p.power + 1.4 * p.hot);
      p.pool.uniforms.uPower.value = p.power;
      p.pool.uniforms.uIntensity.value = 0.7 + 1.4 * p.hot;
      p.pool.uniforms.uTime.value = time;
      p.slot.uniforms.uPower.value = p.power;
      p.slot.uniforms.uHot.value = p.hot;
      p.slot.uniforms.uTime.value = time;
      keys += p.power;
    }
    keyMat.color.setScalar(1.3 * keys / pods.length);
    keyU.uKeys.value = keys / pods.length;
  }

  return { root, pods, fine, update };
}
