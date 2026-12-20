// Fits the booth out as a working production room and runs it: a monitor bridge over the glass
// (multiview, programme, preview, ON AIR), the video desk on the left wing (switcher, camera control,
// shading and router monitors, talkback), the streaming desk on the right wing (stream control,
// clean feed, broadcast mic on a boom, stream deck) and the producer's desk on the tier.
// Nobody is in the room, but someone just was: headsets put down, a talkback mic that lights up,
// a cursor still typing, the switcher cutting on its own.
import * as THREE from 'three';
import { ROOM } from './room.js';
import { gearMaterials, display, monitorOnStand, monitorOnArm, switcher, productionSwitcher, rcp, keyboard, streamDeck, gooseneck, boomMic, headset, laptop, onAir, audioConsole, mouse } from './gear.js';
import { buildScreen, overlays, sample } from './screens.js';
import { CAMS } from './feeds.js';

const R = ROOM;
const TOP = R.deskH + 0.006; // wing desk surface
const PTOP = R.tierH + R.deskH + 0.0225; // producer desk surface
// the colour each camera's picture throws into the room from the screens over the glass
const SHOT_TINT = { 1: 0xa9bcff, 2: 0xcaa8ff, 3: 0xdbe9ff, 4: 0xb0b4ff, 5: 0xe2aaff };
const shotColor = new THREE.Color();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// a point on a console wing: s runs along the angled glass from the side wall (0) to the corner (1),
// off is the distance in from the glass (0.4 = window edge of the desk, 1.22 = operator edge)
export function wing(side, s, off) {
  const ax = side * (R.hw - 0.05);
  const bx = side * R.xc;
  const dx = bx - ax;
  const dz = R.zf - R.zs;
  const L = Math.hypot(dx, dz);
  const ux = dx / L;
  const uz = dz / L;
  // inward normal
  const nx = side < 0 ? -uz : uz;
  const nz = side < 0 ? ux : -ux;
  return { x: ax + ux * L * s + nx * off, z: R.zs + uz * L * s + nz * off, yaw: Math.atan2(nx, nz) };
}

export function buildStations({ room, feeds, quality, accentCss = '#9d00ff' }) {
  const lightProfile = quality.profile === 'light';
  const M = gearMaterials();
  const root = new THREE.Group();
  room.root.add(root);
  const lite = quality.mobile || quality.profile === 'light';
  const screens = [];
  const lights = [];
  const placed = []; // everything standing on a desk (for contact shadows)
  const put = (obj, x, y, z, yaw = 0) => { obj.position.set(x, y, z); obj.rotation.y = yaw; root.add(obj); placed.push(obj); return obj; };
  const feedTex = (id) => feeds.byId[id]?.rt.texture;

  // ---------- monitor bridge over the centre glass ----------
  const BY = 2.66; // display centre height
  const BZ = -2.93;
  const BW = 1.7;
  const BH = 0.956;
  {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.06, 0.08), M.darkMetal);
    rail.position.set(0, R.h - 0.07, BZ - 0.06);
    root.add(rail);
    for (const x of [-2.2, -0.8, 0.8, 2.2]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 10), M.alu);
      rod.position.set(x, R.h - 0.02, BZ - 0.06);
      root.add(rod);
    }
  }
  const tilt = 0.13; // tipped forward, toward the people below
  const bridge = [
    { key: 'mv', x: -(BW + 0.09), draw: overlays.multiview },
    { key: 'pgm', x: 0, draw: overlays.program },
    { key: 'pvw', x: BW + 0.09, draw: overlays.preview },
  ];
  const mvTiles = [];
  {
    const tw = 333; const th = 187; const gap = 6; const x0 = (1024 - (3 * tw + 2 * gap)) / 2; const y0 = 44;
    const ids = [1, 2, 3, 4, 5, 0];
    ids.forEach((id, i) => mvTiles.push({ x: x0 + (i % 3) * (tw + gap), y: y0 + Math.floor(i / 3) * (th + gap), w: tw, h: th, id, name: id ? CAMS[id - 1].name : 'PGM' }));
  }
  const B = {};
  for (const b of bridge) {
    const d = display(M, BW, BH);
    d.group.position.set(b.x, BY, BZ);
    d.group.rotation.x = tilt;
    root.add(d.group);
    // hanger from the rail
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.04, R.h - 0.1 - (BY + BH / 2), 0.03), M.darkMetal);
    h.position.set(b.x, (R.h - 0.1 + BY + BH / 2) / 2, BZ - 0.06);
    root.add(h);
    const tiles = b.key === 'mv' ? mvTiles : [{ x: 0, y: 0, w: 1024, h: 576 }];
    const scr = buildScreen({ dom: true, w: BW, h: BH, px: 1024, draw: b.draw, tiles, every: b.key === 'mv' ? 0.2 : 0.25, brightness: 0.95 });
    d.anchor.add(scr.group);
    screens.push(scr);
    B[b.key] = scr;
  }
  // the light the three screens throw into the room (one panel for all three)
  if (lightProfile) {
    const l = new THREE.PointLight(0xbcc8ff, 1.8, 5.5, 2);
    l.position.set(0, BY - 0.3, BZ + 0.6);
    root.add(l);
    lights.push({ light: l, base: 1.8, key: 'pgm' });
  } else {
    const l = new THREE.RectAreaLight(0xbcc8ff, 1.35, 3 * BW + 0.18, BH);
    l.position.set(0, BY, BZ + 0.03);
    l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -Math.sin(tilt), Math.cos(tilt))); // shines where the screens face
    root.add(l);
    lights.push({ light: l, base: 1.35, key: 'pgm' });
  }
  const air = onAir(M);
  air.group.position.set(0, BY + BH / 2 + 0.13, BZ - 0.02);
  air.group.rotation.x = tilt;
  root.add(air.group);

  // ---------- video desk (left wing) ----------
  const sw = switcher(M);
  {
    const p = wing(-1, 0.7, 0.98);
    put(sw.group, p.x, TOP, p.z, p.yaw);
  }
  const rcps = [];
  for (let i = 0; i < 5; i++) {
    const p = wing(-1, 0.12 + i * 0.085, 0.98);
    const r = rcp(M);
    put(r.group, p.x, TOP, p.z, p.yaw);
    rcps.push(r);
  }
  const L1 = monitorOnArm(M, 0.6, 0.34, { reach: 0.28, height: 0.44 });
  { const p = wing(-1, 0.72, 0.62); put(L1.group, p.x, TOP, p.z, p.yaw); }
  const L2 = monitorOnArm(M, 0.6, 0.34, { reach: 0.28, height: 0.44 });
  { const p = wing(-1, 0.42, 0.62); put(L2.group, p.x, TOP, p.z, p.yaw); }
  const shadeTile = { x: 12, y: 40, w: 461, h: 259 };
  const shading = buildScreen({ dom: true, w: 0.6, h: 0.34, px: 768, draw: overlays.shading, tiles: [shadeTile], every: 0.3 });
  L1.anchor.add(shading.group);
  const router = buildScreen({ dom: true, w: 0.6, h: 0.34, px: 768, draw: overlays.router, every: 1.0 });
  L2.anchor.add(router.group);
  screens.push(shading, router);
  const kbL = keyboard(M);
  put(kbL.group, -2.5, TOP, R.zf + 1.02, 0);
  const talkL = gooseneck(M);
  { const p = wing(-1, 0.93, 0.7); put(talkL.group, p.x, TOP, p.z, p.yaw); }
  const hsL = headset(M);
  put(hsL.group, -2.12, TOP, R.zf + 1.0, 0.7);
  for (const [x, z, k] of [[-2.35, R.zf + 0.55, 0]]) {
    const m = monitorOnStand(M, 0.5, 0.28, { lift: 0.08 });
    put(m.group, x, TOP, z + 0.1, k);
    const s = buildScreen({ dom: true, w: 0.5, h: 0.28, px: 768, draw: overlays.preview, tiles: [{ x: 0, y: 0, w: 768, h: 432 }], every: 0.3 });
    m.anchor.add(s.group);
    screens.push(s);
    B.pvwDesk = s;
  }

  // ---------- streaming desk (right wing) ----------
  const R1 = monitorOnArm(M, 0.7, 0.4, { reach: 0.3, height: 0.46 });
  { const p = wing(1, 0.74, 0.62); put(R1.group, p.x, TOP, p.z, p.yaw); }
  const R2 = monitorOnArm(M, 0.6, 0.34, { reach: 0.28, height: 0.44 });
  { const p = wing(1, 0.43, 0.62); put(R2.group, p.x, TOP, p.z, p.yaw); }
  const streamTile = { x: 14, y: 46, w: 384, h: 216 };
  const stream = buildScreen({ dom: true, w: 0.7, h: 0.4, px: 768, draw: overlays.stream, tiles: [streamTile], every: 0.4 });
  R1.anchor.add(stream.group);
  const clean = buildScreen({ dom: true, w: 0.6, h: 0.34, px: 768, draw: (g, W, H, s) => { g.clearRect(0, 0, W, H); g.font = '600 22px "Plex Mono HR", monospace'; g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(14, 14, 250, 36); g.fillStyle = '#e9f0ff'; g.fillText('CLEAN FEED · REC', 24, 40); g.fillStyle = '#ff3348'; g.beginPath(); g.arc(W - 34, 32, 10 + (Math.floor(s.t * 2) % 2) * 0, 0, 7); g.fill(); }, tiles: [{ x: 0, y: 0, w: 768, h: 432 }], every: 0.5 });
  R2.anchor.add(clean.group);
  screens.push(stream, clean);
  const mic = boomMic(M);
  { const p = wing(1, 0.88, 0.5); put(mic.group, p.x, TOP, p.z, p.yaw); }
  const deck = streamDeck(M);
  { const p = wing(1, 0.6, 1.02); put(deck.group, p.x, TOP, p.z, p.yaw); }
  const kbR = keyboard(M);
  { const p = wing(1, 0.76, 1.05); put(kbR.group, p.x, TOP, p.z, p.yaw); }
  const hsR = headset(M);
  { const p = wing(1, 0.38, 1.0); put(hsR.group, p.x, TOP, p.z, p.yaw + 2.2); }
  const kbC = keyboard(M);
  put(kbC.group, 2.35, TOP, R.zf + 1.02, 0);
  const talkR = gooseneck(M, { lean: 0.6 });
  put(talkR.group, 2.05, TOP, R.zf + 0.7, -0.3);

  // ---------- producer's desk (tier): the director's position (v2.2) ----------
  // The big switcher sits in the middle, right in front of you; scopes either side of the view of the
  // stage; the run-of-show and programme screens, the audio console and a keyboard to the right; the
  // laptop, talkback mic and headset to the left.
  const swP = productionSwitcher(M);
  put(swP.group, 0, PTOP, R.tierZ + 0.5, 0);
  const scopeL = monitorOnStand(M, 0.27, 0.17, { lift: 0.035 });
  put(scopeL.group, -0.58, PTOP, R.tierZ + 0.12, 0.22);
  const scopeR = monitorOnStand(M, 0.27, 0.17, { lift: 0.035 });
  put(scopeR.group, 0.58, PTOP, R.tierZ + 0.12, -0.22);
  const vec = buildScreen({ dom: true, w: 0.27, h: 0.17, px: 384, draw: overlays.vectorscope, every: 0.25, brightness: 0.9 });
  scopeL.anchor.add(vec.group);
  const wav = buildScreen({ dom: true, w: 0.27, h: 0.17, px: 384, draw: overlays.waveform, every: 0.25, brightness: 0.9 });
  scopeR.anchor.add(wav.group);
  screens.push(vec, wav);
  const P1 = monitorOnStand(M, 0.6, 0.34);
  put(P1.group, 1.8, PTOP, R.tierZ + 0.3, -0.46);
  const P2 = monitorOnStand(M, 0.6, 0.34);
  put(P2.group, 1.14, PTOP, R.tierZ + 0.2, -0.2);
  const ros = buildScreen({ dom: true, w: 0.6, h: 0.34, px: 768, draw: overlays.runofshow, every: 0.6 });
  P1.anchor.add(ros.group);
  const ppTiles = [{ x: 12, y: 14, w: 366, h: 206, id: 'pgm' }, { x: 390, y: 14, w: 366, h: 206, id: 'pvw' }];
  const pp = buildScreen({ dom: true, w: 0.6, h: 0.34, px: 768, draw: overlays.pgmpvw, tiles: ppTiles, every: 0.3 });
  P2.anchor.add(pp.group);
  screens.push(ros, pp);
  const lap = laptop(M);
  put(lap.group, -1.2, PTOP, R.tierZ + 0.42, 0.24);
  const codeScr = buildScreen({ dom: true, w: lap.screen[0], h: lap.screen[1], px: 512, draw: overlays.code, every: 0.12, brightness: 0.8 });
  lap.anchor.add(codeScr.group);
  codeScr.element?.classList.add('cc-screen-laptop'); // dimmed on phones, where the heading covers it
  screens.push(codeScr);
  const talkP = gooseneck(M);
  put(talkP.group, -0.9, PTOP, R.tierZ + 0.2, 0.2);
  const hsP = headset(M);
  put(hsP.group, -1.66, PTOP, R.tierZ + 0.52, 2.6);
  const kbP2 = keyboard(M);
  put(kbP2.group, 1.56, PTOP, R.tierZ + 0.64, -0.3);
  const mouseP = mouse(M);
  put(mouseP.group, 1.9, PTOP, R.tierZ + 0.7, -0.36);
  const mixP = audioConsole(M);
  put(mixP.group, 1.04, PTOP, R.tierZ + 0.6, -0.1);
  // the lit keys colour the desk round the switcher: red on the programme side, teal on the other
  if (!lightProfile) {
    for (const [x, hex] of [[-0.42, 0xff3048], [0.3, 0x2fe0d8]]) {
      const l = new THREE.PointLight(hex, 0.16, 1.1, 2);
      l.position.set(x, PTOP + 0.2, R.tierZ + 0.62);
      root.add(l);
    }
  }
  // the producer's screens light the desk
  {
    // a small point light is far cheaper than an area light and reads the same at this size
    const l = new THREE.PointLight(0xc4ceff, 0.5, 2.4, 2);
    l.position.set(1.3, PTOP + 0.3, R.tierZ + 0.45);
    root.add(l);
    lights.push({ light: l, base: 0.5 });
  }

  // ---------- running the show ----------
  const state = {
    t: 0, accent: accentCss, pgm: 1, pvw: 2, pgmName: 'WIDE', pvwName: 'STAGE', left: 0,
    tiles: mvTiles, levels: new Array(12).fill(0.4), lower: 0, shade: 2,
    bitrate: new Array(60).fill(6000), chat: [], segment: 2, segT: 0, segLeft: 0, typed: 0, talk: -1,
  };
  const ppState = { ...state, tiles: ppTiles };
  const bit = sample.walker(7, 5560, 6240, 90);
  const lvls = state.levels.map((_, i) => sample.walker(31 + i, 0.15, 0.92, 0.22));
  let chatAt = 0;
  let chatI = 0;
  let lastCut = -1;
  let cutAt = -10;
  let bitAt = 0;

  function update({ time, dt, sw: s, crowd = 0, force = false }) {
    state.t = time;
    state.pgm = s.pgm;
    state.pvw = s.pvw;
    state.pgmName = CAMS[s.pgm - 1].name;
    state.pvwName = CAMS[s.pvw - 1].name;
    state.left = s.left;
    if (s.cut !== lastCut) { lastCut = s.cut; cutAt = time; }
    // lower third: up for six seconds every forty
    const lt = time % 40;
    state.lower = lt > 12 && lt < 18 ? Math.min(1, (lt - 12) * 2, (18 - lt) * 2) : 0;
    state.shade = s.pvw;
    for (let i = 0; i < state.levels.length; i++) state.levels[i] = state.levels[i] * 0.7 + (lvls[i]() * (0.75 + 0.35 * crowd)) * 0.3;
    if (time - bitAt > 0.5 || force) { bitAt = time; state.bitrate.push(bit()); state.bitrate.shift(); }
    if (time - chatAt > 2.1 || state.chat.length === 0) {
      chatAt = time;
      const n = force ? 8 : 1;
      for (let k = 0; k < n; k++) {
        const [u, m] = sample.chatPool[chatI % sample.chatPool.length];
        state.chat.push([u, m, sample.chatColors[chatI % sample.chatColors.length]]);
        chatI++;
      }
      while (state.chat.length > 8) state.chat.shift();
    }
    const SEG = 95;
    state.segment = 2 + Math.floor(time / SEG);
    state.segT = (time % SEG) / SEG;
    state.segLeft = SEG - (time % SEG);
    state.typed = Math.floor((time * 11) % 520);
    // talkback: the producer keys a channel for a few seconds now and then
    const tk = time % 23;
    state.talk = tk > 4 && tk < 7.5 ? 0 : tk > 14 && tk < 16 ? 2 : -1;
    Object.assign(ppState, state, { tiles: ppTiles });

    // live pictures on the tiles
    for (const tile of B.mv.tiles) tile.feed = tile.id ? feedTex(tile.id) : feedTex(s.pgm);
    B.pgm.tiles[0].feed = feedTex(s.pgm);
    B.pvw.tiles[0].feed = feedTex(s.pvw);
    B.pvwDesk.tiles[0].feed = feedTex(s.pgm);
    shading.tiles[0].feed = feedTex(s.pvw);
    stream.tiles[0].feed = feedTex(s.pgm);
    clean.tiles[0].feed = feedTex(s.pgm);
    pp.tiles[0].feed = feedTex(s.pgm);
    pp.tiles[1].feed = feedTex(s.pvw);

    // at most two screens redraw a frame, so texture uploads never bunch up into a stutter
    let drawn = 0;
    for (const scr of screens) if (scr.update(time, scr === pp ? ppState : state, dt, force, force || drawn < 2)) drawn++;

    // hardware follows the show
    const mixing = s.cut % 3 === 0;
    const sinceCut = time - cutAt;
    const tbar = mixing ? (s.cut % 2 ? 1 - smooth(0, 0.9, sinceCut) : smooth(0, 0.9, sinceCut)) : s.cut % 2;
    sw.set(s.pgm, s.pvw, time, tbar);
    swP.set(s.pgm, s.pvw, time, tbar);
    rcps.forEach((r, i) => r.setTally(i + 1 === s.pgm ? 'pgm' : i + 1 === s.pvw ? 'pvw' : null, time, i));
    talkP.setTalk(state.talk >= 0);
    talkL.setTalk((time % 31) > 20 && (time % 31) < 22.5);
    talkR.setTalk(false);
    deck.update(time);
    mixP.update(time, crowd);
    air.set(true);
    // the programme screen's light jumps a touch on each cut, and takes the colour of the new shot
    const kick = 1 + 0.25 * Math.exp(-sinceCut * 6);
    shotColor.set(SHOT_TINT[s.pgm] || 0xbcc8ff);
    for (const l of lights) {
      l.light.intensity = l.base * (l.key === 'pgm' ? kick : 1);
      if (l.key === 'pgm') l.light.color.lerp(shotColor, Math.min(1, dt * 3));
    }
  }

  return { root, update, screens, lite, placed };
}
