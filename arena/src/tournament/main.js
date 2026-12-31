// The tournament page: the same arena, with ten duo stations on the stage. You arrive looking at
// it from the stands, click, and the camera dives to centre stage while the stations power up.
import '../style.css';
import './style.css';
import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect,  DepthOfFieldEffect,
} from 'postprocessing';
import { buildArena, buildEnvironment } from '../arena.js';
import { fogUniforms } from '../materials.js';
import { setAccent } from '../textures.js';
import { powerAt } from '../choreography.js';
import { detectQuality, Governor, floorStep } from '../quality.js';
import { createReflection } from '../reflection.js';
import { GrainEffect, SharpenEffect, edgeSmoothing } from '../effects.js';
import { TemporalPass, SPINS } from '../temporal.js';
import { warmScene, warmPasses, warmTextures, breathe } from '../warm.js';
import { TEAM_PICTURES, picturesFit } from './pictures.js';
import { setPace, hopeless, remembered, remember } from '../pace.js';
import { buildDuoStage } from './stage.js';
import { buildTrophy, REACTOR_NAMES } from './trophy.js';
import { buildAscent } from './ascent.js';
import { buildSparks } from './sparks.js';
import { deckMaterial, loadStationLight, showLights } from './real.js';
import { buildWorldFeed } from './screens.js';
import { buildPeople } from './people.js';
import { buildVenue, floorCrowd } from './venue.js';
import { N8AOPostPass } from 'n8ao';
import { BOOT_ORDER, TEAMS, TEAM_ANGLE, fillCounts } from './teams.js';
import { initContact } from '../contact.js';
import { buildGrid, lineupWords, teamSummary, kitCss } from './ui.js';
import { buildBanners, ringShot, BANNER } from './banners.js';
import { DIM } from '../dims.js';
import { shots, createRig } from './camera.js';
import { buildSlider } from './slider.js';
import { seam, seamAll } from '../seam.js';

// buttons and menu links: words on a line of light, glass rising on hover
seamAll();
initContact();
fillCounts();

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const NET = !TEST && params.get('pace') !== '0'; // ?pace=0: no self-test, no still (for checks on machines without a graphics card)
// which take on the Reactor trophy: 2 = Atom, the owner's pick (12 Dec). ?reactor=1-4 still shows the
// others; REVIEW_TROPHY puts the switcher back for a review build
const REACTOR = Math.min(REACTOR_NAMES.length, Math.max(1, Number(params.get('reactor')) || 2));
const REVIEW_TROPHY = false;
if (REVIEW_TROPHY && !TEST) {
  const box = document.createElement('nav');
  box.className = 'review-switch';
  box.setAttribute('aria-label', 'Trophy concepts');
  box.innerHTML = '<span>Trophy</span>' + REACTOR_NAMES.map((n, i) => `<a class="btn ghost" href="?reactor=${i + 1}#enter"${i + 1 === REACTOR ? ' aria-current="true"' : ''}>${i + 1}. ${n}</a>`).join('');
  document.body.append(box);
  box.querySelectorAll('a').forEach(seam);
}
const REDUCED = params.has('reduced') || (matchMedia('(prefers-reduced-motion: reduce)').matches && !params.has('motion'));
const MOTION = !REDUCED;
const ACCENT = { hex: 0x9d00ff, css: '#9d00ff' };
// arriving from the main site's "Tournament" link skips the gate and dives straight in
const AUTO_ENTER = location.hash.split(/[-+_,#]/).includes('enter');
const DIVE = 2.4; // seconds

const html = document.documentElement;
html.style.setProperty('--accent', ACCENT.css);
const $ = (s) => document.querySelector(s);
if (__STANDALONE__) {
  $('.menu').remove();
  $('.brand').removeAttribute('href');
  $('.brand').setAttribute('aria-label', 'Higher Rank');
}
const gateEl = $('.gate');
const skipEl = $('.skip-dive');
const uiEl = $('.arena-ui');

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));

// ---------- page state (works with or without WebGL) ----------
const state = {
  mode: 'gate', // gate | dive | stage | grid | team | drop
  enteredAt: null,
  seq: 0, // seconds since the visitor entered
  hover: -1,
  team: -1,
  pin: -1, // the banner picked with the slider or its arrows; pointing at another only borrows the light
  last: 0, // the desk visited most recently: scrolling back in returns to it
  lean: false, // leaning in over the keyboard
  dropAt: null,
};
const teamEl = $('.team-view');
const dropViewEl = $('.drop-view');
// the 3D scene plugs its camera moves in here once it is running
const scene3d = { toTeam() {}, toStage() {}, toTrophy() {}, toGrid() {}, turnTo() {}, tapped() {}, scrub() {} };
const barEl = $('.grid-bar');

// v2.1: the teams in the order they sit round the stage (by angle), so "next" is the neighbouring desk
const RING = TEAMS.map((_, i) => i).sort((a, b) => TEAM_ANGLE[a] - TEAM_ANGLE[b]);
const neighbour = (i, dir) => RING[(RING.indexOf(i) + dir + RING.length) % RING.length];
const leanEl = teamEl.querySelector('.lean');
// at a desk: sliding flies the camera round the stage, letting go drops in at that desk
const deskSlider = buildSlider(teamEl.querySelector('.team-nav'), {
  teams: TEAMS, kit: kitCss, motion: MOTION,
  onPick: (i) => openTeam(i, { focus: false }),
  onStep: (dir) => stepTeam(dir),
  onSlide: (f, held) => { if (held && state.mode === 'team') scene3d.scrub(f); },
  onCross: (i) => { if (state.mode === 'team') teamBar(i); },
  onDrop: (i) => { if (state.mode === 'team') openTeam(i, { focus: false, land: true }); },
});
// at the lineup: on a phone it walks the camera along the banners, on a computer it picks one out
const lineSlider = buildSlider(barEl.querySelector('.team-nav'), {
  teams: TEAMS, kit: kitCss, motion: MOTION,
  onPick: (i) => choose(i),
  onStep: (dir) => { const i = (state.pin >= 0 ? state.pin : state.last) + dir; if (i < 0 || i > 9) lineSlider.bump(dir); else choose(i); },
  onSlide: (f) => grid.scrub(f),
  onCross: (i) => { if (!grid.swiping()) { state.pin = state.last = i; spotlight(i); } },
  onDrop: (i) => { state.pin = state.last = i; if (!grid.swiping()) spotlight(i); },
  onRest: () => grid.settle(),
});
function choose(i) {
  if (state.mode !== 'grid') return;
  state.pin = state.last = i;
  if (grid.swiping()) lineSlider.to(i, { drive: true });
  else spotlight(i);
}
// say which banner is picked out, or what the lineup is
function lineupBar(i) {
  const t = TEAMS[i], w = t ? { num: String(t.id).padStart(2, '0'), head: `Team ${t.id}`, line: teamSummary(t) } : lineupWords();
  barEl.style.setProperty('--kit', t ? kitCss(i) : ACCENT.css);
  barEl.querySelector('.who-num').textContent = w.num;
  barEl.querySelector('h3').textContent = w.head;
  barEl.querySelector('.grid-line').textContent = w.line;
  barEl.classList.toggle('picked', i >= 0);
  lineSlider.mark(i);
  if (!grid?.swiping() && !lineSlider.busy) lineSlider.to(i < 0 ? state.last : i);
}
function spotlight(i) {
  if (state.mode !== 'grid') return;
  state.hover = i;
  lineupBar(i);
  scene3d.turnTo(i);
}
function pick(i, opts) { scene3d.tapped(i); openTeam(i, opts); }
barEl.querySelector('.visit').addEventListener('click', () => pick(state.hover >= 0 ? state.hover : state.last));
function teamBar(i) {
  state.team = state.last = i;
  teamEl.style.setProperty('--kit', kitCss(i));
  teamEl.querySelector('.who-num').textContent = String(TEAMS[i].id).padStart(2, '0');
  teamEl.querySelector('h3').textContent = `Team ${TEAMS[i].id}`;
  teamEl.querySelector('.who p').textContent = teamSummary(TEAMS[i]);
  teamEl.classList.toggle('open-seat', TEAMS[i].seats.some((s) => !s) && !TEAMS[i].confirmed); // a free seat asks for you
  teamEl.querySelector('.team-prev .team-nav-name').textContent = `Team ${TEAMS[neighbour(i, -1)].id}`;
  teamEl.querySelector('.team-next .team-nav-name').textContent = `Team ${TEAMS[neighbour(i, 1)].id}`;
  deskSlider.mark(i);
}
function openTeam(i, { focus = true, land = false, through = 0 } = {}) {
  const hop = state.mode === 'team'; // already at a desk: travel round the stage
  if (hop && state.team === i && !land) return;
  const fromStage = state.mode === 'stage';
  if (!hop) state.lean = false;
  state.mode = 'team';
  state.hover = -1;
  uiEl.classList.remove('gridding');
  uiEl.classList.add('focus');
  teamBar(i);
  const shown = !teamEl.hidden;
  teamEl.hidden = false;
  if (shown) deskSlider.to(i, { through }); else { deskSlider.follow(i); if (fromStage) deskSlider.open(700); }
  showLean();
  if (MOTION && !land) teamEl.querySelector('.who').animate([{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: hop ? 260 : 500, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' });
  if (focus) teamEl.querySelector('.back-grid').focus({ preventScroll: true });
  scene3d.toTeam(i, hop, false, land);
}
function showLean() {
  relabel(leanEl, state.lean ? 'Step back' : 'Lean in');
  teamEl.classList.toggle('leaning', state.lean);
}
// the shared button wraps its words; change the words without touching its light
function relabel(b, text) {
  const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
  let n = w.nextNode();
  while (n && !n.data.trim()) n = w.nextNode();
  if (n) n.data = text; else b.append(text);
}
function setLean(on) {
  if (state.mode !== 'team' || state.lean === on) return;
  state.lean = on;
  showLean();
  scene3d.toTeam(state.team, false, true);
}
leanEl.addEventListener('click', () => setLean(!state.lean));
// step to the neighbouring team; the camera travels round the stage from desk to desk
let teamStepAt = -1e9;
function stepTeam(dir) {
  if (state.mode !== 'team') return false;
  const now = performance.now();
  if (now - teamStepAt < 380) return false; // the camera can be redirected mid-move, so this only stops key repeat
  teamStepAt = now;
  const i = neighbour(state.team, dir);
  openTeam(i, { focus: false, through: Math.abs(i - state.team) === 9 ? dir : 0 });
  return true;
}
const grid = buildGrid({
  onHover: (i) => spotlight(i < 0 && !grid.swiping() ? state.pin : i),
  onPick: (i) => pick(i),
  onScroll: (f) => lineSlider.follow(f),
  onSwipe: (i) => { if (state.mode === 'grid') { state.last = i; spotlight(i); } },
});
// the lineup (called grid in this code) is its own place, above the stage: opened by its button, by scrolling on, or on the way back from a desk
function openGrid(from = -1) {
  if (state.mode !== 'stage' && state.mode !== 'team') return;
  state.mode = 'grid';
  state.team = -1;
  state.lean = false;
  state.hover = -1;
  teamEl.hidden = true;
  uiEl.classList.remove('focus');
  uiEl.classList.add('gridding');
  if (from >= 0) state.last = from;
  state.pin = -1;
  grid.centre(state.last);
  lineSlider.follow(state.last);
  if (from < 0) lineSlider.open(650);
  scene3d.toGrid();
  spotlight(grid.swiping() ? state.last : -1); // on a phone one banner is always the one in front
  (from >= 0 ? grid.cards[from] : $('.grid-bar .to-stage')).focus({ preventScroll: true });
}
lineupBar(-1);
$('.open-grid').addEventListener('click', () => openGrid());
addEventListener('keydown', (e) => {
  if (state.mode !== 'team' || e.altKey || e.ctrlKey || e.metaKey) return;
  const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (dir && stepTeam(dir)) e.preventDefault();
});
{
  // one wheel gesture = one desk (a flick keeps sending events; wait for 220 ms of quiet)
  let sum = 0;
  let at = 0;
  let stepped = false;
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || state.mode === 'drop' || state.mode === 'dive') return;
    const now = performance.now();
    if (now - at > 220) { sum = 0; stepped = false; }
    at = now;
    if (stepped) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    sum += e.deltaMode === 1 ? d * 32 : d;
    if (Math.abs(sum) < 40) return;
    // one path all the way: the entrance, the stage, the grid, then desk after desk round it
    const dir = Math.sign(sum);
    if (state.mode === 'gate') { if (dir > 0) gateEl.click(); }
    else if (state.mode === 'stage') { if (dir > 0 && !uiEl.hidden) openGrid(); }
    else if (state.mode === 'grid') { if (dir > 0) openTeam(state.hover >= 0 ? state.hover : state.last, { focus: false }); else backToStage(); }
    else stepTeam(dir);
    stepped = true;
    sum = 0;
  }, { passive: true });
  // touch: swipe left = next desk to the right, swipe right = the one to the left
  let t0 = null;
  addEventListener('touchstart', (e) => {
    const onUi = e.target instanceof Element && e.target.closest('a, button, .team-nav');
    t0 = state.mode === 'team' && e.touches.length === 1 && !onUi ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  addEventListener('touchend', (e) => {
    if (!t0) return;
    const dx = e.changedTouches[0].clientX - t0.x;
    const dy = e.changedTouches[0].clientY - t0.y;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) stepTeam(dx < 0 ? 1 : -1);
    t0 = null;
  }, { passive: true });
}

function drop() {
  state.mode = 'drop';
  state.hover = -1;
  uiEl.classList.add('dropping');
  dropViewEl.hidden = false;
  dropViewEl.querySelector('.ask').focus({ preventScroll: true });
  scene3d.toTrophy();
}

function backToStage() {
  if (state.mode !== 'grid' && state.mode !== 'drop') return;
  const from = state.mode;
  state.mode = 'stage';
  state.hover = -1;
  state.dropAt = null;
  uiEl.classList.remove('focus', 'dropping', 'gridding');
  dropViewEl.hidden = true;
  scene3d.toStage();
  // hand keyboard focus back to where the visitor came from
  $(from === 'drop' ? '.drop' : '.open-grid').focus({ preventScroll: true });
}
// one level at a time: keyboard close-up, desk, grid, stage
function goBack() {
  if (state.lean) setLean(false);
  else if (state.mode === 'team') openGrid(state.team);
  else backToStage();
}

$('.drop').addEventListener('click', drop);
document.querySelectorAll('.back-grid').forEach((b) => b.addEventListener('click', () => openGrid(state.team)));
document.querySelectorAll('.to-stage').forEach((b) => b.addEventListener('click', backToStage));

let byKey = false; // came in with the keyboard: hand it the first button once the stage is up
function showStageUI() {
  uiEl.hidden = false;
  if (byKey) { byKey = false; $('.open-grid').focus({ preventScroll: true }); }
}

function fallback(reason) {
  html.classList.add('no-gl');
  html.dataset.fallback = reason;
  state.mode = 'stage';
  showStageUI();
  uiEl.classList.add('show-head');
}

async function boot() {
  const q = detectQuality(params);
  if (TEST && params.get('dpr')) q.dpr = +params.get('dpr'); // stills: a fixed resolution (tools/shoot_posters.py)
  if (q.profile === 'light') html.classList.add('lite');
  if (params.has('nogl')) return fallback('forced');
  if (!q.ok) return fallback(q.reason);
  if (q.software && !TEST && !params.has('force')) return fallback('software-renderer');
  if (remembered().rest && !TEST) return fallback('too-slow');

  performance.mark('hr:boot');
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
    html.classList.add('lite'); gateEl.classList.add('gone');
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
  scene.environment = buildEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 420);
  camera.layers.enable(1);

  await Promise.race([
    Promise.all([
      document.fonts.load('800 100px "Archivo HR"'),
      document.fonts.load('500 20px "Plex Mono HR"'),
    ]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});
  await loadStationLight().catch(() => {}); // without it the stage still draws, just flatter

  performance.mark('hr:fonts');
  setAccent(ACCENT.css);
  const arena = buildArena({ quality: q, renderer, accent: ACCENT, booths: false, tickerItems: ['HIGHER RANK', 'ZERO BUILD', 'DUOS', 'ONE TROPHY', 'INVITE ONLY'] });
  scene.add(arena.root);
  const weak = q.mobile || q.profile === 'light';
  const strongCard = q.profile === 'full' && !q.mobile && q.tier >= 2;
  const feed = buildWorldFeed(renderer, { width: q.mobile || !strongCard ? 960 : 2048, steps: weak ? 44 : q.ultra ? 96 : 72, every: weak ? 4 : 1 });
  feed.all(20);
  performance.mark('hr:arena');
  const stage = buildDuoStage({ feed: feed.texture, accent: ACCENT.hex, accentCss: ACCENT.css, materials: arena.M, detail: q.mobile || q.profile === 'light' ? 0 : 1 });
  scene.add(stage.root);
  // v2.2: the championship cup (the owner's proposal trophy). ?reactor=1-4 still shows the earlier Reactor takes.
  const trophyDetail = q.mobile || q.profile === 'light' ? 0 : 1;
  const trophy = params.has('reactor')
    ? buildTrophy({ accent: ACCENT.hex, accentCss: ACCENT.css, detail: trophyDetail, variant: REACTOR })
    : buildAscent({ renderer, detail: trophyDetail, type: bufferType });
  scene.add(trophy.root);
  let ignited = false;
  // v2.2: the lightning is electric blue, like the light inside the crystal
  const sparks = buildSparks({ accent: params.has('reactor') ? ACCENT.hex : 0x4da6ff, pods: stage.pods, lite: q.profile === 'light' || q.mobile });
  scene.add(sparks.root);
  // v4: strong = a real graphics card. It gets both shadow lights, calculated corner shading and a
  // finer mirror; phones and built-in graphics get one shadow light and the shading baked in Blender.
  const strong = q.profile === 'full' && !q.mobile && q.tier >= 2;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const deckMat = deckMaterial({ taps: strong ? 15 : 9 });
  arena.stageTop.material = deckMat;
  arena.stageTop.receiveShadow = true;
  const show = showLights(scene, { strong, mobile: q.mobile });

  // stage lighting so the desks and chairs read: a soft key from the house side and a
  // violet glow from the centre of the stage, where the trophy stands
  const key = new THREE.DirectionalLight(0xc9bcff, 0);
  key.position.set(5, 11, 12);
  const core = new THREE.PointLight(ACCENT.hex, 0, 16, 1.6);
  core.position.set(0, 3.6, 0);
  const back = new THREE.DirectionalLight(0x7f9bff, 0);
  back.position.set(-9, 8, -12);
  // light bounced round the hall: just enough that nothing facing the stands is pure black
  const bounce = new THREE.HemisphereLight(0x5a6cb8, 0x2a1840, 0);
  scene.add(key, core, back, bounce);
  trophy.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.castShadow = true; } });
  // the arena's three roaming beams used to flood the deck grey: they pass over it now
  const roam = arena.anim.spots.map((x) => x.light);

  const banners = buildBanners({ M: arena.M, weak });
  scene.add(banners.root);
  const venue = buildVenue({ M: arena.M, strong });
  scene.add(venue.root);
  const people = buildPeople(arena.anim.crowd, floorCrowd(weak ? 0 : q.ultra ? 2 : 1));
  arena.anim.crowd.material.uniforms.uPeople.value = 1;
  scene.add(people);

  const reflection = createReflection(renderer, { type: bufferType });
  const floorU = arena.floor.material.uniforms;
  floorU.uWet.value = 1;
  floorU.uReflPower.value = 0.7;
  const deckMirror = createReflection(renderer, { type: bufferType });
  const deckU = deckMat.userData.u;
  deckU.uTexMatrix.value = deckMirror.textureMatrix;
  const reflHide = [...arena.anim.beams.map((b) => b.beam), arena.anim.pedestalBeam, arena.anim.flares, arena.anim.crowd, ...arena.anim.hazes.map((h) => h.mesh)];
  if (q.cheap) {
    arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uCheap.value = 1; });
    arena.anim.pedestalBeam.material.uniforms.uCheap.value = 1;
    arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uCheap.value = 1; });
    floorU.uCheap.value = 1;
  }
  floorU.uTexMatrix.value = reflection.textureMatrix;

  performance.mark('hr:stage');
  const composer = new EffectComposer(renderer, { frameBufferType: bufferType, multisampling: q.msaa });
  composer.addPass(new RenderPass(scene, camera));
  let ao = null;
  if (strong && !params.has('noao')) {
    // corner shading measured on the live picture: where chair legs meet the deck, under monitors, in seams
    ao = new N8AOPostPass(scene, camera, 4, 4);
    ao.configuration.aoRadius = 0.55;
    ao.configuration.distanceFalloff = 0.6;
    ao.configuration.intensity = 2.6;
    ao.configuration.halfRes = true;
    ao.configuration.gammaCorrection = false;
    ao.configuration.transparencyAware = false;
    ao.setQualityMode(q.ultra ? 'High' : 'Medium');
    composer.addPass(ao);
  }
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.0, luminanceSmoothing: 0.3, intensity: 0.85, radius: 0.6, levels: 7, resolutionScale: q.bloomScale });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  const vignette = new VignetteEffect({ offset: 0.3, darkness: 0.64 });
  // v2.2: a camera's shallow focus on capable graphics cards: whatever the shot is about stays sharp,
  // the far stands and anything right in front of the lens go soft. Off on phones and built-in graphics.
  const dof = (q.profile === 'full' && !q.mobile && q.tier >= 2 && !params.has('nodof')) || params.has('dof')
    ? new DepthOfFieldEffect(camera, { worldFocusDistance: 16, worldFocusRange: 38, bokehScale: 2.4, resolutionScale: q.ultra ? 0.75 : 0.5 })
    : null;
  const taa = q.taa ? new TemporalPass(camera, { type: bufferType, spins: SPINS }) : null;
  if (taa) composer.addPass(taa.settle);
  const lensPass = dof ? new EffectPass(camera, dof) : null;
  if (lensPass) composer.addPass(lensPass);
  composer.addPass(new EffectPass(camera, bloom, tone, vignette));
  if (q.smaa && !taa) composer.addPass(new EffectPass(camera, edgeSmoothing()));
  if (taa) composer.addPass(taa);
  const finish = new EffectPass(camera, new SharpenEffect(taa ? { amount: 1, ring: 0.18 } : { amount: q.mobile ? 0.35 : 0.55 }), new GrainEffect({ amount: 0.02, haze: 0.6 }));
  finish.dithering = true;
  composer.addPass(finish);

  // arcs off the trophy itself: from a ring into the core, or from a ring out to a desk
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  function trophyArc(target, opts) {
    trophy.root.updateMatrixWorld(true);
    trophy.sample(from, target ? null : to);
    // no thrown light here: it blooms into a white spot on the silver
    sparks.strike(from, target || to, { light: false, ...opts });
  }
  let trophyIdle = 1.5;
  const struck = new Array(stage.pods.length).fill(false);

  let raf = 0;
  // ---------- sizing ----------
  let viewH = innerHeight;
  let lastW = 0;
  let lastH = 0;
  let pendingResize = 0;
  let set = shots(innerWidth / innerHeight);
  const rig = createRig();
  const gov = new Governor(() => { pendingResize = 2; }, q.targetMs, TEST ? 0 : q.startStep, q.lastStep, NET ? { ease: easeOff, rest: toStill, floor: floorStep(q.dpr, q.mobile) } : {});
  // near this machine's limit, and past it: as on the home page (main.js)
  let eased = false, resting = false;
  function easeOff() {
    eased = true;
    q.reflEvery = 6;
    if (ao) ao.enabled = false;
    if (lensPass) lensPass.enabled = false;
    if (composer.multisampling) composer.multisampling = 0;
    arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uCheap.value = 1; });
    arena.anim.pedestalBeam.material.uniforms.uCheap.value = 1;
    arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uCheap.value = 1; });
    floorU.uCheap.value = 1;
  }
  function toStill() {
    if (resting || remembered().insist) return;
    resting = true;
    remember({ rest: 1 });
    cancelAnimationFrame(raf);
    html.classList.add('lite');
    html.classList.remove('gl-ready');
    gateEl.classList.add('gone');
    skipEl.hidden = true;
    fallback('too-slow');
    setTimeout(() => { renderer.dispose(); renderer.forceContextLoss(); }, 1200);
  }
  const shotFor = () => {
    if (state.mode === 'gate') return set.gate;
    if (state.mode === 'team') return (state.lean ? set.lean : set.team)(stage.pods[state.team].angle);
    if (state.mode === 'grid') return set.tall ? ringShot(grid.place()) : set.grid;
    return state.mode === 'drop' ? set.trophy : set.stage;
  };
  // the slider in hand: the camera pulls out over the chairs and rides round the ring with it
  const ride = { on: false, f: 0, to: 0 };
  const ringAngle = (f) => { const k = Math.min(8, Math.floor(f)); return THREE.MathUtils.degToRad(TEAM_ANGLE[k] + (TEAM_ANGLE[k + 1] - TEAM_ANGLE[k]) * (f - k)); };
  scene3d.scrub = (f) => {
    if (!MOTION) return;
    ride.to = f;
    if (ride.on) return;
    ride.on = true; ride.f = f;
    rig.leanTo(null);
    rig.go(set.ride(ringAngle(f)), clock, 0.5);
  };
  scene3d.toTeam = (i, hop = false, lean = false, land = false) => {
    ride.on = false;
    const next = (state.lean ? set.lean : set.team)(stage.pods[i].angle);
    rig.leanTo(null);
    if (!MOTION) return rig.go(next, clock, 0);
    if (lean) return rig.go(next, clock, 1.15);
    if (land) return rig.go(next, clock, 1.05);
    if (!hop) return rig.go(next, clock, 1.9, { swing: 0.12 });
    // desk to desk: up and out over the chairs, further the longer the trip
    const far = rig.angleTo(next, clock);
    return rig.go(next, clock, 1.1 + 0.42 * far, { rise: 0.45 + 1.0 * far, out: 0.6 + 2.0 * far });
  };
  scene3d.toStage = () => { rig.leanTo(null); rig.go(set.stage, clock, MOTION ? 1.7 : 0); };
  let follow = 0; // on a phone the camera follows the thumb once it has arrived
  scene3d.toGrid = () => {
    rig.leanTo(null);
    const next = shotFor();
    follow = clock + (MOTION ? 1.9 : 0);
    rig.go(next, clock, MOTION ? 1.9 : 0, set.tall ? { out: 2 } : {});
  };
  scene3d.tapped = (i) => banners.tap(i);
  // a banner is being pointed at: glance that way
  scene3d.turnTo = (i) => { if (MOTION && !set.tall) rig.leanTo(i < 0 ? null : (i - 4.5) * 0.16); };
  scene3d.toTrophy = () => {
    state.dropAt = clock;
    secondPulse = false;
    trophy.pulse(performance.now() / 1000);
    rig.go(set.trophy, clock, MOTION ? 1.3 : 0, { rise: -0.6, swing: 0.3 });
  };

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
    camera.updateProjectionMatrix();
    reflection.setSize(w * dpr, h * dpr, q.refl * gov.current.refl);
    floorU.tRefl.value = reflection.sharp;
    floorU.tReflBlur.value = reflection.blurred;
    deckMirror.setSize(w * dpr, h * dpr, (q.ultra ? 0.85 : strong ? 0.6 : q.refl) * gov.current.refl);
    deckU.tRefl.value = deckMirror.sharp;
    deckU.tReflBlur.value = deckMirror.blurred;
    viewH = h * dpr;
    set = shots(w / h);
    banners.layout(set.tall);
    rig.retarget(shotFor());
  }
  resize(true);
  rig.go(set.gate, 0);
  addEventListener('resize', () => { pendingResize = Math.max(pendingResize, 1); });

  // ---------- the stage itself is the menu: point at a desk to light it, click to go there ----------
  const ray = new THREE.Raycaster();
  const local = new THREE.Ray();
  const inv = new THREE.Matrix4();
  const hit = new THREE.Vector3();
  const deskBox = new THREE.Box3(new THREE.Vector3(-1.12, 0, -0.45), new THREE.Vector3(1.12, 1.5, 1.75));
  const cupBox = new THREE.Box3(new THREE.Vector3(-1.25, DIM.stageH, -1.25), new THREE.Vector3(1.25, 5.7, 1.25));
  function under(x, y) { // team index, 'cup' or -1
    ray.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, camera);
    let best = -1, d = 1e9;
    if (ray.ray.intersectBox(cupBox, hit)) { best = 'cup'; d = hit.distanceTo(camera.position); }
    stage.pods.forEach((p) => {
      local.copy(ray.ray).applyMatrix4(inv.copy(p.group.matrixWorld).invert());
      if (!local.intersectBox(deskBox, hit)) return;
      const k = hit.applyMatrix4(p.group.matrixWorld).distanceTo(camera.position);
      if (k < d) { d = k; best = p.i; }
    });
    return best;
  }
  let moved = null, over = -1;
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') moved = [e.clientX, e.clientY]; }, { passive: true });
  canvas.addEventListener('pointerleave', () => { moved = null; point(-1); });
  function point(k) {
    if (k === over) return;
    over = k;
    canvas.style.cursor = k === -1 ? '' : 'pointer';
    if (state.mode === 'stage') { state.hover = typeof k === 'number' ? k : -1; if (MOTION) rig.leanTo(state.hover < 0 ? null : stage.pods[state.hover].angle * 0.4); }
    else if (state.mode === 'team') state.hover = typeof k === 'number' && k !== state.team ? k : -1;
  }
  canvas.addEventListener('click', (e) => {
    if (state.mode !== 'stage' && state.mode !== 'team') return;
    if (uiEl.hidden) return;
    const k = under(e.clientX, e.clientY);
    if (state.mode === 'team' && k === state.team) return setLean(!state.lean);
    if (typeof k === 'number' && k >= 0) return openTeam(k, { focus: false });
    if (k === 'cup' && state.mode === 'stage') drop();
  });

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  if (matchMedia('(pointer: fine)').matches && MOTION) {
    addEventListener('pointermove', (e) => {
      pointer.tx = (e.clientX / innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
  }

  let shotCount = 0;
  let posing = false; // taking the teams' pictures

  // ---------- entering ----------
  let clock = 0; // seconds since the scene first rendered
  let secondPulse = false;
  let diveFor = DIVE;
  function enter(e) {
    if (state.mode !== 'gate') return;
    byKey = !!e && e.detail === 0 && e.isTrusted;
    state.mode = MOTION ? 'dive' : 'stage';
    state.enteredAt = clock;
    gateEl.classList.add('gone');
    skipEl.hidden = !MOTION;
    diveFor = set.tall ? 2.0 : DIVE; // a shorter flight on phones
    rig.go(set.stage, clock, MOTION ? diveFor : 0, { rise: set.tall ? -3 : -4.2, swing: -0.62 });
    if (!MOTION) { state.enteredAt = clock - 60; showStageUI(); uiEl.classList.add('show-head'); }
  }
  function skip() {
    if (state.mode !== 'dive') return;
    state.enteredAt = clock - 60;
    rig.go(set.stage, clock, 0.5);
  }
  gateEl.addEventListener('click', enter);
  skipEl.addEventListener('click', skip);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { skip(); goBack(); } });

  // ---------- frame ----------
  function renderFrame({ time, elapsed, dt }) {
    clock = elapsed;
    pointer.x = damp(pointer.x, pointer.tx, 2.5, dt);
    pointer.y = damp(pointer.y, pointer.ty, 2.5, dt);
    if (moved && !rig.busy(elapsed)) { point(under(moved[0], moved[1])); moved = null; }
    const seq = state.enteredAt === null ? -1 : elapsed - state.enteredAt;
    state.seq = seq;
    const motion = MOTION ? 1 : 0;
    const rise = seq < 0 ? 0 : clamp01((seq - 2.0) / 1.6);

    if (state.mode === 'dive' && seq >= diveFor) state.mode = 'stage';
    skipEl.hidden = state.mode !== 'dive';
    if (seq >= 2.2 && uiEl.hidden && !posing) showStageUI();
    if (seq >= 3.4 && !posing) uiEl.classList.add('show-head');

    if (state.mode === 'grid' && set.tall && elapsed >= follow) rig.go(ringShot(grid.place()), elapsed, 0);
    if (ride.on && state.mode !== 'team') ride.on = false;
    if (ride.on) {
      ride.f = damp(ride.f, ride.to, 13, dt);
      rig.steer(set.ride(ringAngle(ride.f)), elapsed);
    }
    const lens = rig.apply(camera, elapsed, { time, pointer, motion: MOTION });
    const focusDist = lens.dist;
    if (MOTION && !eased) feed.update(time);

    // "Drop in": a burst from the trophy that every station answers
    const dropT = state.dropAt === null ? -1 : elapsed - state.dropAt;
    const surge = dropT < 0 || !MOTION ? 0 : dropT < 0.9 ? dropT / 0.9 : Math.exp(-(dropT - 0.9) * 1.3);
    if (dropT >= 0.9 && !secondPulse) { secondPulse = true; trophy.pulse(time); }

    // stations: faint standby at the gate, then a power-up chain as you arrive
    stage.pods.forEach((p) => {
      const at = 1.0 + BOOT_ORDER.indexOf(p.i) * 0.14;
      const boot = seq < 0 ? 0 : clamp01((seq - at) / 0.55);
      p.power = 0.1 * clamp01(elapsed - 0.8) + 0.9 * boot;
      // each station crackles as its power comes on
      if (MOTION && boot > 0 && boot < 1 && !struck[p.i]) {
        struck[p.i] = true;
        sparks.strikePod(p, { width: 0.07, sparks: 22 });
        sparks.strikePod(p, { light: false });
      }
      p.slot.uniforms.uDraw.value = seq < 0 ? clamp01((elapsed - 1.2) / 1.6) : 1;
      const lit = state.hover === p.i || state.team === p.i;
      // a wave runs round the stations as the drop hits
      const wave = surge * Math.max(0, Math.sin(dropT * 9 - BOOT_ORDER.indexOf(p.i) * 0.7));
      p.hot = Math.max(damp(p.hot, lit ? 1 : 0, 9, dt), wave);
    });
    stage.update({ time, motion });
    banners.open(state.mode === 'grid', elapsed);
    banners.update({ now: elapsed, dt, time, hot: state.mode === 'grid' ? state.hover : -1, motion: MOTION, facing: set.tall ? ringShot(grid.place()).th : null });
    const lit = clamp01(elapsed - 0.8) * (0.62 + 0.38 * clamp01((seq - 0.8) / 1.8));
    // front-of-house wash: a low light from the stands, always over the viewer's shoulder, so the side
    // of a chair or desk that faces the camera has shape instead of going black
    {
      const az = Math.atan2(camera.position.x, camera.position.z) + 0.75;
      key.position.set(Math.sin(az) * 16, 7.5, Math.cos(az) * 16);
    }
    key.intensity = 1.1 * lit;
    back.intensity = 0.22 * lit;
    core.intensity = (22 - 17 * rise) * lit;
    bounce.intensity = 1.5 * lit;
    show.key.intensity = 1500 * lit;
    show.back.intensity = 1300 * lit;

    // the trophy rises out of the pedestal, then the stone catches light
    const ignite = seq < 0 ? 0 : clamp01((seq - 3.1) / 0.7);
    if (seq >= 3.15 && !ignited) { ignited = true; trophy.pulse(time); }
    trophy.update({ time, dt, rise, ignite, surge, motion });
    trophy.faceName(camera, dt, motion);

    // ambient crackle: a hint from the stands, busy during the power-up, then calm
    const rate = posing ? 0 : seq < 0 ? (elapsed > 1.8 ? 0.9 : 0) : seq < 4.8 ? 8 : state.mode === 'team' ? (state.lean ? 0 : 0.35) : 4;
    if (MOTION && !posing) {
      if (seq >= 3.15 && seq < 4.0 && Math.random() < dt * 16) trophyArc(null, { width: 0.07 });
      if (surge > 0.25 && Math.random() < dt * 22 * surge) {
        trophyArc(Math.random() < 0.6 ? stage.pods[(Math.random() * 10) | 0].strikes.corners[(Math.random() * 4) | 0] : null, { width: 0.075, amp: 0.1, sparks: 18 });
      }
      trophyIdle -= dt;
      if (seq > 4.5 && trophyIdle <= 0) { trophyArc(null, { width: 0.035, amp: 0.3, sparks: 4 }); trophyIdle = (0.5 + Math.random() * 1.1) / trophy.arcRate; }
    }
    sparks.update({ dt, camera, rate, hot: state.mode === 'team' ? -1 : state.hover, motion: MOTION });

    const power = powerAt(elapsed, !MOTION);
    arena.update({ time, power, motion, camera, viewHeight: viewH, pixelRatio: renderer.getPixelRatio() });
    arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uIntensity.value *= 0.3; });
    arena.anim.haloLight.intensity *= 0.3; // it washed the whole deck blue
    arena.anim.beams.forEach((b) => { if (b.kind === 'wash') b.beam.material.uniforms.uIntensity.value *= 0.45; }); // they greyed the barricades and cases behind them
    roam.forEach((l) => { l.intensity *= 0.16; });
    floorU.uPoolCols.value.forEach((c) => c.multiplyScalar(0.12));
    // the banners get the room to themselves: the beams in front of them sink while they hang
    veil = damp(veil, state.mode === 'grid' ? 0.12 : 1, MOTION ? 2.6 : 99, dt);
    if (veil < 0.99) {
      arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uIntensity.value *= veil; });
      arena.anim.beams.forEach((b) => { b.beam.material.uniforms.uIntensity.value *= veil; });
    }
    // on a tall screen the hanging screens would cover the headline: they rise out on the way in
    const clear = !set.tall || seq < 0 ? 0 : MOTION ? clamp01((seq - 0.2) / 1.8) : 1;
    arena.anim.halo.position.y = 9 * clear * clear * (3 - 2 * clear);
    // the rig's centre column flares as the trophy arrives, then stays soft behind it
    arena.anim.pedestalBeam.material.uniforms.uIntensity.value *= (params.has("reactor") ? 0.16 : 0.03) + 0.9 * Math.sin(Math.PI * clamp01((seq - 2.0) / 2.2)) + 0.8 * surge; // v2.2: almost off behind the cup, so nothing veils it
    if (dof) {
      // each shot carries its own lens: deep on the wide stage, shallow at a desk, very shallow leaning in
      const wide = lens.fr > 30;
      dof.cocMaterial.worldFocusDistance = wide ? focusDist : lens.fd;
      dof.cocMaterial.worldFocusRange = lens.fr;
      dof.bokehScale = lens.bk;
    }
    arena.anim.dust.material.uniforms.uFocus.value = focusDist;
    arena.anim.dust.material.uniforms.uAperture.value = (set.tall ? 26 : 38) * (viewH / 1000);
    scene.updateMatrixWorld();
    reflFrame++;
    // shadows follow the turning trophy; on lighter devices the slow turn doesn't need every frame
    if ((strong && !eased) || reflFrame % (eased ? 40 : 3) === 0 || reflFrame < 3) renderer.shadowMap.needsUpdate = true;
    if (reflFrame % q.reflEvery === 0 || reflFrame < 3) reflection.update(scene, camera, arena.floor, reflHide);
    if (reflFrame % q.reflEvery === q.reflEvery - 1 || reflFrame < 3) deckMirror.update(scene, camera, arena.stageTop, reflHide);
    if (taa) {
      if (posing) taa.reset(); // each team picture is its own still
      taa.blend = surge > 0.05 ? 0.3 : 0.1; // the Drop in's lightning is quick: let it through
      taa.begin([trophy.turn(), arena.anim.halo.rotation.y]);
    }
    composer.render(dt);
    venue.update({ time, power: lit, motion: MOTION });
    if (state.mode === 'grid' && !set.tall && !rig.busy(elapsed)) for (let i = 0; i < 10; i++) grid.fit(i, banners.rect(i, camera, innerWidth, innerHeight));
  }
  let reflFrame = 0;
  let veil = 1;

  // #stats shows frame rate and render resolution for tuning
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
    if (start === null) start = now - (AUTO_ENTER && MOTION ? 2200 : 0); // coming straight in, the house lights are already up
    const elapsed = (now - start) / 1000;
    renderFrame({ time: now / 1000, elapsed, dt });
    if (AUTO_ENTER && state.mode === 'gate' && elapsed > 0.5) enter();
    // the dive is short: no change of resolution in the middle of it
    if (state.mode !== 'dive') gov.sample(dtMs, now);
    if (!hanging && (state.mode === 'grid' || state.seq > 4.6 || (state.mode === 'gate' && elapsed > 4))) hangPictures();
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
    gateEl.classList.add('gone');
    fallback('context-lost');
  });
  document.addEventListener('visibilitychange', () => {
    if (TEST || resting) return;
    if (document.hidden) cancelAnimationFrame(raf);
    else { last = performance.now(); raf = requestAnimationFrame(loop); }
  });

  performance.mark('hr:composer');
  // v4: the silver mirrors this arena. One look round from the cup's place with every light on, taken
  // before the first frame is shown.
  if (trophy.reflectHall) {
    const rt = new THREE.WebGLCubeRenderTarget(trophy.hallSize, { type: bufferType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const eye = new THREE.CubeCamera(0.2, 200, rt);
    eye.position.set(0, 3.4, 0);
    arena.update({ time: 3, power: powerAt(60, true), motion: 1, camera, viewHeight: 512, pixelRatio: 1 });
    stage.pods.forEach((p) => { p.power = 1; });
    stage.update({ time: 3, motion: 0 });
    key.intensity = 0.1; back.intensity = 0.22; show.key.intensity = 1500; show.back.intensity = 1300;
    trophy.root.visible = false;
    arena.anim.pedestalBeam.visible = false;
    scene.updateMatrixWorld(true);
    renderer.shadowMap.needsUpdate = true;
    await warmScene(renderer, rt, scene, camera);
    eye.update(renderer, scene);
    trophy.root.visible = true;
    arena.anim.pedestalBeam.visible = true;
    stage.pods.forEach((p) => { p.power = 0; });
    trophy.reflectHall(rt.texture);
    rt.dispose();
  }

  performance.mark('hr:mirror');
  // compile before the first visible frame so the dive doesn't stutter
  rig.apply(camera, 0, { time: 0, pointer, motion: false });
  await Promise.all([warmScene(renderer, composer.inputBuffer, scene, camera), warmPasses(renderer, composer, camera)]);
  await warmTextures(renderer, scene, { skip: banners.root });

  performance.mark('hr:compiled');
  // The ten pictures on the lineup's banners are photographs of this stage, taken by this code: every light
  // on, one small frame each. tools/bake_pictures.py takes them ahead of time so nobody waits for them at
  // the door. If the teams have changed since, they are taken here, before the page shows.
  const BAKE = params.has('bake');
  if (BAKE || (!picturesFit(TEAMS) && !params.has('nopics'))) {
    const PW = BANNER.picW, PH = BANNER.picH;
    posing = true;
    renderer.setPixelRatio(1);
    composer.setSize(PW, PH, false);
    camera.aspect = PW / PH;
    deckMirror.setSize(PW, PH, 0.5);
    reflection.setSize(PW, PH, 0.4);
    deckU.tRefl.value = deckMirror.sharp; deckU.tReflBlur.value = deckMirror.blurred;
    floorU.tRefl.value = reflection.sharp; floorU.tReflBlur.value = reflection.blurred;
    viewH = PH;
    ignited = true;
    struck.fill(true);
    state.enteredAt = -60;
    try {
      const poses = shots(PW / PH);
      for (const p of stage.pods) {
        rig.go(poses.portrait(p.angle), 60, 0);
        reflFrame = 0;
        renderFrame({ time: 40 + p.i * 3, elapsed: 60, dt: 0.001 });
        banners.picture(p.i, canvas);
        if (BAKE) window.__teams = JSON.stringify(TEAMS);
        if (BAKE) (window.__baked ||= [])[p.i] = canvas.toDataURL('image/png');
        shotCount++;
        await new Promise((r) => setTimeout(r));
      }
    } catch (e) { console.warn('team pictures', e); }
    posing = false;
    state.enteredAt = null;
    ignited = false;
    struck.fill(false);
    stage.pods.forEach((p) => { p.power = 0; p.hot = 0; });
    clock = 0;
    reflFrame = 0;
    skipEl.hidden = true;
    rig.go(set.gate, 0);
    resize(true);
  }
  // hang the ready-made pictures, one a frame, once there is nothing better to do
  const hung = shotCount === 10 ? Promise.resolve() : null;
  let hanging = hung;
  function hangPictures() {
    if (hanging) return hanging;
    const load = (i) => { const im = new Image(); im.src = TEAM_PICTURES[i]; return im.decode().then(() => im); };
    const pics = TEAMS.map((_, i) => params.has('nopics') ? Promise.reject(new Error('off')) : load(i));
    pics.forEach((p) => p.catch(() => {}));
    hanging = (async () => {
      for (const i of [4, 5, 3, 6, 2, 7, 1, 8, 0, 9]) {
        const pic = await pics[i].catch(() => null);
        if (!pic && !banners.bare(i)) continue;
        renderer.initTexture(banners.picture(i, pic));
        if (pic) shotCount++;
        if (!TEST) await breathe();
      }
    })();
    return hanging;
  }
  if (TEST) await hangPictures();
  // one frame before anyone is looking: the last of the uploads happen here
  if (!TEST) {
    renderFrame({ time: 2.2, elapsed: 2.2, dt: 1 / 60 });
    await breathe();
    const ready = await setPace({ renderer, gov, q, resize, draw: (i) => renderFrame({ time: 2.2 + i / 60, elapsed: 2.2, dt: 1 / 60 }) });
    if (!ready) return toStill();
    pendingResize = 0;
    renderFrame({ time: 2.2, elapsed: 2.2, dt: 1 / 60 });
  }

  performance.mark('hr:pictures');
  html.classList.add('gl-ready');
  if (TEST) {
    // deterministic frames for screenshots: enter at 6 s, then look `seq` seconds into the visit
    window.__hr = {
      quality: q,
      state,
      view(name, angle) { rig.go(typeof set[name] === 'function' ? set[name](angle) : set[name], clock, 0); },
      shot(th, r, y, look, fov = 40) { rig.go({ th, r, y, lx: look[0], ly: look[1], lz: look[2], fov, lift: 0 }, clock, 0); },
      sparks: () => sparks.stats(),
      trophy() {
        let tris = 0;
        trophy.root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
        return { tris: Math.round(tris) };
      },
      drop() { $('.drop').click(); },
      open(i) { openTeam(i, { focus: false }); }, lean(on) { setLean(on); }, under, openGrid, pictures: () => shotCount, picturesFit: picturesFit(TEAMS), settle(on) { banners.settle(on); veil = on ? 0.12 : 1; },
      place: () => camera.position.toArray(),
      strike(i) { sparks.strikePod(stage.pods[i % stage.pods.length]); },
      stepSparks(seconds) { for (let t = 0; t < seconds; t += 1 / 60) sparks.update({ dt: 1 / 60, camera, rate: 0, motion: MOTION }); },
      renderAt({ seq = -1, frames = 2, warm = 0 } = {}) {
        if (seq >= 0 && state.mode === 'gate') { clock = 6; enter(); }
        const elapsed = seq < 0 ? 6 : 6 + seq;
        for (let i = 0; i < warm; i++) { sparks.update({ dt: 1 / 60, camera, rate: seq < 0 ? 0.6 : 5, hot: state.hover, motion: MOTION }); }
        for (let i = 0; i < frames; i++) renderFrame({ time: elapsed + i / 60, elapsed: elapsed + i / 60, dt: 1 / 60 });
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
  gateEl.classList.add('gone');
  fallback('boot-error');
});
