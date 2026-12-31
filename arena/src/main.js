import * as THREE from 'three';
import Lenis from 'lenis';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect, ChromaticAberrationEffect, BlendFunction,
} from 'postprocessing';
import { buildArena, buildEnvironment } from './arena.js';
import { buildShow } from './show.js';
import { N8AOPostPass } from 'n8ao';
import { fogUniforms } from './materials.js';
import { GlassPass, paneGeometry, glassMaterial, screenContentMaterial } from './glass.js';
import { makeScreenTexture, setAccent } from './textures.js';
import { placeCamera, powerAt, placeScreen, serviceState, KEYS, PRIZE } from './choreography.js';
import { detectQuality, Governor, floorStep } from './quality.js';
import { createReflection } from './reflection.js';
import { walkCamera, walkPower, walkZ, WALK } from './walkout.js';
import { buildWalkFx } from './walkfx.js';
import { walkoutState, filmOver } from './walkout-ui.js';
import { warmScene, warmPasses, warmTextures, breathe } from './warm.js';
import { setPace, hopeless, remembered, remember } from './pace.js';
import { GrainEffect, SharpenEffect, edgeSmoothing } from './effects.js';
import { TemporalPass, SPINS } from './temporal.js';
import { seamAll } from './seam.js';
import { initContact } from './contact.js';
import { fillCounts } from './tournament/teams.js';
import still from './tournament/gate.webp?url';
import stillPhone from './tournament/gate-phone.webp?url';

// buttons and menu links: words on a line of light, glass rising on hover
seamAll();
initContact();
fillCounts();

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const NET = !TEST && params.get('pace') !== '0'; // ?pace=0: no self-test, no still (for checks on machines without a graphics card)
if (params.has('poster')) document.documentElement.classList.add('posterize');
const REDUCED = params.has('reduced') || (matchMedia('(prefers-reduced-motion: reduce)').matches && !params.has('motion'));
const MOTION = !REDUCED;
// Second colour: ultraviolet #9d00ff by default (owner's pick, option H, 2026-11-27). Compare others with
// ?accent=name or, inside the artifact viewer, #name (e.g. #purple). #blue = blue only.
const ACCENTS = {
  magenta: { hex: 0xff3d9a, css: '#ff3d9a' },
  purple: { hex: 0xc04bff, css: '#c04bff' },
  electric: { hex: 0xb41fff, css: '#b41fff' },
  ultraviolet: { hex: 0x9d00ff, css: '#9d00ff' },
  hot: { hex: 0xcc00ff, css: '#cc00ff' },
  violet: { hex: 0x8f5bff, css: '#8f5bff' },
  gold: { hex: 0xffb547, css: '#ffb547' },
  aqua: { hex: 0x2ff3d2, css: '#2ff3d2' },
  blue: null,
};
const accentKey = [params.get('accent'), location.hash.slice(1)].find((k) => k && k in ACCENTS) || 'ultraviolet';
const ACCENT = ACCENTS[accentKey];
if (ACCENT) document.documentElement.style.setProperty('--accent', ACCENT.css);
const html = document.documentElement;
// page-level diagnostics (see the canvas ones in boot): #noblur drops the frosted blur behind glass UI,
// #flat drops the title's depth shadows
const PAGE_DIAG = new Set(location.hash.slice(1).split(/[-+_,]/));
if (PAGE_DIAG.has('noblur')) html.classList.add('diag-noblur');
if (PAGE_DIAG.has('flat')) html.classList.add('diag-flat');
const probe = document.querySelector('.probe');
const svcEls = [...document.querySelectorAll('.svc')];

// Command Center: the way up into the Command Center room (command.html). A plain click plays the fly-up
// (the camera rises into the rafters while the hand-off layer lights up), then the room loads. Modified
// clicks (new tab, new window) and visits without JavaScript simply follow the link.
const PORTAL_URL = './command.html';
const PORTAL_MS = MOTION ? 1700 : 420;
let portalStart = 0; // performance.now() when the fly-up began; 0 when idle
let portalTimer = 0;
const _portalDir = new THREE.Vector3();
function prefetchPortal() {
  if (document.querySelector('link[data-portal]')) return;
  const l = document.createElement('link');
  l.rel = 'prefetch'; l.href = PORTAL_URL; l.dataset.portal = '';
  document.head.appendChild(l);
}
function goPortal(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (portalStart) return;
  prefetchPortal();
  portalStart = performance.now();
  document.documentElement.classList.add('portal-go');
  lenis?.stop();
  portalTimer = setTimeout(() => { location.href = PORTAL_URL; }, PORTAL_MS);
}
// The tournament page: fetched while this one rests, so the click goes straight in. Its page says what it needs.
let tourneyReady = false;
async function prefetchTourney() {
  if (tourneyReady || navigator.connection?.saveData) return;
  tourneyReady = true;
  try {
    const page = await (await fetch('./tournament.html', { priority: 'low' })).text();
    const need = [...page.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map((m) => m[1]);
    need.push(innerWidth / innerHeight < 0.9 ? stillPhone : still);
    for (const href of new Set(need)) {
      const l = document.createElement('link');
      l.rel = 'prefetch'; l.href = href;
      document.head.appendChild(l);
    }
  } catch (e) { tourneyReady = false; }
}
document.querySelectorAll('a[href*="tournament.html"]').forEach((a) => {
  a.addEventListener('pointerenter', prefetchTourney, { once: true });
  a.addEventListener('focus', prefetchTourney, { once: true });
  a.addEventListener('touchstart', prefetchTourney, { once: true, passive: true });
});
document.querySelectorAll('a.to-command').forEach((a) => {
  a.addEventListener('click', goPortal);
  a.addEventListener('pointerenter', prefetchPortal, { once: true });
  a.addEventListener('focus', prefetchPortal, { once: true });
});
// coming back from the Command Center (page restored from the back/forward cache): reset
addEventListener('pageshow', (e) => {
  if (!e.persisted || !portalStart) return;
  clearTimeout(portalTimer);
  portalStart = 0;
  document.documentElement.classList.remove('portal-go');
  lenis?.start();
});
// section titles light up as they arrive (light sweep + line, in CSS); they reset once fully gone so
// coming back lights them again
const svcTitles = svcEls.map((el) => el.querySelector('.solid'));
const closeTitle = document.querySelector('.close .solid');
if (closeTitle && 'IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => {
    if (e.intersectionRatio > 0.6) closeTitle.classList.add('lit');
    else if (!e.isIntersecting) closeTitle.classList.remove('lit');
  }, { threshold: [0, 0.6] }).observe(closeTitle);
} else if (closeTitle) closeTitle.classList.add('lit');
const heroEl = document.querySelector('.hero');
const giantEl = document.querySelector('.giant');
const faceEls = [...document.querySelectorAll('.giant .face')];
const progEl = document.querySelector('.menu-progress');
const navLinks = [...document.querySelectorAll('.menu a[data-section]')];
// the phone layout: narrow windows, and portrait ones (matches the 3D's phone framing, camera aspect < 0.9)
const mobileMQ = matchMedia('(max-width: 760px), (max-aspect-ratio: 9/10)');

// ---------- type fitting ----------
function fitGiant() {
  // Desktop: the title takes about half the width (capped by the window's height) and sits above the
  // intro, so the arena stays the picture. Phones keep the full-width stacked title.
  const desk = !mobileMQ.matches;
  document.querySelectorAll('.giant [data-fit]').forEach((el) => {
    if (!el.offsetParent && getComputedStyle(el).display === 'none') return;
    const parent = el.parentElement;
    if (getComputedStyle(parent).display === 'none') return;
    const avail = desk ? Math.min(heroEl.clientWidth * 0.5, innerHeight * 1.05) : parent.clientWidth;
    el.style.fontSize = '100px';
    const prev = el.style.display;
    el.style.display = 'inline-block';
    const w = el.getBoundingClientRect().width;
    el.style.display = prev;
    if (w > 0 && avail > 0) el.style.fontSize = `${(100 * avail) / w}px`;
  });
}
fitGiant();
document.fonts?.ready.then(fitGiant);
addEventListener('resize', fitGiant);

// ---------- scroll ----------
let unit = probe.offsetHeight || innerHeight;
let lenis = null;
if (MOTION && !TEST) {
  lenis = new Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.9, syncTouch: false, autoRaf: false });
}

// ---------- walkout intro ----------
let walkoutPaused = false;
document.addEventListener('hr-walkout', (e) => {
  if (e.detail === 'pause') walkoutPaused = true;
  if (e.detail === 'resume') walkoutPaused = false;
  if (e.detail === 'done') { walkoutPaused = false; lenis?.start(); window.scrollTo(0, 0); }
});
if (walkoutState() === 'playing') { walkoutPaused = true; lenis?.stop(); window.scrollTo(0, 0); }
function scrollToY(y) {
  if (lenis) lenis.scrollTo(y, { duration: 1.8 });
  else window.scrollTo({ top: y, behavior: MOTION ? 'smooth' : 'auto' });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href');
  if (id === '#main') return;
  const el = id === '#top' ? null : document.querySelector(id);
  if (id !== '#top' && !el) return;
  e.preventDefault();
  scrollToY(id === '#top' ? 0 : el.getBoundingClientRect().top + window.scrollY);
  try { history.replaceState(null, '', id); } catch (err) { /* sandboxed frame */ }
});

// Tabbing to a link that has scrolled away (or not arrived yet) brings its part of the show to the front.
svcEls.forEach((el, i) => el.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) scrollToY((i + 1) * unit); }));
heroEl.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible') && window.scrollY > unit * 0.2) scrollToY(0); });

// ---------- glass glint: the highlight on glass and gloss follows the pointer ----------
if (matchMedia('(pointer: fine)').matches) {
  document.querySelectorAll('.menu, .menu a.cta, .btn').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--gx', `${(e.clientX - r.left).toFixed(0)}px`);
      el.style.setProperty('--gy', `${(e.clientY - r.top).toFixed(0)}px`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.removeProperty('--gx');
      el.style.removeProperty('--gy');
    });
  });
}

// ---------- DOM choreography (runs with or without WebGL) ----------
let lastDom = '';
let lastTilt = -1;
let lastSweep = -999;
let lastActive;
let lastProg = -1;

// Where the service copy rests inside the pinned stage, where the pin lets go, and where the top bar ends.
// Once the pin lets go (after Live events) the copy scrolls up with the page; it fades out before it
// reaches the top bar instead of sliding underneath the logo.
const servicesEl = document.querySelector('.services');
const navEl = document.querySelector('.nav');
const copyGeo = { rest: svcEls.map(() => 0), pinEnd: Infinity, navBottom: 0 };
function measureCopy() {
  const mobile = mobileMQ.matches;
  copyGeo.rest = svcEls.map((el) => el.offsetTop - (mobile ? 0 : el.offsetHeight / 2));
  copyGeo.pinEnd = servicesEl ? servicesEl.offsetTop + servicesEl.offsetHeight - (probe.offsetHeight || innerHeight) : Infinity;
  const bars = navEl ? [...navEl.children].map((c) => c.getBoundingClientRect().bottom) : [0];
  copyGeo.navBottom = Math.max(0, ...bars);
}
measureCopy();
document.fonts?.ready.then(measureCopy);
addEventListener('resize', measureCopy);

// Band of light across the title: once when the arena powers on, then tied to the scroll as the hero leaves.
// Light across the title: once at power-up, then a slow, gentle pass every few seconds while the hero
// rests, and tied to the scroll as it leaves.
const SWEEP_EVERY = 8;
const SWEEP_DUR = 2.6;
function heroSweep(T, elapsed) {
  if (!MOTION) return -30;
  if (T > 0.015) return -25 + 150 * Math.min(1, (T - 0.015) / 0.42);
  let k;
  if (elapsed < 3.9) {
    k = Math.min(1, Math.max(0, (elapsed - 2.6) / 1.3));
  } else {
    const t = (elapsed - 3.9) % SWEEP_EVERY;
    const start = SWEEP_EVERY - SWEEP_DUR;
    if (t < start) return 125; // resting just past the right edge
    k = (t - start) / SWEEP_DUR;
  }
  return -25 + 150 * k * k * (3 - 2 * k);
}

// The nav link for the section in view.
function placePill(active) {
  navLinks.forEach((a) => {
    if (a.dataset.section === active) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  });
  // the section you are in keeps a lit line under its link (style.css); the glass pane follows the pointer (seam.js)
}
addEventListener('resize', () => placePill(lastActive));
function updateDOM(T, elapsed = 99) {
  const mobile = mobileMQ.matches;
  // title: tilts back into the arena as the hero scrolls away, light sweeps across the face
  const hp = Math.min(1, Math.max(0, T / 0.62));
  const tilt = MOTION ? 34 * Math.pow(hp, 1.3) : 0;
  if (Math.abs(tilt - lastTilt) > 0.01) {
    giantEl.style.transform = tilt > 0.01 ? `perspective(1100px) rotateX(${tilt.toFixed(2)}deg)` : '';
    lastTilt = tilt;
  }
  const sweep = heroSweep(T, elapsed);
  if (Math.abs(sweep - lastSweep) > 0.15) {
    faceEls.forEach((f) => f.style.setProperty('--sweep', `${sweep.toFixed(1)}%`));
    lastSweep = sweep;
  }
  // nav: which section you're in, and how far through the story
  const active = T >= 0.55 && T < 1.5 ? 'events' : null; // Events is now the first window
  if (active !== lastActive) { placePill(active); lastActive = active; }
  const prog = Math.min(1, Math.max(0, T / 4));
  if (Math.abs(prog - lastProg) > 0.002) {
    progEl.style.transform = `scaleX(${prog.toFixed(3)})`;
    lastProg = prog;
  }
  let side = 0;
  const lift = Math.max(0, window.scrollY - copyGeo.pinEnd); // how far the stage has scrolled away
  svcEls.forEach((el, i) => {
    const s = serviceState(i, T);
    const y = MOTION ? -s.u * (mobile ? 50 : 90) : 0;
    const top = copyGeo.rest[i] + y - lift;
    const clear = Math.min(1, Math.max(0, (top - copyGeo.navBottom - 12) / 56));
    const text = s.text * clear;
    side = Math.max(side, text);
    el.style.opacity = text.toFixed(3);
    const title = svcTitles[i];
    if (title) { if (text > 0.6) title.classList.add('lit'); else if (text < 0.02) title.classList.remove('lit'); }
    el.classList.toggle('off', text < 0.01); // its moving lights rest while nobody sees them
    el.style.pointerEvents = text > 0.5 ? 'auto' : 'none'; // so the arena tab can be clicked once it shows
    el.style.transform = mobile ? `translate3d(0, ${y.toFixed(1)}px, 0)` : `translate3d(0, calc(-50% + ${y.toFixed(1)}px), 0)`;
  });
  const heroFade = 1 - Math.min(1, Math.max(0, (T - 0.22) / 0.42));
  heroEl.style.opacity = heroFade.toFixed(3);
  const bottom = 1 - 0.6 * Math.min(1, Math.max(0, T - 0.35) / 0.6) + 0.6 * Math.min(1, Math.max(0, T - 3.3) / 0.6);
  const key = `${side.toFixed(3)}|${bottom.toFixed(3)}`;
  if (key !== lastDom) {
    html.style.setProperty('--veil-side', side.toFixed(3));
    html.style.setProperty('--veil-bottom', bottom.toFixed(3));
    lastDom = key;
  }
}

// While the arena is being built the still stands in for it, and the page scrolls and answers as usual
let standIn = true;
let touched = 0; // the last time someone scrolled or pointed
['scroll', 'wheel', 'touchmove', 'pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => { touched = performance.now(); }, { passive: true }));
function standInLoop(now) {
  if (!standIn) return;
  requestAnimationFrame(standInLoop);
  if (walkoutPaused) return;
  lenis?.raf(now);
  updateDOM(window.scrollY / unit, 12.9); // a moment when the light across the title rests
}

function fallback(reason) {
  standIn = false;
  html.classList.add('no-gl');
  html.dataset.fallback = reason;
  html.classList.remove('waiting');
  const loop = () => {
    lenis?.raf(performance.now());
    updateDOM(window.scrollY / unit, performance.now() / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));

async function boot() {
  if (params.has('nogl')) return fallback('forced');
  if (remembered().rest && !TEST) { html.classList.add('still-mode', 'lite'); return fallback('too-slow'); }

  if (!TEST) requestAnimationFrame(standInLoop);
  // built in steps, and never while someone is scrolling (up to four seconds of patience in all)
  let patience = 4000;
  const pause = async () => {
    if (TEST) return;
    await breathe();
    while (patience > 0 && performance.now() - touched < 160) { patience -= 40; await new Promise((r) => setTimeout(r, 40)); }
  };
  // The opening film has the machine to itself (see walkout-ui.js); then the title gets to land. Until then nothing
  // here may touch the graphics card, not even to read its name.
  const FILM = walkoutState() !== 'done';
  if (FILM) {
    await filmOver();
    await new Promise((r) => setTimeout(r, 1500));
  }

  const q = detectQuality(params);
  // offline renders: ?dpr=N fixes the render resolution
  if (TEST && params.get('dpr')) q.dpr = +params.get('dpr');
  if (q.profile === 'light') html.classList.add('lite');
  if (!q.ok) return fallback(q.reason);
  if (q.software && !TEST && !params.has('force')) return fallback('software-renderer');

  // still nothing to see after a second: the picture of the place, not a black page (after the film it is up already)
  if (!FILM && !TEST) setTimeout(() => { if (!html.classList.contains('gl-ready') && !html.classList.contains('no-gl')) html.classList.add('waiting'); }, 1000);
  performance.mark('hr:boot');
  const canvas = document.getElementById('gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, stencil: false, depth: true,
      powerPreference: 'high-performance', preserveDrawingBuffer: TEST,
    });
  } catch (e) {
    return fallback('renderer-failed');
  }
  if (NET && hopeless(renderer, q)) {
    remember({ rest: 1 });
    renderer.dispose(); renderer.forceContextLoss();
    html.classList.add('still-mode', 'lite');
    return fallback('too-slow');
  }
  renderer.debug.checkShaderErrors = TEST; // asking stops the page until every shader is built
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const halfFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const bufferType = halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(fogUniforms.uFogColor.value.getHex(), fogUniforms.uFogDensity.value);
  scene.background = fogUniforms.uFogColor.value.clone();
  await pause();
  scene.environment = buildEnvironment(renderer);
  await pause();

  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 420);
  camera.layers.enable(1);

  // canvas textures need the fonts
  await Promise.race([
    Promise.all([
      document.fonts.load('800 100px "Archivo HR"'),
      document.fonts.load('500 20px "Plex Mono HR"'),
    ]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});

  performance.mark('hr:fonts');
  setAccent(ACCENT ? ACCENT.css : null);
  const arena = buildArena({ quality: q, renderer, accent: ACCENT, booths: false, walkout: TEST && q.profile === 'film' }); // the tunnel exists only for the intro video
  scene.add(arena.root);
  // the same stage, people and trophy as the tournament page
  // sparks, photographers and their flashes for the walk-in; turn: how far the front rows face the walkway
  performance.mark('hr:arena');
  await pause();
  const fx = buildWalkFx({ mobile: q.mobile });
  fx.turn = { value: 0 };
  fx.root.visible = false;
  scene.add(fx.root);
  performance.mark('hr:fx');
  const show = await buildShow({ scene, arena, renderer, quality: q, accent: ACCENT, type: bufferType, walk: fx, pause });

  performance.mark('hr:show');
  const SW = 4.8;
  const SH = 2.7;
  // glass panes live in their own scene, drawn by the glass pass over a frosted copy of the frame
  const glassScene = new THREE.Scene();
  const glassPass = new GlassPass(glassScene, camera, { type: bufferType, frost: /(^#|[-+_,])frost\b/.test(location.hash) });
  // Desktop: supersample the panes to ~2x device pixels (phones already render near that, with MSAA).
  // Screen artwork is drawn 1.5x larger on desktop to match. #noss turns it off for comparison.
  const NOSS = location.hash.slice(1).split(/[-+_,]/).includes('noss');
  // Capped at ~8.3M samples (a 4K frame) so very large windows don't tie up an integrated GPU's memory.
  const glassSS = (dpr, w, h) => (q.mobile || NOSS ? 1
    : Math.max(1, Math.min(2, 2 / dpr, Math.sqrt(8.3e6 / Math.max(1, w * h * dpr * dpr)))));
  const screenScale = q.mobile || NOSS ? 1 : 1.5;
  const paneGeo = paneGeometry(SW, SH, 0.035, 0.16);
  const contentGeo = new THREE.PlaneGeometry(SW, SH);
  // screen content: its own pass after tone mapping, sharing the glass pass's supersample buffer
  const contentScene = new THREE.Scene();
  const contentPass = new GlassPass(contentScene, camera, { type: bufferType, backdrop: false, ssTarget: glassPass.ssTarget });
  // pane order follows the copy: the prize, the players, the backers (artwork kinds 2, 1, 0)
  const screens = [2, 1, 0].map((k) => {
    const mat = glassMaterial({
      map: makeScreenTexture(k, screenScale), W: SW, H: SH, r: 0.035, corner: 0.16,
      accent: ACCENT ? ACCENT.hex : 0x2f6dff, shared: glassPass.uniforms,
    });
    const mesh = new THREE.Mesh(paneGeo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    glassScene.add(mesh);
    // the picture on the pane's face, drawn after tone mapping by contentPass (follows the pane each frame)
    const content = new THREE.Mesh(contentGeo, screenContentMaterial(mat, { depth: 0.0352 }));
    content.frustumCulled = false;
    content.matrixAutoUpdate = false;
    content.visible = false;
    contentScene.add(content);
    return { mesh, mat, content, W: SW, H: SH, spring: null };
  });
  // centred pose of a pane (x of its facing normal, screen x): phones face the camera square on
  const syncContent = (mobile = false) => screens.forEach((s) => {
    s.content.material.uniforms.uGlintRest.value.set(mobile ? 0 : -0.27, mobile ? 0 : 0.27);
    s.mesh.updateMatrix();
    s.content.matrix.copy(s.mesh.matrix);
    s.content.matrixWorldNeedsUpdate = true;
    s.content.visible = s.mesh.visible;
    s.content.renderOrder = s.mesh.renderOrder;
  });

  const reflection = createReflection(renderer, { type: bufferType });
  const floorU = arena.floor.material.uniforms;
  // light profile: cheaper beams, haze and floor; heavy see-through layers skip the reflection
  let reflFrame = 0;
  const reflHide = [...arena.anim.beams.map((b) => b.beam), arena.anim.pedestalBeam, arena.anim.flares, arena.anim.crowd, ...arena.anim.hazes.map((h) => h.mesh)];
  const reflSkip = [...(q.reflHide ? reflHide : []), ...(arena.anim.tunnelFloor ? [arena.anim.tunnelFloor] : [])];
  if (q.cheap) {
    arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uCheap.value = 1; });
    arena.anim.pedestalBeam.material.uniforms.uCheap.value = 1;
    arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uCheap.value = 1; });
    floorU.uCheap.value = 1;
  }
  floorU.uTexMatrix.value = reflection.textureMatrix;

  const composer = new EffectComposer(renderer, { frameBufferType: bufferType, multisampling: q.msaa });
  composer.addPass(new RenderPass(scene, camera));
  let ao = null;
  if (show.strong && !params.has('noao')) {
    // corner shading measured on the live picture, as on the tournament page
    ao = new N8AOPostPass(scene, camera, 4, 4);
    Object.assign(ao.configuration, { aoRadius: 0.55, distanceFalloff: 0.6, intensity: 2.4, halfRes: true, gammaCorrection: false, transparencyAware: false });
    ao.setQualityMode(q.ultra ? 'High' : 'Medium');
    composer.addPass(ao);
  }
  // the crystals and the hanging screens turn; the smoothing follows them
  const taa = q.taa ? new TemporalPass(camera, { type: bufferType, spins: SPINS }) : null;
  if (taa) composer.addPass(taa.settle);
  composer.addPass(glassPass);
  // Diagnostics via the URL hash (the only part of the URL the artifact host passes through), e.g.
  // #crack-nosmaa. crack: frame behind the glass in magenta; nosmaa / nosharp: drop those passes;
  // noenv / nosheen / noedge / noback: switch off one glass term.
  const DIAG = new Set(location.hash.slice(1).split(/[-+_,]/));
  if (DIAG.has('crack')) glassPass.copy.material.uniforms.uDebug.value = 1;
  screens.forEach((sc) => {
    sc.mat.uniforms.uKill.value.set(+DIAG.has('noenv'), +DIAG.has('nosheen'), +DIAG.has('noedge'), +DIAG.has('noback'));
  });
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.0, luminanceSmoothing: 0.3, intensity: 0.7, radius: 0.56, levels: 7, resolutionScale: q.bloomScale });
  const toneMode = params.get('tone') === 'agx' ? ToneMappingMode.AGX : ToneMappingMode.ACES_FILMIC;
  const tone = new ToneMappingEffect({ mode: toneMode });
  const vignette = new VignetteEffect({ offset: 0.3, darkness: 0.62 });
  const ca = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.00022, 0.00014), radialModulation: true, modulationOffset: 0.45 });
  const grain = new GrainEffect({ amount: 0.02, haze: 1 });
  const sharpen = new SharpenEffect(taa ? { amount: 1, ring: 0.18 } : { amount: q.mobile ? 0.35 : 0.6 });
  const effects = q.tier >= 2 && q.profile === 'full' ? [ca, bloom, tone, vignette] : [bloom, tone, vignette];
  const mainPass = new EffectPass(camera, ...effects);
  composer.addPass(mainPass);
  if (q.smaa && !taa && !DIAG.has('nosmaa')) composer.addPass(new EffectPass(camera, edgeSmoothing()));
  if (taa) composer.addPass(taa);
  composer.addPass(contentPass);
  const finishPass = DIAG.has('nosharp') ? new EffectPass(camera, grain) : new EffectPass(camera, sharpen, grain);
  finishPass.dithering = true;
  composer.addPass(finishPass);

  let raf = 0;
  // ---------- sizing ----------
  let viewH = innerHeight;
  let lastW = 0;
  let lastH = 0;
  // Resizing the canvas clears it. Requests are applied at the start of the next frame, before it
  // renders, so a quality step or window resize never leaves an empty (black) frame on screen.
  let pendingResize = 0;
  const gov = new Governor(() => { pendingResize = 2; }, q.targetMs, TEST ? 0 : q.startStep, q.lastStep, NET ? { ease: easeOff, rest: toStill, floor: floorStep(q.dpr, q.mobile) } : {});
  // near this machine's limit: mirrors every sixth frame and without the haze and crowd, no corner shading or
  // multisampling, the plainer beams, monitors and shadows standing still
  function easeOff() {
    q.reflEvery = 6;
    reflHide.forEach((o) => { if (!reflSkip.includes(o)) reflSkip.push(o); });
    if (ao) ao.enabled = false;
    if (composer.multisampling) composer.multisampling = 0;
    arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uCheap.value = 1; });
    arena.anim.pedestalBeam.material.uniforms.uCheap.value = 1;
    arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uCheap.value = 1; });
    floorU.uCheap.value = 1;
    show.ease();
  }
  // past its limit: the still, with everything on the page working. Better a sharp picture than a slide show
  let resting = false;
  function toStill() {
    if (resting || remembered().insist) return;
    resting = true;
    remember({ rest: 1 });
    cancelAnimationFrame(raf);
    html.classList.add('still-mode', 'lite');
    html.classList.remove('gl-ready');
    fallback('too-slow');
    setTimeout(() => { renderer.dispose(); renderer.forceContextLoss(); }, 1200);
  }
  // Feature switches (used by the weak-GPU profile and the #bench run).
  const features = { dpr: null, reflection: true };
  function resize(force = false) {
    unit = probe.offsetHeight || innerHeight;
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    if (!force && w === lastW && Math.abs(h - lastH) < 2) return;
    lastW = w;
    lastH = h;
    const dpr = features.dpr ?? q.dpr * gov.current.res;
    renderer.setPixelRatio(dpr);
    glassPass.setSupersample(glassSS(dpr, w, h));
    contentPass.setSupersample(glassSS(dpr, w, h));
    composer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    reflection.setSize(w * dpr, h * dpr, q.refl * gov.current.refl);
    show.setSize(w * dpr, h * dpr, (q.ultra ? 0.75 : show.strong ? 0.5 : q.refl) * gov.current.refl);
    floorU.tRefl.value = reflection.sharp;
    floorU.tReflBlur.value = reflection.blurred;
    viewH = h * dpr;
  }
  resize(true);
  addEventListener('resize', () => { pendingResize = Math.max(pendingResize, 1); });

  // ---------- pointer ----------
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  if (matchMedia('(pointer: fine)').matches && MOTION) {
    addEventListener('pointermove', (e) => {
      pointer.tx = (e.clientX / innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
  }

  // ---------- frame ----------
  let camT = window.scrollY / unit;
  let prevT = camT;
  let velocity = 0;
  let startTime = null;

  // before the big screens light, the lamp under them is free: it follows the sparks down the walkway instead
  const lampHome = arena.anim.haloLight.position.clone(), lampColor = arena.anim.haloLight.color.clone();
  function walkLight(t) {
    const l = arena.anim.haloLight, [k, z] = fx.lamp(t), free = 1 - THREE.MathUtils.smoothstep(t, WALK.hit2 - 0.4, WALK.hit2 - 0.05);
    if (k * free > 0) { l.position.set(0, 2.2, z); l.color.setRGB(1, 0.6, 0.28); l.intensity = 34 * k * free; } else { l.position.copy(lampHome); l.color.copy(lampColor); }
  }

  function renderFrame({ T, time, elapsed, dt, walk = null, match = 0 }) {
    const mobile = camera.aspect < 0.9 || mobileMQ.matches;
    // walk: seconds into the walkout intro (offline video render only)
    const power = walk === null ? powerAt(elapsed, !MOTION) : Object.assign(walkPower(walk), { lockT: walk });
    pointer.x = damp(pointer.x, pointer.tx, 2.5, dt);
    pointer.y = damp(pointer.y, pointer.ty, 2.5, dt);
    const focusDist = walk === null
      ? placeCamera(camera, MOTION ? T : 0, { mobile, time, pointer, motion: MOTION, match })
      : walkCamera(camera, walk, { mobile, time });
    if (portalStart && MOTION && walk === null) {
      // Command Center: rise out of the seats and tip up into the rafters, the lens opening as it goes
      const p = Math.min(1, (performance.now() - portalStart) / 1500);
      const e = p * p * (3 - 2 * p);
      camera.getWorldDirection(_portalDir);
      camera.position.addScaledVector(_portalDir, 16 * e * e); // push in toward the halo over the stage
      camera.position.y += 6 * e;                               // and up past it, into the rafters
      camera.rotateX(0.42 * e);
      camera.fov += 14 * e * e;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    screens.forEach((s, i) => placeScreen(s, i, T, camera, { mobile, velocity, motion: MOTION, dt, snap: TEST }));
    syncContent(mobile);
    glassPass.enabled = screens.some((s) => s.mesh.visible);
    let screenFocus = 0;
    for (let i = 0; i < 3; i++) screenFocus = Math.max(screenFocus, serviceState(i, T).focus);
    power.screenFocus = screenFocus;
    arena.update({ time, power, motion: MOTION ? 1 : 0, camera, viewHeight: viewH, pixelRatio: renderer.getPixelRatio() });
    show.update({ time, dt: dt || 0, power, camera, motion: MOTION ? 1 : 0 });
    fx.turn.value = walk === null ? 0 : 1 - THREE.MathUtils.smoothstep(walk, WALK.hit2 - 0.2, WALK.craneEnd - 0.4);
    fx.update(walk === null ? -1 : walk, time * (MOTION ? 1 : 0), fx.turn.value, camera, viewH);
    show.figures?.update({ time: time * (MOTION ? 1 : 0), wz: walk === null ? 19.5 : walkZ(walk), k: fx.turn.value, power: power.crowd });
    if (walk !== null) walkLight(walk);
    arena.anim.dust.material.uniforms.uFocus.value = focusDist;
    arena.anim.dust.material.uniforms.uAperture.value = (mobile ? 26 : 38) * (viewH / 1000);
    scene.updateMatrixWorld();
    reflFrame++;
    if (features.reflection && (reflFrame % q.reflEvery === 0 || reflFrame < 3)) { reflection.update(scene, camera, arena.floor, reflSkip); }
    show.reflect(camera);
    if (taa) {
      taa.blend = walk === null ? 0.09 : 0.35; // sparks and flashes live for a few frames: let them through
      taa.begin([show.trophy.turn(), arena.anim.halo.rotation.y]);
    }
    composer.render(dt);
  }

  // #stats on the link (or ?stats) shows frame rate and render resolution for tuning.
  let statsEl = null;
  if (location.hash === '#stats' || DIAG.size > 1 || ['frost', 'crack', 'nosmaa', 'nosharp', 'noenv', 'nosheen', 'noedge', 'noback', 'noblur', 'flat', 'noss'].some((k) => DIAG.has(k)) || params.has('stats')) {
    statsEl = document.createElement('div');
    statsEl.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:60;font:500 12px/1.4 ui-monospace,monospace;color:#cfe2ff;background:rgba(0,0,0,.72);padding:8px 10px;border-radius:8px;pointer-events:none;white-space:pre';
    document.body.appendChild(statsEl);
  }
  if (statsEl) window.__hrGov = gov;
  let fpsEma = 60;
  let statsAt = 0;
  function updateStats(dtMs, now) {
    if (!statsEl || dtMs <= 0) return;
    fpsEma = fpsEma * 0.94 + (1000 / dtMs) * 0.06;
    if (now - statsAt < 400) return;
    statsAt = now;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    statsEl.textContent = `${fpsEma.toFixed(0)} fps\n${size.x}x${size.y} (${renderer.getPixelRatio().toFixed(2)}x)\n${q.ultra ? 'ultra' : q.profile} · screen ${(1000 / gov.refresh).toFixed(0)} Hz · MSAA ${q.msaa}${q.smaa ? ' · SMAA' : ''} · step ${gov.step} · glass ${glassPass.ss.toFixed(2)}x\n${q.gpu.slice(0, 48)}\npace ${html.dataset.probe || "-"}ms · ${html.dataset.pace || '-'}${gov.eased ? ' · eased' : ''}\nbuild ${__BUILD__}`;
  }

  const liveAt = performance.now();
  // Taking over from the still: the arena starts at the moment and in the framing the still was taken in, so nothing
  // jumps as one fades into the other; then the view eases out to fit the window.
  const STILL_TIME = 30.2;
  let clock = 0, takeover = null;
  let last = performance.now();
  function loop(now) {
    raf = requestAnimationFrame(loop);
    // the walkout video covers the screen: don't compete with it for the GPU
    if (walkoutPaused) { last = now; return; }
    const dtMs = now - last;
    last = now;
    const dt = Math.min(0.1, Math.max(0.001, dtMs / 1000));
    if (pendingResize) { const force = pendingResize === 2; pendingResize = 0; resize(force); }
    lenis?.raf(now);
    if (startTime === null) {
      startTime = now;
      if (html.classList.contains('waiting')) {
        startTime = now - 30000; // the lights are on
        clock = STILL_TIME - now / 1000;
        takeover = now;
        taa?.reset();
        setTimeout(() => html.classList.remove('waiting'), 1500);
      }
    }
    const settle = takeover === null ? 1 : Math.min(1, Math.max(0, (now - takeover - 900) / 2800));
    const targetT = window.scrollY / unit;
    camT = MOTION ? damp(camT, targetT, 5.0, dt) : targetT;
    velocity = damp(velocity, (camT - prevT) / dt, 8, dt);
    prevT = camT;
    renderFrame({ T: camT, time: now / 1000 + clock, elapsed: (now - startTime) / 1000, dt, match: 1 - settle * settle * (3 - 2 * settle) });
    updateDOM(camT, (now - startTime) / 1000);
    if (!tourneyReady && now - liveAt > 2500) prefetchTourney(); // settled in: have the next page ready
    gov.sample(dtMs, now);
    updateStats(dtMs, now);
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

  performance.mark('hr:composer');
  await pause();
  // compile everything before the first visible frame so the power-up doesn't stutter
  screens.forEach((s) => { s.mesh.visible = true; });
  placeCamera(camera, 0, { mobile: camera.aspect < 0.9 || mobileMQ.matches, time: 0, pointer, motion: MOTION });
  camera.updateMatrixWorld();
  syncContent();
  const into = composer.inputBuffer;
  await Promise.all([warmScene(renderer, into, scene, camera), warmScene(renderer, into, glassScene, camera), warmScene(renderer, into, contentScene, camera), warmPasses(renderer, composer, camera)]);
  await pause();
  for (const s of [scene, glassScene, contentScene]) await warmTextures(renderer, s, { calm: true });
  screens.forEach((s) => { s.mesh.visible = false; });
  syncContent();
  if (!TEST) {
    // whole frames behind the film (or before the first one shows): the last uploads happen where nobody sees
    // them. One with the glass windows in view, one as the page rests.
    const t = performance.now() / 1000;
    renderFrame({ T: 1, time: t, elapsed: 30, dt: 1 / 60 });
    await pause();
    renderFrame({ T: 0, time: t, elapsed: 30, dt: 1 / 60 });
    await pause();
    // how fast is this machine, really?
    const ready = await setPace({ renderer, gov, q, pause, resize, draw: (i) => renderFrame({ T: 0, time: t + i / 60, elapsed: 30, dt: 1 / 60 }) });
    if (!ready) return toStill();
    pendingResize = 0;
    renderFrame({ T: 0, time: t, elapsed: 30, dt: 1 / 60 });
  }

  performance.mark('hr:compiled');
  if (TEST) {
    html.classList.add('gl-ready', 'test');
    window.__hr = {
      quality: q,
      screens,
      keys: KEYS, prize: PRIZE, // for trying camera places by hand
      renderAt({ T = 0, time = 12, elapsed = 12, frames = 2, vel = 0 } = {}) {
        velocity = vel;
        taa?.reset();
        for (let i = 0; i < frames; i++) renderFrame({ T, time: time + i / 60, elapsed: elapsed + i / 60, dt: 1 / 60 });
        updateDOM(T, elapsed);
        return true;
      },
      // one frame of the walkout at t seconds; sub > 1 averages that many sub-frames over 1/fps
      // (motion blur) via the canvas; returns nothing, read the canvas afterwards
      walk: WALK,
      walkAt({ t = 0, fps = 30, warm = 2 } = {}) {
        // a couple of warm frames so temporal bits (reflection, springs) are settled
        for (let i = warm; i >= 0; i--) {
          const tt = Math.max(0, t - i / fps);
          renderFrame({ T: 0, time: 20 + t - i / fps, elapsed: 30, dt: 1 / fps, walk: tt });
        }
        return true;
      },
    };
    window.__hrReady = true;
    return;
  }
  html.classList.add('gl-ready');
  standIn = false;
  camT = prevT = window.scrollY / unit; // someone may have scrolled on while it was being built
  pointer.x = pointer.y = 0;
  if (location.hash === '#bench') { runBench(); return; }
  raf = requestAnimationFrame(loop);

  // #bench: time each costly feature on this device and print a table on screen.
  function runBench() {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:60;font:500 13px/1.45 ui-monospace,monospace;color:#e6f0ff;background:rgba(0,0,0,.82);padding:10px 12px;border-radius:8px;white-space:pre;pointer-events:none';
    document.body.appendChild(box);
    const beamsOf = (kind) => arena.anim.beams.filter((b) => b.kind === kind);
    const setBeams = (kind, on) => beamsOf(kind).forEach((b) => { b.beam.visible = on; });
    const setCheap = (on) => {
      arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uCheap.value = on ? 1 : 0; });
      arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uCheap.value = on ? 1 : 0; });
      floorU.uCheap.value = on ? 1 : 0;
    };
    const setBloom = (on) => bloom.blendMode.setBlendFunction(on ? BlendFunction.ADD : BlendFunction.SKIP);
    const reset = () => {
      features.dpr = null; features.reflection = true; floorU.uReflPower.value = 1;
      setBeams('spot', true); setBeams('wash', true); setCheap(q.cheap); setBloom(true);
      composer.multisampling = q.msaa; arena.anim.crowd.visible = true; arena.anim.flares.visible = true;
    };
    const dpr1 = Math.min(1, q.dpr);
    const configs = [
      [`as shipped (${q.profile})`, () => {}],
      ['render 1.0x', () => { features.dpr = dpr1; }],
      ['1.0x, no reflection', () => { features.dpr = dpr1; features.reflection = false; floorU.uReflPower.value = 0; }],
      ['1.0x, no wash beams', () => { features.dpr = dpr1; setBeams('wash', false); }],
      ['1.0x, cheap beams', () => { features.dpr = dpr1; setCheap(true); }],
      ['1.0x, no beams', () => { features.dpr = dpr1; setBeams('spot', false); setBeams('wash', false); }],
      ['1.0x, no bloom', () => { features.dpr = dpr1; setBloom(false); }],
      ['1.0x, MSAA off', () => { features.dpr = dpr1; composer.multisampling = 0; }],
      ['1.0x, no crowd', () => { features.dpr = dpr1; arena.anim.crowd.visible = false; }],
      ['1.0x, all light', () => { features.dpr = dpr1; features.reflection = false; floorU.uReflPower.value = 0; setBeams('wash', false); setCheap(true); composer.multisampling = 0; }],
    ];
    const results = [];
    let ci = 0;
    let phase = 'warm';
    let count = 0;
    let acc = 0;
    let lastT = performance.now();
    let t0 = performance.now();
    const start = (i) => { reset(); configs[i][1](); resize(true); phase = 'warm'; count = 0; acc = 0; t0 = performance.now(); };
    const show = (extra = '') => {
      box.textContent = `bench · ${q.gpu.slice(0, 52)}\nviewport ${innerWidth}x${innerHeight}\n` +
        results.map((r) => `${r.ms.toFixed(1).padStart(6)} ms ${(1000 / r.ms).toFixed(0).padStart(4)} fps  ${r.name}`).join('\n') + extra;
    };
    start(0);
    const tick = (now) => {
      const dt = now - lastT;
      lastT = now;
      renderFrame({ T: 0, time: now / 1000, elapsed: 30, dt: Math.min(0.1, dt / 1000) });
      if (phase === 'warm') {
        if (now - t0 > 1200) { phase = 'measure'; t0 = now; count = 0; acc = 0; }
      } else {
        acc += dt; count++;
        if (now - t0 > 2500 && count >= 8) {
          results.push({ name: configs[ci][0], ms: acc / count });
          ci++;
          if (ci >= configs.length) { reset(); resize(true); show('\ndone'); return; }
          start(ci);
        }
      }
      show(`\n… ${configs[ci] ? configs[ci][0] : ''}`);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

// "Try the full 3D" in the footer, for a machine that was given the still
document.querySelector('.try-3d')?.addEventListener('click', () => {
  try { sessionStorage.setItem('hr-pace', '{"insist":1}'); } catch (e) { /* private window */ }
  location.reload();
});

boot().catch((e) => {
  console.error(e);
  fallback('boot-error');
});
