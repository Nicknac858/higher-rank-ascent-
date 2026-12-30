// The tournament stage as it stands on show night, for the pages that look at it from outside: the home
// page and the Command Center. Same desks, people, deck, trophy and lights as the tournament page, so
// all three pages show one place. The tournament page itself drives these parts from its own main.js.
import * as THREE from 'three';
import { buildDuoStage } from './tournament/stage.js';
import { buildAscent } from './tournament/ascent.js';
import { deckMaterial, loadStationLight, showLights } from './tournament/real.js';
import { buildWorldFeed } from './tournament/screens.js';
import { buildPeople } from './tournament/people.js';
import { buildVenue, floorCrowd } from './tournament/venue.js';
import { createReflection } from './reflection.js';
import { powerAt } from './choreography.js';

// far: seen from the booth, a long way off: simpler models, no mirror on the deck, monitors stand still
export async function buildShow({ scene, arena, renderer, quality: q, accent, type, far = false }) {
  await loadStationLight().catch(() => {});
  const weak = far || q.mobile || q.profile === 'light';
  const strong = !far && q.profile !== 'light' && !q.mobile && q.tier >= 2;
  const detail = weak ? 0 : 1;

  const feed = buildWorldFeed(renderer, { width: weak ? 640 : 1024, steps: 44, every: weak ? 8 : 3 });
  feed.all(20);
  const stage = buildDuoStage({ feed: feed.texture, accent: accent.hex, accentCss: accent.css, materials: arena.M, detail });
  const trophy = buildAscent({ renderer, detail, type });
  const venue = buildVenue({ M: arena.M, strong, far });
  arena.anim.crowd.material.uniforms.uPeople.value = 1;
  const people = buildPeople(arena.anim.crowd, floorCrowd(weak ? 0 : q.ultra ? 2 : 1));
  scene.add(stage.root, trophy.root, venue.root, people);
  if (far) stage.pods.forEach((p) => p.small.forEach((o) => { o.visible = false; }));
  if (far && q.mobile) stage.fine.forEach((o) => { o.visible = false; });

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const deck = deckMaterial({ taps: strong ? 15 : 9 });
  const deckU = deck.userData.u;
  arena.stageTop.material = deck;
  arena.stageTop.receiveShadow = true;
  const show = showLights(scene, { strong, mobile: q.mobile });
  trophy.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) o.castShadow = true; });

  const key = new THREE.DirectionalLight(0xc9bcff, 0);
  const back = new THREE.DirectionalLight(0x7f9bff, 0);
  back.position.set(-9, 8, -12);
  const bounce = new THREE.HemisphereLight(0x5a6cb8, 0x2a1840, 0);
  scene.add(key, back, bounce);

  const floorU = arena.floor.material.uniforms;
  floorU.uWet.value = 1;
  floorU.uReflPower.value = 0.75;
  const mirror = far ? null : createReflection(renderer, { type });
  if (mirror) deckU.uTexMatrix.value = mirror.textureMatrix; else deckU.uMirror.value = 0;
  const hide = [...arena.anim.beams.map((b) => b.beam), arena.anim.pedestalBeam, arena.anim.flares, arena.anim.crowd, ...arena.anim.hazes.map((h) => h.mesh)];
  const pools = floorU.uPoolCols.value;
  const wash = arena.anim.beams.filter((b) => b.kind === 'wash');
  let frame = 0;

  // the trophy mirrors this hall: one look round from its place with everything lit
  {
    const rt = new THREE.WebGLCubeRenderTarget(trophy.hallSize, { type, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const eye = new THREE.CubeCamera(0.2, 200, rt), cam = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
    eye.position.set(0, 3.4, 0);
    cam.position.set(0, 6, 30);
    arena.update({ time: 3, power: powerAt(60, true), motion: 1, camera: cam, viewHeight: 512, pixelRatio: 1 });
    lights({ camera: cam, lit: 1 });
    stage.pods.forEach((p) => { p.power = 1; });
    stage.update({ time: 3, motion: 0 });
    trophy.root.visible = arena.anim.pedestalBeam.visible = false;
    scene.updateMatrixWorld(true);
    renderer.shadowMap.needsUpdate = true;
    eye.update(renderer, scene);
    trophy.root.visible = arena.anim.pedestalBeam.visible = true;
    trophy.reflectHall(rt.texture);
    rt.dispose();
  }

  function lights({ camera, lit }) {
    // a low light from the house, always over the viewer's shoulder, so what faces the camera has shape
    const az = Math.atan2(camera.position.x, camera.position.z) + 0.75;
    key.position.set(Math.sin(az) * 16, 7.5, Math.cos(az) * 16);
    key.intensity = 1.1 * lit;
    back.intensity = 0.3 * lit;
    bounce.intensity = 1.35 * lit;
    show.key.intensity = 1700 * lit;
    show.back.intensity = 1500 * lit;
  }

  // the trophy alone on a clear ground, for the glass window that shows the prize
  function portrait(size = 900) {
    const solo = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 1, 1, 60), home = trophy.root.parent;
    solo.environment = scene.environment;
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(-4, 8, 9);
    solo.add(trophy.root, sun);
    cam.position.set(4.6, 4.3, 12.6);
    cam.lookAt(0, 3.42, 0);
    trophy.update({ time: 7, dt: 0.6, rise: 1, ignite: 1, surge: 0, motion: 1 });
    solo.updateMatrixWorld(true);
    const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, samples: 4 });
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(rt);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(solo, cam);
    const px = new Float32Array(size * size * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    renderer.setRenderTarget(was);
    renderer.setClearAlpha(alpha);
    rt.dispose();
    home.add(trophy.root);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), img = g.createImageData(size, size);
    const film = (v) => { v = Math.max(0, v) * 0.8; v = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14); return 255 * Math.pow(Math.min(1, v), 1 / 2.2); };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = ((size - 1 - y) * size + x) * 4, o = (y * size + x) * 4, a = Math.min(1, px[i + 3]);
      for (let k = 0; k < 3; k++) img.data[o + k] = a > 0 ? film(px[i + k] / a) : 0;
      img.data[o + 3] = 255 * a;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  return {
    portrait,
    stage, trophy, venue, people, strong,
    setSize(w, h, k) {
      if (!mirror) return;
      mirror.setSize(w, h, k);
      deckU.tRefl.value = mirror.sharp;
      deckU.tReflBlur.value = mirror.blurred;
    },
    // call after arena.update: it settles the arena's own rig round the lit stage
    update({ time, dt, power, camera, motion }) {
      const on = power.desks ?? 1, up = power.stage ?? 1, dim = 1 - 0.25 * (power.screenFocus || 0);
      stage.pods.forEach((p) => {
        const k = THREE.MathUtils.clamp(on * 1.9 - ((p.i * 7) % 10) * 0.09, 0, 1); // the desks come on one after another
        p.power = k;
        p.slot.uniforms.uDraw.value = k;
      });
      stage.update({ time, motion });
      if (!far && motion) feed.update(time);
      trophy.update({ time, dt, rise: 1, ignite: up, surge: 0, motion });
      venue.update({ time, power: up, motion: !!motion });
      lights({ camera, lit: up * dim });
      // looking into a lamp, its sheen greys the whole deck: ease that lamp off as you come round to face it
      const r = Math.hypot(camera.position.x, camera.position.z) || 1;
      for (const l of [show.key, show.back]) {
        const facing = -(camera.position.x * l.position.x + camera.position.z * l.position.z) / (r * Math.hypot(l.position.x, l.position.z));
        l.intensity *= 1 - 0.62 * THREE.MathUtils.smoothstep(facing, 0.1, 0.95);
      }
      // seen from up in the rig the deck would throw both lamps straight back at the lens
      const high = THREE.MathUtils.smoothstep(camera.position.y, 11, 19);
      show.key.intensity *= 1 - 0.72 * high;
      show.back.intensity *= 1 - 0.6 * high;
      arena.anim.hazes.forEach((h) => { h.mesh.material.uniforms.uIntensity.value *= 0.45; });
      wash.forEach((b) => { b.beam.material.uniforms.uIntensity.value *= 0.5; });
      arena.anim.haloLight.intensity *= 0.3;
      arena.anim.spots.forEach((s) => { s.light.intensity *= 0.16; });
      arena.anim.pedestalBeam.material.uniforms.uIntensity.value *= 0.05;
      pools.forEach((c) => c.multiplyScalar(0.2));
      frame++;
      // only the crystals turn, slowly: their shadow does not need every frame
      if (frame < 4 || frame % (strong ? 2 : far ? 40 : 6) === 0) renderer.shadowMap.needsUpdate = true;
    },
    // the deck's own mirror, on the frames the floor's is not drawn where the device alternates
    reflect(camera) {
      if (mirror && (frame < 4 || frame % q.reflEvery === q.reflEvery - 1)) mirror.update(scene, camera, arena.stageTop, hide);
    },
  };
}
