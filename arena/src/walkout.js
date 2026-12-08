// Walkout intro: a title-fight entrance through a tunnel under the lower bowl, out onto the floor,
// then a crane up and back that lands exactly on the site's opening view (placeCamera at T = 0).
// Rendered offline to video (tools/render_walkout.py); the live site never animates this itself.
//
// World: the tunnel runs along +z at x = 0 (the hero camera's side of the bowl). Its mouth opens at the
// front wall of the lower bowl (r = DIM.floorR) through a gap in the crowd barrier.
import * as THREE from 'three';
import { DIM } from './dims.js';
import { merge } from './arena.js';
import { stripMaterial } from './materials.js';
import { placeCamera } from './choreography.js';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const ramp = (start, dur, t) => clamp((t - start) / dur, 0, 1);

// tunnel shape, metres
export const TUNNEL = {
  halfW: 1.7, // clear half width
  wall: 0.8, // side wall thickness
  h: 2.9, // clear height
  slab: 0.3, // ceiling thickness
  z0: DIM.floorR, // mouth
  z1: 37.5, // back
};
// half-angles of the gaps cut for the tunnel: lower bowl (at the front wall) and crowd barrier (r 24.3)
export const BOWL_GAP = Math.asin((TUNNEL.halfW + 0.25) / DIM.floorR);
export const BARRIER_GAP = Math.asin(1.9 / 24.3);

// height of the lower bowl's seating surface at radius r (smooth line through the stepped profile)
const bowlY = (r) => 1.5 + Math.max(0, r - DIM.floorR) * (0.42 / 0.95);

export function buildTunnel(M, accentHex = null) {
  const T = TUNNEL;
  const g = new THREE.Group();
  const strips = [];
  const len = T.z1 - T.z0;
  const zc = (T.z0 + T.z1) / 2;
  const wallH = (z) => Math.max(T.h + T.slab, bowlY(z) + 0.05);

  // side walls: a portal block at the mouth, then following the bowl's rake
  const side = new THREE.Shape();
  side.moveTo(T.z0, 0);
  side.lineTo(T.z1, 0);
  side.lineTo(T.z1, wallH(T.z1));
  const steps = 24;
  for (let i = steps; i >= 0; i--) {
    const z = T.z0 + (len * i) / steps;
    side.lineTo(z, wallH(z));
  }
  side.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(side, { depth: T.wall, bevelEnabled: false });
  // shape x -> world z, shape y -> world y, extrude z -> world x
  wallGeo.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  const left = wallGeo.clone().translate(-T.halfW - T.wall, 0, 0);
  const right = wallGeo.clone().translate(T.halfW, 0, 0);

  // ceiling slab and, behind the portal, a raked cover that closes the slot up to the seats
  const slab = new THREE.BoxGeometry(T.halfW * 2, T.slab, len).translate(0, T.h + T.slab / 2, zc);
  const coverZ0 = T.z0 + (T.h + T.slab - 1.5) / (0.42 / 0.95);
  const coverLen = T.z1 - coverZ0;
  const cover = new THREE.BoxGeometry(T.halfW * 2, 0.12, Math.hypot(coverLen, bowlY(T.z1) - bowlY(coverZ0)));
  cover.rotateX(-Math.atan2(bowlY(T.z1) - bowlY(coverZ0), coverLen));
  cover.translate(0, (bowlY(T.z1) + bowlY(coverZ0)) / 2 - 0.02, (T.z1 + coverZ0) / 2);
  const back = new THREE.BoxGeometry(T.halfW * 2, T.h, 0.3).translate(0, T.h / 2, T.z1 + 0.15);
  // near-black and rough: the arena's spots reach in here (no shadows), so keep the walls from greying out
  // (unlit: the arena's spots have no shadows and would light the inside of a closed tunnel)
  const shell = new THREE.MeshBasicMaterial({ color: 0x020306 });
  g.add(new THREE.Mesh(merge([left, right, slab, cover, back]), shell));

  // floor: dark lacquer so the strips smear a reflection along it
  const floorMat = new THREE.MeshPhysicalMaterial({ color: 0x030406, metalness: 0.0, roughness: 0.38, clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 0.6 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(T.halfW * 2, len + 0.4).rotateX(-Math.PI / 2).translate(0, 0.004, zc), floorMat);
  g.add(floor);

  // ribs: steel portal frames every 1.6 m give the walk its speed
  const ribs = [];
  for (let z = T.z0 + 0.9; z < T.z1 - 0.4; z += 1.6) {
    ribs.push(new THREE.BoxGeometry(0.14, T.h, 0.12).translate(-T.halfW + 0.07, T.h / 2, z));
    ribs.push(new THREE.BoxGeometry(0.14, T.h, 0.12).translate(T.halfW - 0.07, T.h / 2, z));
    ribs.push(new THREE.BoxGeometry(T.halfW * 2, 0.14, 0.12).translate(0, T.h - 0.07, z));
  }
  g.add(new THREE.Mesh(merge(ribs), new THREE.MeshBasicMaterial({ color: 0x0b0f18 })));

  // LED strips run back-to-front (uv.x 0 at the back): they chase toward the arena on the bass hit
  const runner = (x, y, w, h) => {
    const s = new THREE.BoxGeometry(w, h, len - 0.2);
    // uv.x along the length: rebuild from z
    const pos = s.attributes.position;
    const uv = s.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, 1 - (pos.getZ(i) / (len - 0.2) + 0.5), uv.getY(i));
    s.translate(x, y, zc);
    return s;
  };
  const cool = new THREE.Mesh(merge([
    runner(-T.halfW + 0.03, 0.05, 0.04, 0.04), runner(T.halfW - 0.03, 0.05, 0.04, 0.04),
  ]), stripMaterial({ color: 0x4f8dff, intensity: 3.4 }));
  const hot = new THREE.Mesh(merge([
    runner(-T.halfW + 0.05, T.h - 0.05, 0.05, 0.05), runner(T.halfW - 0.05, T.h - 0.05, 0.05, 0.05),
  ]), stripMaterial({ color: accentHex ?? 0x9d00ff, intensity: 3.0 }));
  g.add(cool, hot);
  strips.push({ mat: cool.material, group: 'tunnel' }, { mat: hot.material, group: 'tunnel' });

  // portal frame around the mouth (reveals up the sides and across the top)
  const frame = merge([
    new THREE.BoxGeometry(0.06, T.h, 0.06).translate(-T.halfW - 0.03, T.h / 2, T.z0 - 0.02),
    new THREE.BoxGeometry(0.06, T.h, 0.06).translate(T.halfW + 0.03, T.h / 2, T.z0 - 0.02),
    new THREE.BoxGeometry(T.halfW * 2 + 0.12, 0.06, 0.06).translate(0, T.h + 0.03, T.z0 - 0.02),
  ]);
  const portal = new THREE.Mesh(frame, stripMaterial({ color: 0xdde9ff, intensity: 3.2 }));
  g.add(portal);
  strips.push({ mat: portal.material, group: 'portal' });

  // rails on the wall tops, glowing down the rake to the mouth (what a phone sees from the opening view)
  const rails = [];
  for (const sx of [-1, 1]) {
    const x = sx * (T.halfW + T.wall / 2);
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const z = T.z0 + (len * i) / 24;
      pts.push(new THREE.Vector3(x, wallH(z) + 0.03, z));
    }
    rails.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.025, 6, false));
  }
  const rail = new THREE.Mesh(merge(rails), stripMaterial({ color: accentHex ?? 0x9d00ff, intensity: 1.3 }));
  g.add(rail);
  strips.push({ mat: rail.material, group: 'tunnel' });

  return { group: g, strips };
}

// ---------- timeline ----------
// t = seconds since the tap. The poster (frame before the tap) is walkPower(0) with nothing struck.
export const WALK = {
  walkEnd: 3.2, // reach the floor
  craneEnd: 5.8, // land on the opening view
  end: 6.4, // hold, then hand over to the live site
};

export function walkPower(t) {
  const p = {
    tunnel: ramp(0.0, 0.5, t),
    portal: t > 0.04 ? 1 : 0,
    haze: 0.25 + 0.75 * ramp(1.2, 1.2, t),
    rings: ramp(0.9, 1.0, t),
    dust: 0.2 + 0.8 * ramp(3.6, 1.0, t),
    stage: 0.15 + 0.85 * ramp(2.2, 0.8, t),
    desks: ramp(2.6, 0.6, t),
    halo: ramp(3.35, 0.55, t),
    under: ramp(1.0, 0.8, t),
    ticker: ramp(1.1, 1.0, t),
    beams: ramp(0.12, 0.9, t),
    crowd: 0.08 + 0.92 * ramp(0.55, 0.7, t),
    waveAngle: 0,
    waveOn: 0,
    waveWidth: 40,
  };
  // the roar: one wave all the way round the bowl, starting behind you
  const w = ramp(0.6, 1.9, t);
  if (w > 0 && w < 1) {
    p.waveAngle = w * Math.PI * 2;
    p.waveOn = Math.sin(w * Math.PI);
  }
  // moving heads lock onto the walker, then let go during the crane
  p.lockOn = smooth(0.12, 0.45, t) * (1 - smooth(2.7, 3.7, t));
  return p;
}

// ---------- camera ----------
const _hero = new THREE.PerspectiveCamera();
const _look = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

const WALK_Z0 = 33.8;
const WALK_Z1 = 22.6;
const EYE = 1.65;

// walker's position along the walk (eased start, steady stride, slowing as they reach the floor)
function walkZ(t) {
  const u = clamp(t / WALK.walkEnd, 0, 1);
  const e = u < 0.25 ? 2 * u * u : u < 0.8 ? 0.125 + (u - 0.25) : 0.675 + (1 - Math.pow(1 - (u - 0.8) / 0.2, 2)) * 0.1;
  return THREE.MathUtils.lerp(WALK_Z0, WALK_Z1, e / 0.775);
}

export function lockTarget(t, out) {
  // the floor a few metres ahead of the walker; waits at the mouth while they're in the tunnel
  return out.set(0, 0, Math.min(walkZ(t) - 5.0, DIM.floorR - 1.0));
}

export function walkCamera(camera, t, { mobile, time = 20 }) {
  const fovWalk = mobile ? 66 : 50;
  // pose on the walk
  const z = walkZ(t);
  const stride = 1.85; // steps per second
  const going = smooth(0.0, 0.35, t) * (1 - smooth(WALK.walkEnd - 0.5, WALK.walkEnd, t));
  const bob = Math.abs(Math.sin(t * stride * Math.PI)) * 0.045 * going;
  const sway = Math.sin(t * stride * Math.PI * 0.5) * 0.035 * going;
  const walkPos = new THREE.Vector3(sway, EYE + bob, z);
  _look.set(sway * 0.4, 3.0, 0);

  // the opening view (pointer centred)
  _hero.aspect = camera.aspect;
  placeCamera(_hero, 0, { mobile, time, pointer: { x: 0, y: 0 }, motion: true });

  if (t <= WALK.walkEnd) {
    camera.position.copy(walkPos);
    camera.fov = fovWalk;
    camera.up.copy(_up);
    camera.lookAt(_look);
    // a touch of roll with the stride
    camera.rotateZ(sway * 0.12);
  } else {
    const k = smooth(WALK.walkEnd, WALK.craneEnd, t);
    // crane: quadratic curve up and back over the portal to the opening view
    const a = new THREE.Vector3(0, EYE, WALK_Z1);
    const c = new THREE.Vector3(_hero.position.x * 0.4, Math.max(_hero.position.y, 5.6) * 0.95, WALK_Z1 + 1.6);
    const b = _hero.position;
    const s = k;
    camera.position.set(0, 0, 0)
      .addScaledVector(a, (1 - s) * (1 - s))
      .addScaledVector(c, 2 * s * (1 - s))
      .addScaledVector(b, s * s);
    _m.lookAt(a, _look.set(0, 3.0, 0), _up);
    _qa.setFromRotationMatrix(_m);
    _qb.copy(_hero.quaternion);
    camera.quaternion.slerpQuaternions(_qa, _qb, smooth(0.0, 1.0, k));
    camera.fov = THREE.MathUtils.lerp(fovWalk, _hero.fov, k);
  }
  camera.updateProjectionMatrix();
  return Math.hypot(camera.position.x, camera.position.y - DIM.stageH, camera.position.z);
}
