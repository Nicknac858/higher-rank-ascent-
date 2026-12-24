// The grid. Ten LED banners, one per duo, stored up in the rafters until somebody asks for them: they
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
  return { th: a, r: 14.2, y: 4.9, lx: RING_R * Math.sin(a), ly: 4.55, lz: RING_R * Math.cos(a), fov: 52, lift: 0, fd: 9, fr: 60, bk: 2, sway: 0.25 };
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
    if (pic) g.drawImage(pic, 0, 0, W, PH);
    else { const l = g.createLinearGradient(0, 0, 0, PH); l.addColorStop(0, kit); l.addColorStop(1, '#05060b'); g.globalAlpha = 0.4; g.fillStyle = l; g.fillRect(0, 0, W, PH); g.globalAlpha = 1; }
    if (!team.confirmed) {
      // an empty station waits in the dark: colour drained, light down, only the team's own colour left
      g.globalCompositeOperation = 'saturation'; g.globalAlpha = 0.8; g.fillStyle = '#808080'; g.fillRect(0, 0, W, PH); g.globalAlpha = 1;
      g.globalCompositeOperation = 'multiply'; g.fillStyle = '#98a2c8'; g.fillRect(0, 0, W, PH);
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
    g.globalAlpha = team.confirmed ? 0.5 : 0.2; g.fillStyle = l; g.fillRect(0, H - 760, W, 760); g.globalAlpha = 1;
    drawChevrons(g, W / 2 - 36, 56, 72, 78, 3, '#ffffff', 0.34);
    // the number, as wide as the banner
    g.textBaseline = 'alphabetic'; g.textAlign = 'center';
    g.font = `800 430px ${DISPLAY}`;
    const n = String(team.id).padStart(2, '0');
    const fit = Math.min(1, (W - 70) / g.measureText(n).width);
    g.save(); g.translate(W / 2, PH + 190); g.scale(fit, 1);
    if (team.confirmed) { g.fillStyle = '#fff'; g.fillText(n, 0, 0); } else { g.lineWidth = 7; g.strokeStyle = 'rgba(225,232,255,0.85)'; g.strokeText(n, 0, 0); }
    g.restore();
    g.fillStyle = kit;
    g.beginPath(); g.moveTo(50, PH + 250); g.lineTo(W - 40, PH + 250); g.lineTo(W - 50, PH + 264); g.lineTo(40, PH + 264); g.fill();
    g.font = `800 88px ${DISPLAY}`;
    team.seats.forEach((s, k) => { g.fillStyle = s ? '#fff' : 'rgba(214,223,248,0.72)'; g.fillText(s || 'Open seat', W / 2, PH + 385 + k * 108, W - 70); });
    g.font = `700 50px ${DISPLAY}`; g.fillStyle = team.confirmed ? '#fff' : 'rgba(214,223,248,0.6)';
    g.fillText(team.confirmed ? 'Confirmed' : 'Invite only', W / 2, H - 70);
    tex.needsUpdate = true;
  }
  draw(null);
  return { tex, draw, kit };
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
      uniforms: { tMap: { value: art.tex }, uOn: { value: 0 }, uHot: { value: 0 }, uDim: { value: 0 }, uTime: { value: 0 }, uKit: { value: new THREE.Color(art.kit) }, uI: { value: i } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vN, vV; uniform sampler2D tMap; uniform float uOn, uHot, uDim, uTime, uI; uniform vec3 uKit;
        void main(){
          vec2 uv = clamp(vUv, 0.0, 1.0);
          vec3 c = texture2D(tMap, uv).rgb;
          // lights up from the foot, with a bright line running ahead of it
          float y = uOn * 1.12; float lit = 1.0 - smoothstep(y - 0.03, y, uv.y);
          c = c * lit + (uKit * 1.6 + 0.5) * exp(-pow((uv.y - y) * 46.0, 2.0)) * step(0.001, uOn) * (1.0 - step(0.999, uOn));
          // a slow glint crossing the row, one banner after the next
          float s = fract(uTime * 0.07 - uI * 0.05) * 3.0 - 1.0; c += vec3(0.05, 0.055, 0.075) * exp(-pow((uv.x * 0.35 + uv.y - s) * 7.0, 2.0)) * lit;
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
    g.add(new THREE.Mesh(frame, frameMat), f, new THREE.Mesh(edge, edgeMat));
    root.add(g);
    return { i, g, mat, edgeMat, art, kit: new THREE.Color(art.kit), t: 0, hot: 0, dim: 0, order: i < 5 ? 4 - i : i - 5 };
  });

  let tall = false, opened = 0, want = false, last = 0;
  const v = new THREE.Vector3();
  return {
    root,
    picture(i, source) { items[i].art.draw(source); },
    layout(isTall) { tall = isTall; },
    open(on, now) { if (want !== on) { want = on; opened = now; } },
    // everything down at once (reduced motion, tests)
    settle(on) { want = on; items.forEach((b) => { b.t = on ? 1 : 0; }); },
    update({ now, dt, time, hot, motion }) {
      let any = false;
      const step = Math.min(0.12, Math.max(0, now - last)); // the drop runs on the page's clock
      last = now;
      for (const b of items) {
        if (!motion) b.t = want ? 1 : 0;
        else if (want) { if (now - opened > 0.12 + b.order * 0.1 + (b.i < 5 ? 0 : 0.05)) b.t = Math.min(1, b.t + step / 1.25); } else b.t = Math.max(0, b.t - step / 0.7);
        if (b.t > 0) any = true;
        b.hot += ((want && hot === b.i ? 1 : 0) - b.hot) * (1 - Math.exp(-9 * dt));
        b.dim += ((want && hot >= 0 && hot !== b.i ? 1 : 0) - b.dim) * (1 - Math.exp(-7 * dt));
        // the drop: falls fast, the chain motor catches it, a small bounce on the slack
        const u = clamp01(b.t / 0.72), fall = 1 - Math.pow(1 - u, 3);
        const slack = b.t > 0.6 ? Math.sin((b.t - 0.6) * 26) * Math.exp(-(b.t - 0.6) * 11) * 0.09 : 0;
        const p = home(b.i, tall);
        const fwd = b.hot * 0.75;
        b.g.position.set(p.x + Math.sin(p.ry) * fwd, p.y + PARK * (1 - fall) + slack, p.z + Math.cos(p.ry) * fwd);
        const sway = motion ? Math.sin(time * 0.5 + b.i * 1.7) * 0.008 + (1 - b.t) * Math.sin(time * 5 + b.i) * 0.03 : 0;
        b.g.rotation.set(sway * 0.6, p.ry, sway);
        const on = clamp01((b.t - 0.62) / 0.38);
        b.mat.uniforms.uOn.value = on;
        b.mat.uniforms.uHot.value = b.hot;
        b.mat.uniforms.uDim.value = b.dim;
        b.mat.uniforms.uTime.value = time;
        b.edgeMat.color.copy(b.kit).multiplyScalar(on * (0.9 + 2.2 * b.hot) * (1 - 0.5 * b.dim));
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
