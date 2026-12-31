// The lineup. Ten LED banners, one per duo, stored up in the rafters until somebody asks for them: they
// drop on their chains from the middle outward, each lighting up from the bottom as it lands. Five hang
// either side of the trophy, curved toward the viewer. On a phone the same ten hang over their own
// desks and the visitor walks round them with a thumb.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawChevrons, DISPLAY } from '../textures.js';
import { TEAMS, TEAM_ANGLE } from './teams.js';
import { TEAM_KITS } from '../gear/esports.js';
import { worn } from './real.js';

export const BANNER = { w: 1.86, h: 5.9, picW: 620, picH: 1180 };
const TEX_H = Math.round((BANNER.picW * BANNER.h) / BANNER.w);
const PARK = 15; // how far up they wait
const RING_R = 5.4;
const rad = THREE.MathUtils.degToRad;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
const join = (l) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)));

// where banner i hangs: its middle, and which way it faces
function home(i, tall) {
  if (tall) {
    const a = rad(TEAM_ANGLE[i]);
    return { x: RING_R * Math.sin(a), y: 5.5, z: RING_R * Math.cos(a), ry: a };
  }
  const side = i < 5 ? -1 : 1, j = i < 5 ? 4 - i : i - 5; // 5 and 6 beside the trophy, 1 and 10 at the ends
  const a = side * (0.224 + j * 0.1335), R = 14.6;
  return { x: R * Math.sin(a), y: 5.35, z: 8.4 - R * Math.cos(a), ry: -a };
}

// the phone's camera for a place between banners, 0..9
export function ringShot(f) {
  const k = Math.min(8, Math.floor(f)), u = f - k;
  const a = rad(TEAM_ANGLE[k] + (TEAM_ANGLE[k + 1] - TEAM_ANGLE[k]) * u);
  return { th: a, r: 15.0, y: 4.9, lx: RING_R * Math.sin(a), ly: 4.6, lz: RING_R * Math.cos(a), fov: 52, lift: 0, fd: 9, fr: 60, bk: 2, sway: 0.25 };
}

// the lit strip at the foot that says what a tap does (canvas pixels from the bottom, and its height)
const CTA = { y: 34, h: 132, x: 30 };

// how much to lift a picture so every desk reads at the same brightness, on any screen
const probe = document.createElement('canvas');
probe.width = 16; probe.height = 16;
function lift(pic) {
  try {
    const g = probe.getContext('2d', { willReadFrequently: true });
    g.drawImage(pic, 0, pic.height * 0.18, pic.width, pic.height * 0.6, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data;
    let s = 0;
    for (let k = 0; k < d.length; k += 4) s += 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2];
    return Math.min(2.3, Math.max(1, 74 / (s / 256 + 1)));
  } catch (e) { return 1; }
}

function faceTexture(team, i, scale) {
  const W = BANNER.picW, H = TEX_H;
  const kit = `#${TEAM_KITS[i % TEAM_KITS.length].toString(16).padStart(6, '0')}`;
  const c = document.createElement('canvas');
  c.width = Math.round(W * scale); c.height = Math.round(H * scale);
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  function draw(pic) {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#05060b';
    g.fillRect(0, 0, W, H);
    const PH = BANNER.picH;
    if (pic) {
      g.drawImage(pic, 0, 0, W, PH);
      g.globalCompositeOperation = 'lighter';
      for (let more = lift(pic) * (team.confirmed ? 1 : 1.1) - 1; more > 0.02; more -= 1) { g.globalAlpha = Math.min(1, more); g.drawImage(pic, 0, 0, W, PH); }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
    else { const l = g.createLinearGradient(0, 0, 0, PH); l.addColorStop(0, kit); l.addColorStop(1, '#05060b'); g.globalAlpha = 0.4; g.fillStyle = l; g.fillRect(0, 0, W, PH); g.globalAlpha = 1; }
    if (!team.confirmed) {
      // an empty station waits: a little colour drained, the desk still easy to see
      g.globalCompositeOperation = 'saturation'; g.globalAlpha = 0.6; g.fillStyle = '#808080'; g.fillRect(0, 0, W, PH); g.globalAlpha = 1;
      g.globalCompositeOperation = 'multiply'; g.fillStyle = '#d3daf2'; g.fillRect(0, 0, W, PH);
    }
    g.globalCompositeOperation = 'source-over';
    let l = g.createLinearGradient(0, PH * 0.6, 0, PH);
    l.addColorStop(0, 'rgba(5,6,11,0)'); l.addColorStop(0.75, 'rgba(5,6,11,0.86)'); l.addColorStop(1, '#05060b');
    g.fillStyle = l; g.fillRect(0, PH * 0.6, W, PH * 0.4 + 2);
    l = g.createLinearGradient(0, 0, 0, 260);
    l.addColorStop(0, 'rgba(5,6,11,0.85)'); l.addColorStop(1, 'rgba(5,6,11,0)');
    g.fillStyle = l; g.fillRect(0, 0, W, 260);
    // the team's colour washing up from the foot of the banner
    l = g.createLinearGradient(0, H, 0, H - 760);
    l.addColorStop(0, kit); l.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = team.confirmed ? 0.5 : 0.34; g.fillStyle = l; g.fillRect(0, H - 760, W, 760); g.globalAlpha = 1;
    drawChevrons(g, W / 2 - 36, 56, 72, 78, 3, '#ffffff', 0.34);
    // the number, as wide as the banner
    g.textBaseline = 'alphabetic'; g.textAlign = 'center';
    g.font = `800 430px ${DISPLAY}`;
    const n = String(team.id).padStart(2, '0');
    const fit = Math.min(1, (W - 70) / g.measureText(n).width);
    g.save(); g.translate(W / 2, PH + 190); g.scale(fit, 1);
    if (team.confirmed) { g.fillStyle = '#fff'; g.fillText(n, 0, 0); } else { g.lineWidth = 9; g.strokeStyle = '#eef2ff'; g.strokeText(n, 0, 0); }
    g.restore();
    g.fillStyle = kit;
    g.beginPath(); g.moveTo(50, PH + 250); g.lineTo(W - 40, PH + 250); g.lineTo(W - 50, PH + 264); g.lineTo(40, PH + 264); g.fill();
    // who, then where they stand
    const free = team.confirmed ? 0 : team.seats.filter((x) => !x).length, named = team.seats.some(Boolean);
    const lines = free === 2 ? ['2 seats', 'open'] : named ? team.seats.map((x) => x || '1 seat open') : ['Team', 'confirmed'];
    g.font = `800 ${free === 2 ? 104 : 88}px ${DISPLAY}`; g.fillStyle = '#fff';
    lines.forEach((t, k) => g.fillText(t, W / 2, PH + 372 + k * 102, W - 70));
    g.font = `700 54px ${DISPLAY}`; g.fillStyle = team.confirmed ? '#fff' : '#dfe6ff';
    g.fillText(!team.confirmed ? 'Invite only' : named ? 'Confirmed' : 'Names to come', W / 2, PH + 566);
    // the strip: solid team colour, words cut out of it in black
    const cy = H - CTA.y - CTA.h;
    g.fillStyle = kit; g.beginPath(); g.roundRect(CTA.x, cy, W - 2 * CTA.x, CTA.h, 16); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.34)'; g.beginPath(); g.roundRect(CTA.x, cy, W - 2 * CTA.x, CTA.h, 16); g.fill();
    g.font = `800 66px ${DISPLAY}`; g.fillStyle = '#05060b';
    g.fillText('See the desk', W / 2, cy + CTA.h / 2 + 23, W - 2 * CTA.x - 40);
    tex.needsUpdate = true;
  }
  return { tex, draw, kit, blank: true };
}

export function buildBanners({ M, weak }) {
  const root = new THREE.Group();
  root.visible = false;
  const { w, h } = BANNER;
  const box = (a, b, c, r = 0.008) => new RoundedBoxGeometry(a, b, c, 2, Math.min(r, a / 2.1, b / 2.1, c / 2.1));
  // the cabinet: four LED tiles in a black frame, a truss bar on top with shackles, a weight bar below
  const frame = join([
    at(box(w + 0.1, h + 0.1, 0.09, 0.02), 0, 0, -0.055),
    at(new THREE.CylinderGeometry(0.03, 0.03, w + 0.34, 14), 0, h / 2 + 0.3, -0.05, 0, 0, Math.PI / 2),
    at(new THREE.CylinderGeometry(0.03, 0.03, w + 0.34, 14), 0, h / 2 + 0.52, -0.05, 0, 0, Math.PI / 2),
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((x) => at(new THREE.CylinderGeometry(0.012, 0.012, 0.31, 8), x, h / 2 + 0.41, -0.05, 0, 0, x * 0.9 || 0.5)),
    ...[-0.62, 0.62].flatMap((x) => [at(box(0.07, 0.26, 0.05), x, h / 2 + 0.16, -0.05), at(new THREE.CylinderGeometry(0.012, 0.012, 24, 6), x, h / 2 + 12.5, -0.05), at(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 16), x, h / 2 + 1.0, -0.05)]),
  ]);
  const edge = join([-1, 1].map((s) => at(new THREE.BoxGeometry(0.022, h - 0.1, 0.05), s * (w / 2 + 0.062), 0, -0.03)));
  const face = new THREE.PlaneGeometry(w, h);
  const frameMat = worn(Object.assign(M.chairMetal.clone(), { roughness: 0.5, color: new THREE.Color(0x14161c) }), { scale: 1.6, smudge: 0.5, scratch: 0.5, light: false });

  const items = TEAMS.map((team, i) => {
    const art = faceTexture(team, i, weak ? 0.6 : 1);
    const g = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: art.tex }, uOn: { value: 0 }, uHot: { value: 0 }, uDim: { value: 0 }, uTime: { value: 0 }, uTap: { value: 0 }, uLive: { value: 0 }, uOrder: { value: i < 5 ? 4 - i : i - 5 }, uCalm: { value: team.confirmed ? 1 : 0.5 }, uKit: { value: new THREE.Color(art.kit) }, uI: { value: i } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vN, vV; uniform sampler2D tMap; uniform float uOn, uHot, uDim, uTime, uI, uTap, uLive, uOrder, uCalm; uniform vec3 uKit;
        const vec2 SIZE = vec2(${w.toFixed(3)}, ${h.toFixed(3)});
        void main(){
          vec2 uv = clamp(vUv, 0.0, 1.0);
          vec3 c = texture2D(tMap, uv).rgb;
          // lights up from the foot, with a bright line running ahead of it
          float y = uOn * 1.12; float lit = 1.0 - smoothstep(y - 0.03, y, uv.y);
          c = c * lit + (uKit * 1.6 + 0.5) * exp(-pow((uv.y - y) * 46.0, 2.0)) * step(0.001, uOn) * (1.0 - step(0.999, uOn));
          // a slow glint crossing the row, one banner after the next
          float s = fract(uTime * 0.07 - uI * 0.05) * 3.0 - 1.0; c += vec3(0.05, 0.055, 0.075) * exp(-pow((uv.x * 0.35 + uv.y - s) * 7.0, 2.0)) * lit;
          // it asks to be picked: the team's colour breathes in from the frame, one banner after the next out from
          // the trophy, while two lights chase each other round the edge. The one in front does it strongest.
          vec2 p = uv * SIZE, q = min(p, SIZE - p); float e = min(q.x, q.y);
          float breath = mix(0.55, 0.5 + 0.5 * sin(uTime * 2.1 - uOrder * 0.75), uLive), want = (0.5 * uCalm + 0.9 * uHot); // open teams wait more quietly than confirmed ones
          c += uKit * (exp(-e * 7.5) * (0.08 + 0.46 * breath) + exp(-e * 38.0) * 0.7) * want * lit;
          float run = q.x < q.y ? (p.x < SIZE.x * 0.5 ? p.y : SIZE.y + SIZE.x + SIZE.y - p.y) : (p.y > SIZE.y * 0.5 ? SIZE.y + p.x : 2.0 * SIZE.y + 2.0 * SIZE.x - p.x);
          float tail = fract(uTime * 0.2 + uOrder * 0.13 - run / (SIZE.x + SIZE.y));
          c += (uKit * 1.4 + 0.75) * pow(1.0 - tail, 11.0) * smoothstep(0.0, 0.05, tail) * exp(-e * 34.0) * (1.0 + 1.4 * uHot) * uLive * lit;
          // the strip at the foot: brightens with each breath, and a glint runs across it toward the words' end
          float strip = step(${((CTA.y) / TEX_H).toFixed(4)}, uv.y) * step(uv.y, ${((CTA.y + CTA.h) / TEX_H).toFixed(4)}) * step(${(CTA.x / BANNER.picW).toFixed(4)}, uv.x) * step(uv.x, ${(1 - CTA.x / BANNER.picW).toFixed(4)});
          float sw = fract(uTime * 0.32 - uOrder * 0.09) * 2.6 - 0.8;
          c *= 1.0 + strip * ((0.12 + 0.55 * breath) * (0.6 - 0.25 * uHot) + 0.5 * uLive * exp(-pow((uv.x + uv.y * 1.6 - sw) * 5.0, 2.0)));
          c = mix(c, min(c, vec3(0.86)), strip); // never so bright that its glow washes over the black words
          // tapped: a wash of its own light before it flies up
          c += (uKit * 0.8 + 0.25) * uTap * (0.25 + exp(-e * 3.0)) * lit;
          // real LED: separate diodes when close enough to see them
          vec2 led = uv * vec2(232.0, 736.0); vec2 fw = fwidth(led); float near = clamp(1.0 - max(fw.x, fw.y) * 1.9, 0.0, 1.0);
          vec2 d = fract(led) - 0.5; c *= mix(1.0, 1.55 * smoothstep(0.52, 0.2, length(d)), near);
          c *= 0.84 + 0.16 * clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
          c *= (1.12 + 0.36 * uHot) * (1.0 - 0.52 * uDim);
          gl_FragColor = vec4(c + 0.0012, 1.0);
        }`,
    });
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
    const f = new THREE.Mesh(face, mat);
    // the light it throws into the air behind it, breathing with the frame
    const glowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uKit: { value: new THREE.Color(art.kit) }, uGlow: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; uniform vec3 uKit; uniform float uGlow;
        void main(){ vec2 d = max(abs(vP) - vec2(${(w / 2).toFixed(3)}, ${(h / 2).toFixed(3)}), 0.0); float k = clamp(1.0 - length(d) / 1.05, 0.0, 1.0); gl_FragColor = vec4(uKit * k * k * k * uGlow, 1.0); }`,
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.2, h + 2.2), glowMat);
    halo.position.z = -0.13;
    g.add(new THREE.Mesh(frame, frameMat), f, new THREE.Mesh(edge, edgeMat), halo);
    root.add(g);
    return { i, g, mat, edgeMat, glowMat, tap: 0, art, kit: new THREE.Color(art.kit), t: 0, hot: 0, dim: 0, order: i < 5 ? 4 - i : i - 5 };
  });

  // on a phone a banner past the shoulder would show its blank back: only the ones facing you hang
  const turned = (b) => facing !== null && Math.cos(facing - rad(TEAM_ANGLE[b.i])) < 0.4;
  let facing = null;
  let tall = false, opened = 0, want = false, last = 0;
  const v = new THREE.Vector3();
  return {
    root,
    // paint a banner: its picture, or the team's colour until there is one
    picture(i, source) { items[i].art.draw(source); items[i].art.blank = false; return items[i].art.tex; },
    bare: (i) => items[i].art.blank,
    layout(isTall) { tall = isTall; },
    open(on, now) { if (want !== on) { want = on; opened = now; } },
    tap(i) { items[i].tap = 1; },
    // everything down at once (reduced motion, tests)
    settle(on) { want = on; items.forEach((b) => { b.t = on && !turned(b) ? 1 : 0; }); },
    update({ now, dt, time, hot, motion, facing: th = null }) {
      let any = false;
      facing = th;
      const step = Math.min(0.12, Math.max(0, now - last)); // the drop runs on the page's clock
      last = now;
      for (const b of items) {
        const down = want && !turned(b);
        if (!motion) b.t = down ? 1 : 0;
        else if (down) { if (now - opened > 0.12 + b.order * 0.1 + (b.i < 5 ? 0 : 0.05)) b.t = Math.min(1, b.t + step / 1.25); } else b.t = Math.max(0, b.t - step / 0.7);
        if (b.t > 0) any = true;
        b.hot += ((want && hot === b.i ? 1 : 0) - b.hot) * (1 - Math.exp(-9 * dt));
        b.dim += ((want && hot >= 0 && hot !== b.i ? 1 : 0) - b.dim) * (1 - Math.exp(-7 * dt));
        b.tap = Math.max(0, b.tap - step * 2.2);
        // the drop: falls fast, the chain motor catches it, a small bounce on the slack
        const u = clamp01(b.t / 0.72), fall = 1 - Math.pow(1 - u, 3);
        const slack = b.t > 0.6 ? Math.sin((b.t - 0.6) * 26) * Math.exp(-(b.t - 0.6) * 11) * 0.09 : 0;
        const p = home(b.i, tall);
        const fwd = b.hot * (tall ? 0.3 : 0.75);
        b.g.position.set(p.x + Math.sin(p.ry) * fwd, p.y + PARK * (1 - fall) + slack, p.z + Math.cos(p.ry) * fwd);
        const sway = motion ? Math.sin(time * 0.5 + b.i * 1.7) * 0.008 + (1 - b.t) * Math.sin(time * 5 + b.i) * 0.03 : 0;
        b.g.rotation.set(sway * 0.6, p.ry, sway);
        const on = clamp01((b.t - 0.62) / 0.38);
        b.mat.uniforms.uOn.value = on;
        b.mat.uniforms.uHot.value = b.hot;
        b.mat.uniforms.uDim.value = b.dim;
        b.mat.uniforms.uTime.value = time;
        b.mat.uniforms.uTap.value = motion ? b.tap * b.tap : 0;
        b.mat.uniforms.uLive.value = motion ? 1 : 0;
        const breath = motion ? 0.5 + 0.5 * Math.sin(time * 2.1 - b.order * 0.75) : 0.55;
        b.glowMat.uniforms.uGlow.value = on * (0.1 + 0.3 * breath) * (TEAMS[b.i].confirmed ? 1 : 0.4 + 0.6 * b.hot) * (1 + (tall ? 0.25 : 1.3) * b.hot) * (1 - 0.75 * b.dim) + b.tap * (tall ? 0.25 : 0.6);
        b.edgeMat.color.copy(b.kit).multiplyScalar(on * (0.7 + 0.9 * breath + 2.2 * b.hot) * (1 - 0.5 * b.dim));
      }
      root.visible = any;
    },
    // the banner's rectangle on the page, in pixels: the real button sits exactly there
    rect(i, camera, W, H) {
      const g = items[i].g;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        v.set((sx * w) / 2, (sy * h) / 2, 0).applyMatrix4(g.matrixWorld).project(camera);
        if (v.z > 1) return null;
        const x = (v.x * 0.5 + 0.5) * W, y = (0.5 - v.y * 0.5) * H;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return [x0, y0, x1 - x0, y1 - y0];
    },
  };
}
