// What this machine can really do. The name of a graphics card is a guess; a few whole frames, drawn before
// anyone is looking and timed, are not. The page starts at the level that will run smoothly instead of starting
// high and struggling down, and a machine that cannot draw the place live gets the still, at once.
import * as THREE from 'three';
import { STEPS } from './quality.js';

const KEY = 'hr-pace';
const HOPELESS_MS = 25, HOPELESS_CARD_MS = 45; // a proper card is only ever written off on very plain evidence
// for this visit only: the next page starts where this one ended up. A new visit measures again
export function remembered() { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
export function remember(o) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...remembered(), ...o })); } catch (e) { /* private window */ } }

// Milliseconds for one frame, the quickest of a few. Reading a pixel back makes the browser wait for the card.
export async function timeFrame(renderer, draw, pause = () => null) {
  const gl = renderer.getContext(), px = new Uint8Array(4);
  let best = Infinity, spent = 0;
  for (let i = 0; i < 6; i++) {
    await pause();
    const t = performance.now();
    draw(i);
    renderer.setRenderTarget(null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const ms = performance.now() - t;
    best = Math.min(best, ms); spent += ms;
    // enough once it is plainly quick, or plainly slow
    if ((i >= 1 && best < 9) || (i >= 1 && spent > 500) || (i >= 3 && spent > 160)) break;
  }
  return best;
}

// Measured on the home page: a frame costs about an eighth whatever its size, the rest goes by its pixels.
const share = (res) => 0.12 + 0.88 * res * res;
const EASED = 0.78; // what is left of a frame's cost without the extras

// ms: one frame at step `at`. Says which step to start on, whether to leave out the extras, or to show the still.
export function judge({ ms, at, startStep, lastStep, light, floor = STEPS.length - 1 }) {
  const full = ms / share(STEPS[at].res), good = light ? 24 : 15;
  // cards asleep between frames look slower than they are: small shortfalls are left to the governor
  if (ms * share(STEPS[startStep].res) / share(STEPS[at].res) < good * 1.5) return { step: startStep, ease: false, rest: false };
  for (let s = startStep; s <= lastStep; s++) if (full * share(STEPS[s].res) <= good) return { step: s, ease: false, rest: false };
  const low = floor;
  for (let s = lastStep; s <= low; s++) if (full * EASED * share(STEPS[s].res) <= 30) return { step: s, ease: true, rest: false };
  return { step: low, ease: true, rest: full * EASED * share(STEPS[low].res) > 55 };
}

// Time the page as it is about to be shown and settle where the governor starts. False: show the still instead.
export async function setPace({ renderer, gov, q, draw, pause, resize }) {
  if (!gov.rest) return true; // switched off for a check
  const known = remembered(), at = gov.step;
  const ms = await timeFrame(renderer, draw, pause);
  const v = judge({ ms, at, startStep: at, lastStep: gov.lastStep, light: q.profile === 'light', floor: gov.floor });
  document.documentElement.dataset.pace = `${ms.toFixed(1)}ms step ${v.step}${v.ease ? ' eased' : ''}${v.rest ? ' rest' : ''}`;
  if (v.rest && !known.insist) return false;
  if (v.ease || known.ease) { gov.eased = true; gov.lastStep = gov.floor; gov.ease?.(); }
  // where the last page of this visit ended up counts too: it had longer to find out
  const step = Math.min(gov.lastStep, Math.max(v.step, known.step || 0));
  if (step !== gov.step || gov.eased) { gov.step = step; resize(true); }
  // on the slow side: the opening film plays to its end instead of handing over halfway
  if (gov.eased || v.step > at + 1) document.documentElement.classList.add('film-on');
  addEventListener('pagehide', () => remember({ step: gov.step, ease: gov.eased }));
  return true;
}

// Before anything is built: a small, plain sum for the card to do. A machine without a working graphics chip
// takes a hundred times longer over it than the weakest that can draw the place, so it is told apart in a blink
// instead of after half a minute of building. Everything in between is left to setPace.
export function hopeless(renderer, q) {
  if (remembered().insist) return false;
  const size = 384, rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false }), was = renderer.getRenderTarget();
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float k; varying vec2 v; void main(){ vec3 c = vec3(v, k); for (int i = 0; i < 96; i++) c = fract(sin(c.yzx * 7.31 + c.zxy * 3.17) * 1.7 + 0.1); gl_FragColor = vec4(c, 1.0); }',
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(), cam = new THREE.Camera(), px = new Uint8Array(4);
  mesh.frustumCulled = false; scene.add(mesh);
  let best = Infinity;
  try {
    for (let i = 0; i < 4; i++) {
      mat.uniforms.k.value = i * 0.1;
      const t = performance.now();
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
      if (i) best = Math.min(best, performance.now() - t); // the first one builds the shader
      if (best < 12) break;
    }
  } catch (e) { best = 0; }
  renderer.setRenderTarget(was); rt.dispose(); mat.dispose(); mesh.geometry.dispose();
  document.documentElement.dataset.probe = best.toFixed(1);
  return best > (q.old || q.profile === 'light' ? HOPELESS_MS : HOPELESS_CARD_MS);
}
