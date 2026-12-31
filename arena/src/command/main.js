// The Command Center page: you stand on the raised tier of a glass production booth high on the
// arena's upper ring, looking out over the producer's desk and the console wings, down through the
// glass to the stage, the rig and the crowd. Step 2a: the video side is fitted out and running.
import '../style.css';
import './style.css';
import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect,  ChromaticAberrationEffect,
} from 'postprocessing';
import { buildArena, buildEnvironment } from '../arena.js';
import { buildShow } from '../show.js';
import { fogUniforms } from '../materials.js';
import { setAccent } from '../textures.js';
import { powerAt } from '../choreography.js';
import { detectQuality, Governor, floorStep } from '../quality.js';
import { createReflection } from '../reflection.js';
import { GrainEffect, SharpenEffect, edgeSmoothing } from '../effects.js';
import { warmScene, warmPasses } from '../warm.js';
import { setPace, hopeless, remembered, remember } from '../pace.js';
import { buildRoom, BOOTH, ROOM } from './room.js';
import { createFeeds } from './feeds.js';
import { buildStations } from './stations.js';
import { mergeStatic } from './merge.js';
import { buildDepth } from './depth.js';
import { buildDesks } from './desks.js';
import { initBriefs } from './briefs.js';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { seamAll } from '../seam.js';
import { initContact } from '../contact.js';

// buttons and menu links: words on a line of light, glass rising on hover
seamAll();
initContact();

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const NET = !TEST && params.get('pace') !== '0'; // ?pace=0: no self-test, no still (for checks on machines without a graphics card)
const REDUCED = params.has('reduced') || (matchMedia('(prefers-reduced-motion: reduce)').matches && !params.has('motion'));
const MOTION = !REDUCED;
const ACCENT = { hex: 0x9d00ff, css: '#9d00ff' };

const html = document.documentElement;
if (TEST) html.classList.add('cc-test'); // screenshots: no fade-in (the test page doesn't run the animation loop)
html.style.setProperty('--accent', ACCENT.css);

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));

let briefsUI = null;
function fallback(reason) {
  html.classList.add('no-gl');
  html.dataset.fallback = reason;
  // the briefs still open without the 3D, straight from the desk buttons
  if (briefsUI) briefsUI.useGl(false);
  else briefsUI = initBriefs({ gl: false });
}

// Where you stand. Room coordinates for the eye, world coordinates for the point you look at.
function shot(aspect) {
  const tall = aspect < 0.9;
  if (tall) return { tall, eye: new THREE.Vector3(0, ROOM.tierH + 1.8, 2.5), look: new THREE.Vector3(0, 7.2, 0), fov: 72 };
  // narrow landscape windows widen the lens so the console wings stay in frame
  const fov = Math.max(58, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(46)) / Math.max(aspect, 0.9))));
  return { tall, eye: new THREE.Vector3(0, ROOM.tierH + 1.5, 2.3), look: new THREE.Vector3(0, 7.6, 0), fov: Math.min(fov, 68) };
}

async function boot() {
  const q = detectQuality(params);
  // built-in graphics on a big monitor: start at about 2.6 million pixels rather than full size and
  // let the governor work from there (the screens' text is drawn by the browser, so stays sharp)
  if (TEST && params.has('dpr')) q.dpr = Number(params.get('dpr')); // simulate a reduced 3D resolution
  if (q.profile === 'light' && !TEST) q.dpr = Math.min(q.dpr, Math.max(0.7, Math.sqrt(2.6e6 / Math.max(1, innerWidth * innerHeight))));
  if (q.profile === 'light') html.classList.add('lite');
  if (params.has('nogl')) return fallback('forced');
  if (!q.ok) return fallback(q.reason);
  if (q.software && !TEST && !params.has('force')) return fallback('software-renderer');
  if (remembered().rest && !TEST) return fallback('too-slow');

  const canvas = document.getElementById('gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
  } catch (e) {
    return fallback('renderer-failed');
  }
  if (NET && hopeless(renderer, q)) {
    remember({ rest: 1 });
    renderer.dispose(); renderer.forceContextLoss();
    html.classList.add('lite');
    return fallback('too-slow');
  }
  renderer.debug.checkShaderErrors = TEST; // asking stops the page until every shader is built
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.localClippingEnabled = true; // reflections in the glass are clipped to their pane
  const halfFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const bufferType = halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(fogUniforms.uFogColor.value.getHex(), fogUniforms.uFogDensity.value);
  scene.background = fogUniforms.uFogColor.value.clone();
  scene.environment = buildEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 420);
  camera.layers.enable(1);

  await Promise.race([
    Promise.all([document.fonts.load('800 100px "Archivo HR"'), document.fonts.load('500 20px "Plex Mono HR"')]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});

  setAccent(ACCENT.css);
  const arena = buildArena({ quality: q, renderer, accent: ACCENT, booths: false });
  scene.add(arena.root);
  // the tournament's own stage, people and trophy, seen through the glass and on the camera feeds
  const show = await buildShow({ scene, arena, renderer, quality: q, accent: ACCENT, type: bufferType, far: true });
  // the booth is its own scene, drawn over the arena: the arena's lights (a blue rim light that
  // ignores walls) stay outside, and the room's lights and reflections stay inside
  const room = buildRoom({ accent: ACCENT.hex, renderer, light: q.profile === 'light' });
  const roomScene = new THREE.Scene();
  roomScene.add(room.root);
  roomScene.environment = room.env;
  // live camera feeds of the arena for the booth's monitors, and the equipment that shows them
  const feeds = createFeeds({ renderer, scene, arena, quality: q, type: bufferType, people: show.people });
  const stations = buildStations({ room, feeds, quality: q, accentCss: ACCENT.css });
  // air, light and weight: shafts, haze at the glass, dust in and out of focus, contact shadows
  const depth = buildDepth({ room, placed: stations.placed, quality: q, accent: ACCENT.hex });
  // the three workstations you can step up to: camera poses, markers, hover glow, pointer volumes
  const desks = buildDesks({ room, accent: ACCENT.hex });
  let hoverKey = null;
  // everything that never moves becomes one mesh per material: same picture, far fewer draw calls
  const merged = mergeStatic(room.root);

  // The screens' text and graphics are drawn by the browser, each canvas placed exactly over its 3D
  // screen with a CSS 3D transform from the same camera: razor sharp at any 3D resolution. The live
  // camera pictures stay in the 3D scene underneath.
  const css = new CSS3DRenderer();
  css.domElement.className = 'cc-screens';
  css.domElement.setAttribute('aria-hidden', 'true');
  canvas.after(css.domElement);
  const cssScene = new THREE.Scene();
  roomScene.updateMatrixWorld(true);
  const domScreens = stations.screens.filter((s) => s.element).map((s) => {
    s.element.classList.add('cc-screen');
    const obj = new CSS3DObject(s.element);
    obj.matrixAutoUpdate = false;
    const k = s.worldW / s.element.width;
    obj.matrix.copy(s.over.matrixWorld).multiply(new THREE.Matrix4().makeScale(k, k, k));
    cssScene.add(obj);
    return obj;
  });
  cssScene.updateMatrixWorld(true);
  // test only: ?hide=glass,refl,strips,lit,desk hides parts of the room from the first frame
  if (TEST && params.get('hide')) {
    const hide = params.get('hide').split(',');
    room.root.traverse((o) => {
      if (!o.isMesh && !o.isLight) return;
      const t = o.material?.type;
      if (hide.includes('glass') && t === 'ShaderMaterial' && o.renderOrder === 10) o.visible = false;
      if (hide.includes('refl') && o.renderOrder === 11) o.visible = false;
      if (hide.includes('strips') && t === 'ShaderMaterial' && o.renderOrder === 0) o.visible = false;
      if (hide.includes('lit') && (t === 'MeshStandardMaterial' || t === 'MeshPhysicalMaterial')) o.visible = false;
      if (hide.includes('phys') && t === 'MeshPhysicalMaterial') o.visible = false;
      if (hide.includes('lights') && o.isLight) o.visible = false;
    });
  }

  const reflection = createReflection(renderer, { type: bufferType });
  const floorU = arena.floor.material.uniforms;
  const reflHide = [];
  if (q.reflHide) reflHide.push(...arena.anim.beams.map((b) => b.beam), arena.anim.pedestalBeam, arena.anim.flares, arena.anim.crowd, ...arena.anim.hazes.map((h) => h.mesh));
  // phones: from up here the floor only mirrors the rig's light. People, desks and barricades in it were most
  // of what a phone had to draw and could not be made out.
  if (q.mobile) reflHide.push(show.stage.root, show.venue.root, show.people);
  if (q.cheap) {
    arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uCheap.value = 1; });
    arena.anim.pedestalBeam.material.uniforms.uCheap.value = 1;
    arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uCheap.value = 1; });
    floorU.uCheap.value = 1;
  }
  floorU.uTexMatrix.value = reflection.textureMatrix;

  // ?msaa=0 for headless screenshots: the software renderer drops large multisampled frames
  const msaa = params.has('msaa') ? Number(params.get('msaa')) : q.msaa;
  const composer = new EffectComposer(renderer, { frameBufferType: bufferType, multisampling: msaa });
  composer.addPass(new RenderPass(scene, camera));
  const roomPass = new RenderPass(roomScene, camera);
  roomPass.clearPass.enabled = false;
  roomPass.ignoreBackground = true;
  composer.addPass(roomPass);
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.0, luminanceSmoothing: 0.3, intensity: 0.8, radius: 0.6, levels: 7, resolutionScale: q.bloomScale });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.6 });
  // the main site's lens: a touch of colour fringing toward the edges of the frame
  const ca = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.00022, 0.00014), radialModulation: true, modulationOffset: 0.45 });
  composer.addPass(new EffectPass(camera, bloom, tone, vignette, ca));
  if (q.smaa) composer.addPass(new EffectPass(camera, edgeSmoothing()));
  const sharpBase = q.mobile ? 0.3 : 0.45;
  const sharpen = new SharpenEffect({ amount: sharpBase });
  const finish = new EffectPass(camera, sharpen, new GrainEffect({ amount: 0.02, haze: 1 }));
  finish.dithering = true;
  composer.addPass(finish);

  let raf = 0;
  // ---------- sizing ----------
  let viewH = innerHeight;
  let lastW = 0;
  let lastH = 0;
  let pendingResize = 0;
  let view = shot(innerWidth / innerHeight);
  const gov = new Governor(() => { pendingResize = 2; }, q.targetMs, TEST ? 0 : q.startStep, q.lastStep, NET ? { ease: easeOff, rest: toStill, floor: floorStep(q.dpr, q.mobile, 0.5) } : {});
  // near this machine's limit, and past it: as on the home page (main.js)
  let eased = false, resting = false;
  function easeOff() {
    eased = true;
    q.reflEvery = 8;
    if (composer.multisampling) composer.multisampling = 0;
    arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uCheap.value = 1; });
    arena.anim.pedestalBeam.material.uniforms.uCheap.value = 1;
    arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uCheap.value = 1; });
    floorU.uCheap.value = 1;
    show.ease();
  }
  function toStill() {
    if (resting || remembered().insist) return;
    resting = true;
    remember({ rest: 1 });
    cancelAnimationFrame(raf);
    html.classList.add('lite');
    html.classList.remove('gl-ready');
    fallback('too-slow');
    setTimeout(() => { renderer.dispose(); renderer.forceContextLoss(); }, 1200);
  }
  // the booth is heavier than the home page: except on the strongest cards, a PC starts one step below its
  // usual resolution and earns the rest back when frames keep up, rather than starting too high and dropping
  if (!q.mobile && !q.ultra && q.profile === 'full' && !TEST) gov.step = Math.min(q.lastStep, Math.max(1, q.startStep));
  function resize(force = false) {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    if (!force && w === lastW && Math.abs(h - lastH) < 2) return;
    lastW = w;
    lastH = h;
    const dpr = q.dpr * gov.current.res;
    renderer.setPixelRatio(dpr);
    composer.setSize(w, h, false);
    camera.aspect = w / h;
    view = shot(w / h);
    camera.updateProjectionMatrix(); // the field of view itself is set each frame by placeCamera
    // the arena floor is only seen through the glass here: its mirror can be smaller than on the home page
    reflection.setSize(w * dpr, h * dpr, q.refl * 0.7 * gov.current.refl);
    floorU.tRefl.value = reflection.sharp;
    floorU.tReflBlur.value = reflection.blurred;
    viewH = h * dpr;
    // drawn below the screen's own resolution: sharpen more, in step with how far below
    const scale = dpr / (window.devicePixelRatio || 1);
    sharpen.uniforms.get('uSharp').value = sharpBase + Math.max(0, 1 - scale) * 0.7;
    css.setSize(w, h);
  }
  resize(true);
  addEventListener('resize', () => { pendingResize = Math.max(pendingResize, 1); });

  // the eye: a person standing at the producer's desk, breathing, glancing where the pointer goes
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const LOOK_YAW = 0.26;
  const LOOK_PITCH = 0.09;
  if (matchMedia('(pointer: fine)').matches && MOTION) {
    addEventListener('pointermove', (e) => {
      pointer.tx = (e.clientX / innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
  }
  const eyeW = new THREE.Vector3();
  const titleEl = document.getElementById('cc-title');
  let lastTilt = '';
  function tiltTitle(time) {
    // the heading sits in the room: it turns a few degrees with the pointer and the drift of the view
    if (cam.open) return; // hidden while a desk is open
    const m = MOTION ? 1 : 0;
    const ry = 7 + m * (pointer.x * 6 + Math.sin(time * 0.05) * 3);
    const rx = 4 + m * (-pointer.y * 3);
    const t = `perspective(900px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg)`;
    if (t !== lastTilt && titleEl) { titleEl.style.transform = t; lastTilt = t; }
  }
  // The camera: the overview (standing at the producer's desk, breathing, glancing where the pointer
  // goes) or one of the desks. Every request glides from wherever the camera is to the new pose
  // (1.3 s, a slight crane lift on the way); reduced motion cuts instead.
  // 1.7 s with a sine ease: a peak of ~3.6 m/s on the longest move (the wing desks), gentle at both ends
  const GLIDE = 1.95; // v2: the overview stands further back, so the move is longer
  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
  const cam = { open: null, k: 1, start: null, from: null, doneAt: -1e9 };
  const cur = { eye: new THREE.Vector3(), fov: 60 };
  const tgt = { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 60, yaw: 0, pitch: 0 };
  const tmpPose = { eye: new THREE.Vector3(), look: new THREE.Vector3() };
  function targetPose(time, out) {
    const m = MOTION ? 1 : 0;
    if (!cam.open) {
      out.eye.copy(view.eye).add(room.root.position);
      // a slow drift across the tier, so the desks, the glass frames and the arena slide past each other
      const drift = view.tall ? 0.05 : 0.16; // phones: a narrow frame, so a smaller drift
      out.eye.x += m * (Math.sin(time * 0.05) * drift + Math.sin(time * 0.17) * 0.03 + pointer.x * 0.2);
      out.eye.z += m * Math.sin(time * 0.037 + 1.3) * 0.08;
      out.eye.y += m * (Math.sin(time * 0.23) * 0.012);
      out.look.copy(view.look);
      out.fov = view.fov;
      // v2 look-around: the view turns with the pointer (or a finger drag) like turning your head:
      // up to ~15 degrees each way, ~5 up and down. Kept small so it stays a booth, not a game.
      out.yaw = -m * (pointer.x * LOOK_YAW + Math.sin(time * 0.09) * 0.006);
      out.pitch = -m * pointer.y * LOOK_PITCH;
      return out;
    }
    // at a desk the view holds still while you read (moving the mouse to the brief must not swing it);
    // only a very slow breath remains
    const p = desks.pose(cam.open, view.tall);
    out.eye.copy(p.eye).add(room.root.position);
    out.eye.x += m * Math.sin(time * 0.05) * 0.015;
    out.eye.y += m * Math.sin(time * 0.23) * 0.004;
    out.look.copy(p.look).add(room.root.position);
    out.fov = p.fov;
    out.yaw = 0;
    out.pitch = 0;
    return out;
  }
  function requestDesk(key, instant = false) {
    key = key || null;
    if (key === cam.open) return;
    cam.from = { eye: cur.eye.clone(), quat: camera.quaternion.clone(), fov: cur.fov };
    cam.open = key;
    cam.k = instant || !MOTION ? 1 : 0;
    cam.start = null;
    dispatchEvent(new CustomEvent('cc-desk', { detail: { key } }));
  }
  addEventListener('cc-desk-request', (e) => requestDesk(e.detail?.key, e.detail?.instant));

  // ---------- v2: walk the room ----------
  // The wheel (or a swipe up/down, or the arrow / page keys) steps through the stops: the overview,
  // then each desk in turn, and back. It only asks for a desk the same way a button does
  // ('cc-desk-request'), so the briefs, focus and deep links behave exactly as before.
  const STOPS = [null, 'live-content', 'marketing', 'logistics'];
  let stepAt = -1e9;
  let wheelSum = 0;
  let wheelAt = 0;
  function step(dir) {
    const now = performance.now();
    if (now - stepAt < 900) return false; // let the glide get most of the way before the next step
    const i = STOPS.indexOf(cam.open);
    const j = Math.min(STOPS.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir));
    if (j === i) return false;
    stepAt = now;
    document.documentElement.classList.add('cc-toured');
    dispatchEvent(new CustomEvent('cc-desk-request', { detail: { key: STOPS[j] } }));
    return true;
  }
  // a brief that is taller than its box (small phones) scrolls first; the room moves once it hits its end
  function briefCanScroll(target, dir) {
    const el = target instanceof Element ? target.closest('.cc-brief') : null;
    if (!el || el.scrollHeight <= el.clientHeight + 2) return false;
    return dir > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 2;
  }
  // One wheel gesture = one step. A trackpad flick or a free-spinning wheel keeps sending events for a
  // second or more (and can end with a few in the other direction); without this the room skipped past
  // the first desk or bounced off it. The gesture ends when the wheel has been quiet for 220 ms.
  let gestureStepped = false;
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || briefCanScroll(e.target, Math.sign(e.deltaY))) return;
    const now = performance.now();
    if (now - wheelAt > 220) { wheelSum = 0; gestureStepped = false; } // a new gesture
    wheelAt = now;
    if (gestureStepped) return;
    wheelSum += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
    if (Math.abs(wheelSum) >= 40) { step(Math.sign(wheelSum)); gestureStepped = true; wheelSum = 0; }
  }, { passive: true });
  addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t instanceof Element && t.closest('input, textarea, select, [contenteditable]')) return;
    const dir = (e.key === 'ArrowDown' || e.key === 'PageDown') ? 1 : (e.key === 'ArrowUp' || e.key === 'PageUp') ? -1 : 0;
    if (!dir || briefCanScroll(document.querySelector('.cc-brief:not([hidden])'), dir)) return;
    if (step(dir)) e.preventDefault();
  });
  // touch: a swipe up or down walks the room; a sideways drag turns the view
  {
    let t0 = null;
    addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      const onUi = e.target instanceof Element && e.target.closest('a, button, header');
      t0 = e.touches.length === 1 && !onUi ? { x: t.clientX, y: t.clientY, tx: pointer.tx, ty: pointer.ty, target: e.target } : null;
    }, { passive: true });
    addEventListener('touchmove', (e) => {
      if (!t0 || !MOTION || cam.open) return;
      const t = e.touches[0];
      const dx = t.clientX - t0.x;
      if (Math.abs(dx) > 8) pointer.tx = Math.min(1, Math.max(-1, t0.tx - (dx / innerWidth) * 2.4));
    }, { passive: true });
    addEventListener('touchend', (e) => {
      if (!t0) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - t0.x;
      const dy = t.clientY - t0.y;
      const dir = dy < 0 ? 1 : -1;
      if (Math.abs(dy) > 56 && Math.abs(dy) > Math.abs(dx) * 1.3 && !briefCanScroll(t0.target, dir)) step(dir);
      t0 = null;
    }, { passive: true });
  }
  // the camera's turn is a rotation between two orientations (slerp), so it turns at an even rate
  // however the look point and the eye move; the eye travels a straight line with a slight lift
  const qTo = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const mLook = new THREE.Matrix4();
  const AX_X = new THREE.Vector3(1, 0, 0);
  const AX_Y = new THREE.Vector3(0, 1, 0);
  function orientation(p, out) {
    mLook.lookAt(p.eye, p.look, camera.up);
    out.setFromRotationMatrix(mLook);
    out.multiply(qTmp.setFromAxisAngle(AX_Y, p.yaw)).multiply(qTmp.setFromAxisAngle(AX_X, p.pitch));
    return out;
  }
  function placeCamera(time) {
    targetPose(time, tgt);
    orientation(tgt, qTo);
    if (cam.k < 1) {
      if (cam.start === null) cam.start = time;
      cam.k = clamp01((time - cam.start) / GLIDE);
      if (cam.k >= 1) cam.doneAt = time;
    }
    if (cam.k >= 1 || !cam.from) {
      camera.position.copy(tgt.eye);
      camera.quaternion.copy(qTo);
      cur.fov = tgt.fov;
    } else {
      const e = ease(cam.k);
      const f = cam.from;
      camera.position.lerpVectors(f.eye, tgt.eye, e); // a straight line: no bob on the way
      camera.quaternion.slerpQuaternions(f.quat, qTo, e);
      cur.fov = f.fov + (tgt.fov - f.fov) * e;
    }
    cur.eye.copy(camera.position);
    if (Math.abs(camera.fov - cur.fov) > 1e-4) { camera.fov = cur.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  // pointing at a desk lights it; clicking it walks you there; clicking the room walks you back
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pointerMoved = false;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const deskAt = (x, y) => { ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); return desks.hitTest(ray); };
  if (finePointer) {
    canvas.addEventListener('pointermove', (e) => { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); pointerMoved = true; }, { passive: true });
    canvas.addEventListener('pointerleave', () => { hoverKey = null; canvas.style.cursor = ''; });
  }
  canvas.addEventListener('click', (e) => {
    const key = deskAt(e.clientX, e.clientY);
    if (key) requestDesk(key);
    else if (cam.open) requestDesk(null);
  });
  // the markers over the desks follow the camera; they step aside while a desk is open, and on
  // phones (the buttons under the heading do the job there)
  let markerHover = null;
  const markerEls = new Map([...document.querySelectorAll('.cc-marker')].map((el) => [el.dataset.desk, el]));
  for (const [key, el] of markerEls) {
    el.addEventListener('pointerenter', () => { markerHover = key; });
    el.addEventListener('pointerleave', () => { if (markerHover === key) markerHover = null; });
  }
  const mv = new THREE.Vector3();
  const markerSig = new Map();
  function updateMarkers() {
    const show = !cam.open && cam.k >= 1 && !view.tall;
    for (const [key, el] of markerEls) {
      desks.anchorWorld(key, mv).project(camera);
      const hot0 = key === (hoverKey || markerHover);
      // v2: a label shows only while the pointer is on its desk
      const on = show && hot0 && mv.z < 1 && Math.abs(mv.x) < 0.96 && Math.abs(mv.y) < 0.92;
      const x = Math.round((mv.x * 0.5 + 0.5) * innerWidth);
      const y = Math.round((-mv.y * 0.5 + 0.5) * innerHeight);
      const hot = key === (hoverKey || markerHover);
      const sig = `${on}|${x}|${y}|${hot}`;
      if (markerSig.get(key) === sig) continue;
      markerSig.set(key, sig);
      el.classList.toggle('is-on', on);
      el.classList.toggle('is-hot', hot);
      if (on) el.style.transform = `translate3d(${x - 11}px, ${y - 15}px, 0)`;
    }
  }
  function updateHover() {
    if (!pointerMoved) return;
    pointerMoved = false;
    ray.setFromCamera(ndc, camera);
    hoverKey = desks.hitTest(ray);
    canvas.style.cursor = hoverKey && hoverKey !== cam.open ? 'pointer' : '';
  }

  // ---------- frame ----------
  let reflFrame = 0;
  let primeFeeds = true;
  function renderFrame({ time, elapsed, dt }) {
    pointer.x = damp(pointer.x, pointer.tx, 2.2, dt);
    pointer.y = damp(pointer.y, pointer.ty, 2.2, dt);
    placeCamera(time);
    updateHover();
    tiltTitle(time);
    // the show below is already running when you arrive
    const power = powerAt(elapsed + 8, !MOTION);
    arena.update({ time, power, motion: MOTION ? 1 : 0, camera, viewHeight: viewH, pixelRatio: renderer.getPixelRatio() });
    show.update({ time, dt, power, camera, motion: MOTION ? 1 : 0 });
    if (primeFeeds) { feeds.prime(time); }
    // a struggling device drops to one camera feed a frame before giving up more resolution
    // while the camera glides the live feeds hold their last frame (1.7 s, nobody notices), so every
    // frame of the move costs the same and a little less. (The floor mirror keeps its usual cadence:
    // its projection is anchored in the world, so a mirror a few frames old still lines up.)
    const gliding = cam.k < 1;
    const sw = feeds.update(time, { cam: camera, budget: gliding || (eased && reflFrame % 3) ? 0 : gov.step >= 2 ? 1 : undefined });
    stations.update({ time, dt, sw, crowd: power.waveOn || 0, force: primeFeeds });
    primeFeeds = false;
    room.update({ time, camera, clear: 1, lightsOn: 1 });
    desks.update({ dt, hover: hoverKey || markerHover, open: cam.open });
    updateMarkers();
    depth.update({ time, camera, viewH });
    arena.anim.dust.material.uniforms.uFocus.value = 44;
    arena.anim.dust.material.uniforms.uAperture.value = 30 * (viewH / 1000);
    scene.updateMatrixWorld();
    reflFrame++;
    if (!window.__noRefl && (reflFrame % Math.max(q.mobile || q.profile === 'light' ? 4 : 2, q.reflEvery) === 0 || reflFrame < 3)) reflection.update(scene, camera, arena.floor, reflHide);
    composer.render(dt);
    css.render(cssScene, camera);
  }

  let statsEl = null;
  if (location.hash.includes('stats') || params.has('stats')) {
    statsEl = document.createElement('div');
    statsEl.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:60;font:500 12px/1.4 ui-monospace,monospace;color:#e7d8ff;background:rgba(0,0,0,.75);padding:8px 10px;border-radius:8px;pointer-events:none;white-space:pre';
    document.body.appendChild(statsEl);
  }
  let fps = 60;
  let statsAt = 0;
  let last = performance.now();
  let start = null;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dtMs = now - last;
    last = now;
    const dt = Math.min(0.1, Math.max(0.001, dtMs / 1000));
    if (pendingResize) { const force = pendingResize === 2; pendingResize = 0; resize(force); }
    if (start === null) start = now;
    renderFrame({ time: now / 1000, elapsed: (now - start) / 1000, dt });
    // no resolution change during a glide or in the second after it (a resize stalls a frame)
    if (cam.k >= 1 && now / 1000 - cam.doneAt > 1) gov.sample(dtMs, now);
    if (statsEl && dtMs > 0) {
      fps = fps * 0.94 + (1000 / dtMs) * 0.06;
      if (now - statsAt > 400) {
        statsAt = now;
        const size = renderer.getDrawingBufferSize(new THREE.Vector2());
        statsEl.textContent = `${fps.toFixed(0)} fps\n${size.x}x${size.y}\n${q.ultra ? 'ultra' : q.profile} · screen ${(1000 / gov.refresh).toFixed(0)} Hz · step ${gov.step} · ${renderer.info.render.calls} calls\n${q.gpu.slice(0, 48)}\npace ${html.dataset.probe || "-"}ms · ${html.dataset.pace || '-'}${gov.eased ? ' · eased' : ''}\nbuild ${__BUILD__}`;
      }
    }
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (resting) return;
    cancelAnimationFrame(raf);
    html.classList.remove('gl-ready');
    fallback('context-lost');
  });
  document.addEventListener('visibilitychange', () => {
    if (TEST || resting) return;
    if (document.hidden) cancelAnimationFrame(raf);
    else { last = performance.now(); raf = requestAnimationFrame(loop); }
  });

  briefsUI = initBriefs({ gl: true });
  placeCamera(0);
  // prepared in the form they are drawn in, so the first look round the room does not stop to build shaders
  await Promise.all([warmScene(renderer, composer.inputBuffer, scene, camera), warmScene(renderer, composer.inputBuffer, roomScene, camera), warmPasses(renderer, composer, camera)]);
  if (!TEST) {
    renderFrame({ time: 1, elapsed: 1, dt: 1 / 60 });
    const ready = await setPace({ renderer, gov, q, resize, draw: (i) => renderFrame({ time: 1 + i / 60, elapsed: 1, dt: 1 / 60 }) });
    if (!ready) return toStill();
    pendingResize = 0;
    primeFeeds = true;
  }
  html.classList.add('gl-ready');
  if (TEST) {
    window.__hr = {
      quality: q,
      scene,
      roomScene,
      room,
      arena,
      merged,
      domScreens: domScreens.length,
      feeds,
      stations,
      bloom,
      composer,
      renderer,
      // debugging: render the raw scene to a float target and report pixels that are not finite
      scan() {
        const w = window.__scanW || 400; const h = Math.round(w / camera.aspect);
        const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
        renderer.setRenderTarget(rt);
        renderer.render(scene, camera);
        renderer.autoClear = false; renderer.render(roomScene, camera); renderer.autoClear = true;
        renderer.setRenderTarget(null);
        const buf = new Float32Array(w * h * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
        let bad = 0; let max = 0; const where = [];
        for (let i = 0; i < w * h; i++) {
          for (let c = 0; c < 3; c++) {
            const v = buf[i * 4 + c];
            if (!Number.isFinite(v) || v < 0) { bad++; if (where.length < 6) where.push([i % w, h - 1 - Math.floor(i / w), v]); break; }
            if (v > max) { max = v; window.__maxAt = [i % w, h - 1 - Math.floor(i / w)]; }
          }
        }
        rt.dispose();
        return { bad, max, where, w, h };
      },
      pick(x, y) {
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2(x, y), camera);
        return ray.intersectObjects(scene.children, true).slice(0, 4).map((h) => [h.object.name || h.object.type, h.object.material?.type, h.distance.toFixed(2)]);
      },
      pointer(x, y) { pointer.x = pointer.tx = x; pointer.y = pointer.ty = y; },
      desks,
      hover(key) { hoverKey = key; },
      open(key, { instant = false } = {}) { requestDesk(key, instant); },
      close({ instant = false } = {}) { requestDesk(null, instant); },
      cameraState() { return { eye: cur.eye.toArray(), target: tgt.eye.toArray(), quat: camera.quaternion.toArray(), open: cam.open, k: cam.k }; },
      // where a desk's marker lands on screen, in normalised device coordinates
      project(key) { const v = desks.anchorWorld(key).project(camera); return [v.x, v.y, v.z]; },
      hitAt(x, y) { const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x, y), camera); return desks.hitTest(ray); },
      // ---- realism lab (test only): hand the room to an offline renderer ----
      roomVisible(v) { room.root.visible = v; css.domElement.style.visibility = v ? '' : 'hidden'; },
      async exportRoom() {
        const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
        const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
        roomScene.updateMatrixWorld(true);
        const meta = { strips: {}, rects: {}, points: [], hemi: null, screens: [], aspect: camera.aspect, fov: camera.fov };
        const restore = [];
        const hide = (o) => { if (o.visible) { o.visible = false; restore.push(() => { o.visible = true; }); } };
        const extras = new THREE.Group();
        let n = 0;
        const visit = (o) => {
          if (o.name === 'depth' || o.name === 'desks' || !o.visible) return hide(o); // whole branch left out
          if (o.isRectAreaLight) {
            const name = `RECT_${n++}`;
            const m = new THREE.Mesh(new THREE.PlaneGeometry(o.width, o.height), new THREE.MeshBasicMaterial());
            m.name = name; o.updateMatrixWorld(true); m.applyMatrix4(o.matrixWorld); extras.add(m);
            meta.rects[name] = { color: o.color.toArray(), intensity: o.intensity };
          } else if (o.isPointLight) {
            meta.points.push({ pos: o.getWorldPosition(new THREE.Vector3()).toArray(), color: o.color.toArray(), intensity: o.intensity, distance: o.distance });
          } else if (o.isHemisphereLight) {
            meta.hemi = { sky: o.color.toArray(), ground: o.groundColor.toArray(), intensity: o.intensity };
          }
          if (!o.isMesh && !o.isPoints) return;
          if (o.isPoints || o.renderOrder === 11 || !o.visible) return hide(o);
          const mat = o.material;
          // textures the exporter cannot read (live camera feeds, data textures) are left out
          for (const k of ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'bumpMap', 'emissiveMap', 'alphaMap', 'aoMap']) {
            const t = mat && mat[k];
            const img = t && t.image;
            if (t && !(img instanceof HTMLCanvasElement || img instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap))) {
              if (k === 'map' && mat.isMeshBasicMaterial) return hide(o);
              mat[k] = null; restore.push(() => { mat[k] = t; mat.needsUpdate = true; });
            }
          }
          if (o.isInstancedMesh) {
            const parts = [];
            const mx = new THREE.Matrix4();
            for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mx); const g = o.geometry.clone(); g.applyMatrix4(mx); parts.push(g); }
            const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ color: 0x1a8f3a }));
            m.name = `INST_${n++}`; m.applyMatrix4(o.matrixWorld); extras.add(m);
            return hide(o);
          }
          if (mat && mat.isShaderMaterial) {
            const name = `${o.renderOrder === 10 ? 'GLASS' : 'STRIP'}_${n++}`;
            const m = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial());
            m.name = name; m.applyMatrix4(o.matrixWorld); extras.add(m);
            if (o.renderOrder !== 10 && mat.uniforms.uColor) meta.strips[name] = { color: mat.uniforms.uColor.value.toArray(), intensity: mat.uniforms.uIntensity ? mat.uniforms.uIntensity.value : 1 };
            return hide(o);
          }
        };
        const walk = (o) => { const kids = [...o.children]; if (visit(o) === undefined && o.visible) kids.forEach(walk); };
        walk(room.root);
        for (const sc of stations.screens) {
          const name = `SCREEN_${n++}`;
          const m = new THREE.Mesh(sc.over.geometry, new THREE.MeshBasicMaterial());
          m.name = name; m.applyMatrix4(sc.over.matrixWorld); extras.add(m);
          meta.screens.push(name);
          hide(sc.over);
        }
        const cam = camera.clone(); cam.name = 'CAM'; camera.updateMatrixWorld(true);
        cam.matrix.copy(camera.matrixWorld); cam.matrix.decompose(cam.position, cam.quaternion, cam.scale);
        const buf = await new GLTFExporter().parseAsync([room.root, extras, cam], { binary: true, onlyVisible: true, maxTextureSize: 2048 });
        restore.forEach((f) => f());
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return { glb: btoa(bin), meta };
      },
      renderAt({ t = 6, frames = 3, prime = true } = {}) {
        if (prime) primeFeeds = true;
        for (let i = 0; i < frames; i++) renderFrame({ time: t + i / 60, elapsed: t + i / 60, dt: 1 / 60 });
        return renderer.info.render.calls;
      },
    };
    window.__hrReady = true;
    return;
  }
  raf = requestAnimationFrame(loop);
}

boot().catch((e) => {
  console.error(e);
  fallback('boot-error');
});
