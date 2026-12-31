// Live camera feeds: the arena rendered from broadcast camera positions into small textures, which
// the booth's monitors show. They are the same arena you see through the glass, live: when a beam
// sweeps past the window it sweeps across the monitors too. A switcher cuts between them on its own.
import * as THREE from 'three';

const TAU = Math.PI * 2;

// Each camera moves the way its real counterpart would: a locked-off wide, a slow stage push, a
// crowd camera panning the bowl, a jib craning round the stage, a camera looking up at the halo.
export const CAMS = [
  {
    id: 1, name: 'WIDE', fov: 34,
    move(t, cam) { const a = 1.62 + Math.sin(t * 0.03) * 0.05; cam.position.set(Math.sin(a) * 31, 10.5, Math.cos(a) * 31); cam.lookAt(0, 3.6, 0); },
  },
  {
    id: 2, name: 'STAGE', fov: 26,
    move(t, cam) { const a = 2.55 + Math.sin(t * 0.07) * 0.35; const r = 10.5 - Math.sin(t * 0.05) * 1.2; cam.position.set(Math.sin(a) * r, 2.3, Math.cos(a) * r); cam.lookAt(0, 1.7, 0); },
  },
  {
    id: 3, name: 'RIG', fov: 50,
    move(t, cam) { const a = 0.6 + t * 0.035; cam.position.set(Math.sin(a) * 9.5, 1.3, Math.cos(a) * 9.5); cam.lookAt(0, 14.5, 0); },
  },
  {
    id: 4, name: 'JIB', fov: 44,
    move(t, cam) { const a = t * 0.06 + 0.8; cam.position.set(Math.sin(a) * 15.5, 7.4 + Math.sin(t * 0.13) * 2.6, Math.cos(a) * 15.5); cam.lookAt(0, 3.2, 0); },
  },
  {
    id: 5, name: 'CROWD', fov: 46,
    move(t, cam) { cam.position.set(-6, 1.4, -21); const a = Math.PI + 0.25 + Math.sin(t * 0.05) * 0.5; cam.lookAt(-6 + Math.sin(a) * 30, 7.5, -21 + Math.cos(a) * 30); },
  },
];

// the switcher's running order: which camera, for how long (seconds). Loops, never on a beat.
const RUN = [[1, 6.5], [2, 4.2], [4, 5.6], [3, 3.8], [2, 4.9], [5, 3.4], [4, 6.1], [1, 4.4], [3, 4.6], [2, 3.6]];
const RUN_LEN = RUN.reduce((s, r) => s + r[1], 0);

export function switcherAt(t) {
  let k = ((t % RUN_LEN) + RUN_LEN) % RUN_LEN;
  for (let i = 0; i < RUN.length; i++) {
    if (k < RUN[i][1]) {
      return { pgm: RUN[i][0], pvw: RUN[(i + 1) % RUN.length][0], into: k, left: RUN[i][1] - k, cut: Math.floor(t / RUN_LEN) * RUN.length + i };
    }
    k -= RUN[i][1];
  }
  return { pgm: 1, pvw: 2, into: 0, left: 1, cut: 0 };
}

export function createFeeds({ renderer, scene, arena, quality, type = THREE.HalfFloatType, people = null }) {
  const lite = quality.mobile || quality.profile === 'light';
  const lightProfile = quality.profile === 'light';
  // phones 320 wide; built-in graphics 480 (fill is cheap at this size, draw calls are what cost)
  const W = quality.mobile ? 320 : lightProfile ? 480 : 640;
  const H = Math.round((W * 9) / 16);
  const samples = lite ? 0 : 4;
  const feeds = CAMS.map((c) => {
    const cam = new THREE.PerspectiveCamera(c.fov, 16 / 9, 0.3, 380);
    cam.layers.enable(1); // the people in the stands
    const rt = new THREE.WebGLRenderTarget(W, H, { type, samples, depthBuffer: true });
    // mipmapped: a 640-wide picture on a monitor a few hundred pixels across stays clean, no shimmer
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    rt.texture.generateMipmaps = true;
    rt.texture.anisotropy = 4;
    return { ...c, cam, rt, last: -1 };
  });
  const byId = Object.fromEntries(feeds.map((f) => [f.id, f]));

  const floorU = arena.floor.material.uniforms;
  const crowdU = arena.anim.crowd.material.uniforms;
  const flareU = arena.anim.flares.material.uniforms;
  const pedU = arena.anim.pedestalBeam.material.uniforms;
  const beamU = arena.anim.beams.map((b) => b.beam.material.uniforms);
  const hazes = arena.anim.hazes.map((h) => h.mesh);

  function renderFeed(f, time) {
    f.move(time, f.cam);
    f.cam.updateMatrixWorld();
    // points (crowd, lens flares) are sized for the main view: size them for this little frame
    const scale = crowdU.uScale.value;
    const fscale = flareU.uScale.value;
    const k = H / (2 * Math.tan(THREE.MathUtils.degToRad(f.fov) / 2));
    // feeds have no bloom, so crowd lights and lens points are drawn a little larger to read the same
    crowdU.uScale.value = k * 1.9;
    flareU.uScale.value = k * 1.4;
    // the floor mirror is aimed for the main camera; from here keep it a soft sheen
    const reflPower = floorU.uReflPower.value;
    floorU.uReflPower.value = reflPower * 0.25;
    floorU.uCamPos.value.copy(f.cam.position);

    // feeds use the arena's lighter shaders and skip the big haze sheets: on a monitor across the
    // room the difference doesn't show, and it saves a lot of pixel work
    const cheap = [floorU.uCheap, pedU.uCheap, ...beamU.map((u) => u.uCheap)];
    const was = cheap.map((u) => u.value);
    cheap.forEach((u) => { u.value = 1; });
    hazes.forEach((h) => { h.visible = false; });
    arena.anim.dust.visible = false;
    if (people && lite) people.visible = f.id === 5; // phones and built-in graphics: figures only in the crowd shot

    renderer.setRenderTarget(f.rt);
    renderer.clear();
    renderer.render(scene, f.cam);

    cheap.forEach((u, i) => { u.value = was[i]; });
    hazes.forEach((h) => { h.visible = true; });
    arena.anim.dust.visible = true;
    if (people) people.visible = true;

    crowdU.uScale.value = scale;
    flareU.uScale.value = fscale;
    floorU.uReflPower.value = reflPower;
    f.last = time;
  }

  let frame = 0;
  let turn = 0;
  // At most one feed a frame. The camera on air every other frame (30 a second at 60 fps); the
  // others take turns in the gaps (about 7 a second each). On phones, or when the frame-rate
  // governor has stepped down (budget 1), the others refresh less often still; budget 0 = none.
  function update(time, { cam = null, budget = lite ? 1 : 2 } = {}) {
    const sw = switcherAt(time);
    const keep = renderer.getRenderTarget();
    const camPos = floorU.uCamPos.value.clone();
    let f = null;
    if (budget > 0) {
      const pgmEvery = lightProfile ? 3 : 2;
      if (frame % pgmEvery === 0) f = byId[sw.pgm];
      else if (frame % (budget > 1 && !lightProfile ? 4 : lightProfile ? 12 : 8) === 1) {
        const rest = feeds.filter((x) => x.id !== sw.pgm);
        f = rest[turn++ % rest.length];
      }
    }
    if (f) renderFeed(f, time);
    frame++;
    renderer.setRenderTarget(keep);
    floorU.uCamPos.value.copy(cam ? cam.position : camPos);
    return sw;
  }

  // render every feed once (first frame, screenshots)
  function prime(time) {
    const keep = renderer.getRenderTarget();
    const camPos = floorU.uCamPos.value.clone();
    for (const f of feeds) renderFeed(f, time);
    renderer.setRenderTarget(keep);
    floorU.uCamPos.value.copy(camPos);
  }

  return { feeds, byId, update, prime, size: [W, H] };
}

export { TAU };
