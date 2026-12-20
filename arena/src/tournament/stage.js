// Ten duo stations around the centre of the stage: desk, two chairs, two monitors, and a lit
// slot drawn into the stage floor. Each station powers up and highlights on its own.
import * as THREE from 'three';
import { DIM, rbox, at, merge, shadowMaterial, shadowPatch, spillMaterial } from '../arena.js';
import { gamingChair, gamingDeskSet, leatherGrain, TEAM_KITS, TEAM_KEYCAPS } from '../gear/esports.js';
import { stripMaterial, fogUniforms } from '../materials.js';
import { makeKeyboardTexture, drawChevrons, DISPLAY, MONO } from '../textures.js';
import { TEAMS, TEAM_ANGLE } from './teams.js';

export const DESK_R = 5.2;
const SEATS = [-0.5, 0.4]; // local x of the two stations on a desk
const CHAIR_Z = 1.05;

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

function monitorTexture(team, accent) {
  const named = team.seats.filter(Boolean);
  return canvasTexture(512, 288, (g, W, H) => {
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#2a0852');
    grad.addColorStop(1, '#05020d');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    drawChevrons(g, W - 150, 46, 110, 150, 3, accent, 0.3);
    g.fillStyle = '#f4eeff';
    g.textBaseline = 'alphabetic';
    g.font = `800 78px ${DISPLAY}`;
    g.fillText(`TEAM ${team.id}`, 30, 122);
    if (team.confirmed) {
      // locked in: the player tag big, a gold-to-aqua CONFIRMED chip with a tick, and a rainbow bar
      g.font = `800 40px ${DISPLAY}`;
      g.fillStyle = '#ffffff';
      g.fillText((named[0] || 'ZB PRO').toUpperCase(), 32, 182);
      const cg = g.createLinearGradient(32, 0, 330, 0);
      cg.addColorStop(0, '#ffb547');
      cg.addColorStop(1, '#2ff3d2');
      g.fillStyle = cg;
      g.beginPath();
      g.roundRect(30, 200, 300, 46, 23);
      g.fill();
      g.strokeStyle = '#120626';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(52, 223);
      g.lineTo(62, 234);
      g.lineTo(82, 212);
      g.stroke();
      g.fillStyle = '#120626';
      g.font = `800 28px ${DISPLAY}`;
      g.fillText('CONFIRMED', 96, 234);
      const bar = g.createLinearGradient(0, 0, W, 0);
      ['#2f7dff', '#9d00ff', '#ff3d9a', '#ffb547', '#2ff3d2'].forEach((c, k) => bar.addColorStop(k / 4, c));
      g.fillStyle = bar;
      g.fillRect(0, H - 22, W, 22);
      return;
    }
    g.font = `500 30px ${MONO}`;
    g.fillStyle = '#c9a8ff';
    g.fillText(named.length ? named.join(' + ').toUpperCase() : 'SEAT OPEN', 32, 180);
    g.fillStyle = accent;
    g.fillRect(0, H - 22, W, 22);
  });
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
        float fill = inside * (grid * 0.05 + 0.015 + uHot * 0.09);
        float k = (line * (0.55 + corner * 1.7) * chase + glow) * on * (0.45 + 0.75 * uPower + 1.6 * uHot)
                + head * line * 4.0 + fill * on * (0.3 + uPower);
        gl_FragColor = vec4(uColor * k * 1.6, 1.0);
      }
    `,
  });
}

export function buildDuoStage({ accent, accentCss, materials: M, detail = 1 }) {
  const root = new THREE.Group();
  // real-world hardware: racing chairs, thin-bezel monitors, keycap keyboards, mice on stitched mats
  const chairParts = gamingChair({ detail });
  const desk = gamingDeskSet({ detail });

  // one merged geometry per material for a whole desk, instanced ten times
  const shift = (geos, x, y, z, ry = 0) => geos.map((g0) => {
    const g = g0.clone();
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return g;
  });
  const parts = { leather: [], panels: [], chairMetal: [], plastic: [], keycaps: [], keys: [], pad: [], deskBody: [] };
  for (const x of SEATS) {
    parts.leather.push(...shift(chairParts.L, x, 0, CHAIR_Z, Math.PI));
    parts.panels.push(...shift(chairParts.Pn, x, 0, CHAIR_Z, Math.PI));
    parts.chairMetal.push(...shift(chairParts.Mt, x, 0, CHAIR_Z, Math.PI));
    parts.plastic.push(...shift(chairParts.P, x, 0, CHAIR_Z, Math.PI));
    parts.plastic.push(...shift(desk.P, x, 0.74, -0.08));
    parts.leather.push(...shift(desk.L, x, 0.74, -0.08));
    parts.chairMetal.push(...shift(desk.Mt, x, 0.74, -0.08));
    parts.keycaps.push(...shift(desk.Kc, x, 0.74, -0.08));
    parts.keys.push(...shift(desk.K, x, 0.74, -0.08));
    parts.pad.push(...shift(desk.Pd, x, 0.74, -0.08));
  }
  // the desk: a thinner top with a soft edge on steel T-legs, cable tray, front panel for the team plate
  parts.deskBody.push(at(rbox(2.0, 0.04, 0.74, 0.012), 0, 0.72, 0));
  parts.deskBody.push(at(rbox(1.86, 0.5, 0.04, 0.012), 0, 0.42, -0.31));
  for (const sx of [-1, 1]) {
    parts.chairMetal.push(at(rbox(0.07, 0.66, 0.05, 0.01, 1), sx * 0.86, 0.36, -0.02));
    parts.chairMetal.push(at(rbox(0.08, 0.03, 0.68, 0.01, 1), sx * 0.86, 0.015, 0.0));
    parts.chairMetal.push(at(rbox(0.06, 0.03, 0.6, 0.008, 1), sx * 0.86, 0.69, 0.0));
  }
  parts.chairMetal.push(at(rbox(1.66, 0.03, 0.05, 0.008, 1), 0, 0.69, 0.27));
  parts.chairMetal.push(at(rbox(1.4, 0.05, 0.12, 0.006, 1), 0, 0.64, -0.18));

  const keyMat = new THREE.MeshBasicMaterial({ map: makeKeyboardTexture(), color: new THREE.Color(0, 0, 0), toneMapped: false });
  const deskMat = M.metalDark;
  // bolsters and keycaps take each team's colour through the instance colour
  const grain = leatherGrain();
  const panelMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.44, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 1, normalMap: grain, normalScale: new THREE.Vector2(0.35, 0.35) });
  const keycapMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.7 });
  const instanced = [
    [parts.leather, M.chair], [parts.panels, panelMat], [parts.chairMetal, M.chairMetal], [parts.plastic, M.plastic],
    [parts.keycaps, keycapMat], [parts.keys, keyMat], [parts.pad, M.matte], [parts.deskBody, deskMat],
  ].map(([geos, mat]) => {
    const im = new THREE.InstancedMesh(merge(geos), mat, TEAMS.length);
    root.add(im);
    return im;
  });
  const [, panelIM, , , keycapIM] = instanced;
  const kit = new THREE.Color();
  TEAMS.forEach((team, i) => {
    kit.set(TEAM_KITS[i % TEAM_KITS.length]).multiplyScalar(0.5);
    panelIM.setColorAt(i, kit);
    keycapIM.setColorAt(i, kit.set(TEAM_KEYCAPS[i % TEAM_KEYCAPS.length]));
  });

  const screenGeo = merge(SEATS.flatMap((x) => shift(desk.S, x, 0.74, -0.08)));
  // stitching and every RGB light of the station (monitor ring, chin light, keyboard underglow, mouse, mat edge)
  const pipingGeo = merge(SEATS.flatMap((x) => [...shift(chairParts.A, x, 0, CHAIR_Z, Math.PI), ...shift(desk.A, x, 0.74, -0.08)]));
  const stripGeo = new THREE.PlaneGeometry(1.9, 0.028);
  stripGeo.rotateY(Math.PI);
  stripGeo.translate(0, 0.69, -0.376);
  // v2.2: white light bars up both ends of the desk front (the white
  // accents of a broadcast desk); they come on with the station
  const edgeGeo = merge([-1, 1].map((sx) => { const g = new THREE.PlaneGeometry(0.024, 0.5); g.rotateY(Math.PI); g.translate(sx * 0.905, 0.42, -0.3312); return g; }));
  const plateGeo = new THREE.PlaneGeometry(0.72, 0.36);
  plateGeo.rotateY(Math.PI);
  plateGeo.translate(0, 0.42, -0.334);
  const slotGeo = new THREE.PlaneGeometry(2.35, 2.55);
  slotGeo.rotateX(-Math.PI / 2);
  slotGeo.translate(0, 0.006, 0.42);

  // v2: every station sits on the floor (soft footprints under the desk and both chairs) and its front
  // light line puts a pool of light on the stage in front of it
  const shadowGeo = merge([
    shadowPatch(2.75, 1.5, 0, 0, 0),
    ...SEATS.map((x) => shadowPatch(1.0, 1.0, x, 0, CHAIR_Z)),
  ]);
  const poolGeo = new THREE.PlaneGeometry(1.9, 0.95);
  poolGeo.rotateX(-Math.PI / 2);
  poolGeo.translate(0, 0.005, -0.38 - 0.475);

  const m4 = new THREE.Matrix4();
  const pods = TEAMS.map((team, i) => {
    const t = THREE.MathUtils.degToRad(TEAM_ANGLE[i]);
    const pos = new THREE.Vector3(DESK_R * Math.sin(t), DIM.stageH, DESK_R * Math.cos(t));
    m4.makeRotationY(t).setPosition(pos);
    instanced.forEach((im) => im.setMatrixAt(i, m4));
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = t;
    root.add(group);

    const screenMat = new THREE.MeshBasicMaterial({ map: monitorTexture(team, accentCss), color: new THREE.Color(0, 0, 0), toneMapped: false });
    const kitCol = new THREE.Color(TEAM_KITS[i % TEAM_KITS.length]);
    const pipingMat = new THREE.MeshStandardMaterial({ color: kitCol, roughness: 0.5, metalness: 0.1, emissive: kitCol, emissiveIntensity: 0 });
    const stripMat = stripMaterial({ color: accent, intensity: 3.0 });
    const plateMat = new THREE.MeshBasicMaterial({ map: plateTexture(team, accentCss), transparent: true, color: new THREE.Color(0, 0, 0), toneMapped: false });
    const slot = slotMaterial(accent);
    group.add(new THREE.Mesh(screenGeo, screenMat));
    group.add(new THREE.Mesh(pipingGeo, pipingMat));
    group.add(new THREE.Mesh(stripGeo, stripMat));
    const edgeMat = stripMaterial({ color: 0xdfeaff, intensity: 1.35 });
    group.add(new THREE.Mesh(edgeGeo, edgeMat));
    group.add(new THREE.Mesh(plateGeo, plateMat));
    const shadow = new THREE.Mesh(shadowGeo, shadowMaterial());
    shadow.renderOrder = 1;
    group.add(shadow);
    const pool = spillMaterial(new THREE.Color(accent), 1.3);
    const poolMesh = new THREE.Mesh(poolGeo, pool);
    poolMesh.renderOrder = 2;
    group.add(poolMesh);
    const slotMesh = new THREE.Mesh(slotGeo, slot);
    slotMesh.renderOrder = 1;
    group.add(slotMesh);
    group.updateMatrixWorld(true);

    const world = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld);
    return {
      team, i, angle: t, group, screenMat, pipingMat, stripMat, edgeMat, plateMat, slot, pool,
      power: 0, hot: 0,
      // where a card's lead line lands, and places electricity can strike
      anchor: world(0, 1.55, 0),
      strikes: {
        monitors: SEATS.flatMap((x) => [world(x - 0.31, 1.3, -0.1), world(x + 0.31, 1.3, -0.1)]),
        chairs: SEATS.flatMap((x) => [world(x - 0.3, 0.7, CHAIR_Z), world(x + 0.3, 0.7, CHAIR_Z), world(x, 1.45, CHAIR_Z + 0.34)]),
        corners: [world(-1.0, 0.74, -0.37), world(1.0, 0.74, -0.37), world(-1.0, 0.74, 0.37), world(1.0, 0.74, 0.37)],
        floor: [world(-1.18, 0.01, -0.85), world(1.18, 0.01, -0.85), world(-1.18, 0.01, 1.69), world(1.18, 0.01, 1.69), world(-1.18, 0.01, 0.5), world(1.18, 0.01, 0.5)],
      },
    };
  });
  instanced.forEach((im) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); });

  // power: 0..1 per station, draw: 0..1 floor outline, hot: 0..1 highlight
  function update({ time, motion }) {
    let keys = 0;
    for (const p of pods) {
      const booting = p.power > 0.02 && p.power < 0.98;
      const flick = booting && motion ? (Math.sin(time * 38 + p.i * 7) > 0.1 ? 1 : 0.45) : 1;
      p.screenMat.color.setScalar((0.04 + 1.25 * p.power + 0.7 * p.hot) * flick);
      p.pipingMat.emissiveIntensity = 0.7 * p.power + 1.8 * p.hot;
      p.stripMat.uniforms.uPower.value = p.power;
      p.stripMat.uniforms.uIntensity.value = 3.0 + 4.0 * p.hot;
      p.stripMat.uniforms.uTime.value = time;
      p.edgeMat.uniforms.uPower.value = p.power;
      p.edgeMat.uniforms.uIntensity.value = 1.35 + 1.2 * p.hot;
      p.edgeMat.uniforms.uTime.value = time;
      p.plateMat.color.setScalar(0.12 + 1.1 * p.power + 1.6 * p.hot);
      p.pool.uniforms.uPower.value = p.power;
      p.pool.uniforms.uIntensity.value = 1.3 + 1.2 * p.hot;
      p.pool.uniforms.uTime.value = time;
      p.slot.uniforms.uPower.value = p.power;
      p.slot.uniforms.uHot.value = p.hot;
      p.slot.uniforms.uTime.value = time;
      keys += p.power;
    }
    keyMat.color.setScalar(0.9 * keys / pods.length);
  }

  return { root, pods, update };
}
