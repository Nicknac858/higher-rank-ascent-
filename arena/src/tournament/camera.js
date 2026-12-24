// Camera shots for the tournament page. A shot is held in cylindrical coordinates around the
// stage so that moving between shots always orbits the centre and never cuts through the trophy.
import * as THREE from 'three';

// fd / fr / bk: what the lens is focused on (m), how deep the sharp zone is (m), how large the blur gets.
// sway: how much the camera breathes and follows the pointer.
const shot = (th, r, y, look, fov, lift = 0, lens = {}) => ({ th, r, y, lx: look[0], ly: look[1], lz: look[2], fov, lift, fd: 16, fr: 38, bk: 2.4, sway: 1, ...lens });

// a place given the way a desk sees it: x along the desk, r out from the centre of the stage
const at = (a, x, r) => [r * Math.sin(a) + x * Math.cos(a), r * Math.cos(a) - x * Math.sin(a)];
function deskShot(a, [x, r, y], [lx, lr, ly], fov, lift, lens) {
  const [px, pz] = at(a, x, r), [tx, tz] = at(a, lx, lr);
  return shot(Math.atan2(px, pz), Math.hypot(px, pz), y, [tx, ly, tz], fov, lift, lens);
}

export function shots(aspect) {
  const tall = aspect < 0.9;
  // narrow landscape windows widen the lens so the side stations stay in frame
  const wideFov = Math.max(40, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(33)) / Math.max(aspect, 0.9))));
  const f = (v) => Math.max(v, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(v / 2)) * 1.6 / Math.max(aspect, 0.9))));
  return {
    tall,
    gate: tall ? shot(0, 42, 10, [0, 5.2, 0], 58, 0.1) : shot(0, 28.5, 9.4, [0, 4.2, 0], 40, 0.12),
    // the trophy with the champion over it, the ten desks round their feet
    stage: tall ? shot(0, 24, 16, [0, 3.7, 0], 53, 0.05) : shot(0, 17.8, 9.6, [0, 4.75, 0], Math.max(42, wideFov), 0),
    // over the shoulder of the empty chairs: both seats in the team's colour, both screens, the trophy beyond
    team: (a) => (tall
      ? deskShot(a, [1.36, 8.25, 3.08], [-0.1, 5.25, 1.62], 64, 0.09, { fd: 3.2, fr: 12, bk: 2.4, sway: 0.45 })
      : deskShot(a, [1.72, 7.3, 2.48], [-0.16, 5.1, 1.72], f(44), 0.035, { fd: 2.5, fr: 11, bk: 3.2, sway: 0.45 })),
    // riding round the ring while the slider is in hand: higher and further out, two or three desks in view
    ride: (a) => (tall
      ? deskShot(a, [0.7, 11.6, 5.3], [0, 4.6, 1.2], 60, 0.09, { fd: 7, fr: 40, bk: 2, sway: 0.2 })
      : deskShot(a, [1.2, 10.2, 4.1], [0, 4.4, 1.4], f(46), 0.04, { fd: 6, fr: 40, bk: 2, sway: 0.2 })),
    // leaning in over the keyboard
    lean: (a) => (tall
      ? deskShot(a, [0.62, 5.98, 2.12], [0.32, 5.05, 1.84], 56, 0.08, { fd: 1.0, fr: 2.6, bk: 3.6, sway: 0.16 })
      : deskShot(a, [0.66, 5.8, 1.95], [0.25, 5.02, 1.755], f(41), 0.0, { fd: 0.95, fr: 2.2, bk: 4.6, sway: 0.14 })),
    // the grid: low on the house side, all ten banners either side of the trophy
    grid: shot(0, 15.6, 4.3, [0, 4.6, -4], f(42), 0, { fr: 60, sway: 0.6 }),
    // each team's picture for its banner: their screens, headset and lit keys from beside the seat
    portrait: (a) => deskShot(a, [0.98, 6.5, 2.5], [0.2, 4.95, 1.74], 48, 0, { fd: 2.0, fr: 9, bk: 3, sway: 0 }),
    // from low down, looking up at the pair of them
    trophy: tall ? shot(0.5, 17, 3.6, [0, 6.3, 0], 54, 0.03) : shot(0.5, 12.4, 3.3, [0, 5.5, 0], f(52), 0.02),
  };
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const KEYS = ['th', 'r', 'y', 'lx', 'ly', 'lz', 'fov', 'lift', 'fd', 'fr', 'bk', 'sway'];

// Every move starts from wherever the camera is AND however fast it is going, and settles without a
// jolt, so a second click, flick or swipe in the middle of a move bends the path instead of restarting it.
export function createRig() {
  const current = shot(0, 31, 8.4, [0, 4.7, 0], 40);
  const vel = Object.fromEntries(KEYS.map((k) => [k, 0]));
  let from = null, v0 = null, to = null, t0 = 0, dur = 0, bend = {}, lastT = 0;
  const lean = { th: 0, y: 0, lx: 0, lz: 0, tth: 0, tx: 0, tz: 0 };
  const look = new THREE.Vector3();

  function evaluate(now, into) {
    if (!to) return into;
    const u = from && dur > 0 ? THREE.MathUtils.clamp((now - t0) / dur, 0, 1) : 1;
    if (u >= 1) return Object.assign(into, to);
    const u3 = u * u * u, u4 = u3 * u, u5 = u4 * u;
    const pos = 10 * u3 - 15 * u4 + 6 * u5, mom = u - 6 * u3 + 8 * u4 - 3 * u5;
    // a bump that starts and ends flat, for lifting over desks and swinging round
    const s = Math.sin(Math.PI * u), hump = s * s;
    for (const k of KEYS) into[k] = from[k] + (k === 'th' ? wrap(to.th - from.th) : to[k] - from[k]) * pos + v0[k] * dur * mom;
    into.th += (bend.swing || 0) * hump;
    into.y += (bend.rise || 0) * hump;
    into.r = Math.max(2.4, into.r + (bend.out || 0) * hump);
    into.fov = Math.min(100, Math.max(12, into.fov));
    into.fd = Math.max(0.3, into.fd);
    into.fr = Math.max(0.8, into.fr);
    return into;
  }
  const probe = {};
  // steered by hand (the slider): the speed is read off the picture itself, so letting go at any moment keeps it
  let steering = false, seen = null, speed = null;

  return {
    // jump or travel to a shot. bend: { rise, out, swing } shapes the path between
    go(next, now, seconds = 0, b = {}) {
      if (seconds > 0) {
        const thrown = steering && speed && now - seen.t < 0.12 ? speed : null;
        const p = { ...evaluate(now, current) };
        const e = 1 / 240, moving = from && now < t0 + dur;
        if (moving) evaluate(now - e, probe);
        from = p;
        v0 = Object.fromEntries(KEYS.map((k) => [k, thrown ? thrown[k] : moving ? (k === 'th' ? wrap(p.th - probe.th) : p[k] - probe[k]) / e : 0]));
      } else from = null;
      steering = false;
      to = { ...shot(0, 1, 1, [0, 0, 0], 40), ...next };
      t0 = now;
      dur = seconds;
      bend = b;
    },
    // how far round the stage a shot is from here
    angleTo(next, now) { return Math.abs(wrap(next.th - evaluate(now, current).th)); },
    // keep the same travel but update the destination (window resize)
    retarget(next) { to = { ...shot(0, 1, 1, [0, 0, 0], 40), ...next }; },
    // steer: change where the current move ends, or once it has arrived simply be there
    steer(next, now) {
      to = { ...shot(0, 1, 1, [0, 0, 0], 40), ...next };
      if (now >= t0 + dur) from = null;
      if (!steering) { steering = true; seen = speed = null; }
    },
    busy(now) { return !!from && now - t0 < dur; },
    // turn a little toward a place on the stage (the station being pointed at in the grid)
    leanTo(angle) {
      lean.tth = angle === null ? 0 : wrap(angle) * 0.055;
      lean.tx = angle === null ? 0 : Math.sin(angle) * 0.9;
      lean.tz = angle === null ? 0 : Math.cos(angle) * 0.5;
    },
    apply(camera, now, { time, pointer, motion }) {
      const dt = Math.min(0.1, Math.max(0, now - lastT));
      lastT = now;
      const s = evaluate(now, current);
      if (steering) {
        const gap = seen ? now - seen.t : 0;
        if (gap > 0.001 && gap < 0.12) speed = Object.fromEntries(KEYS.map((k) => [k, THREE.MathUtils.clamp((k === 'th' ? wrap(s.th - seen.s.th) : s[k] - seen.s[k]) / gap, -40, 40)]));
        seen = { s: { ...s }, t: now };
      }
      const e = motion ? 1 - Math.exp(-3.2 * dt) : 0;
      lean.th += (lean.tth - lean.th) * e; lean.lx += (lean.tx - lean.lx) * e; lean.lz += (lean.tz - lean.lz) * e;
      // close to a desk the camera keeps creeping, the way a hand-held one does
      const w = s.sway;
      const th = s.th + lean.th + (motion ? (Math.sin(time * 0.1) * 0.028 + pointer.x * 0.05) * w : 0);
      const y = s.y + (motion ? (Math.sin(time * 0.13) * 0.08 - pointer.y * 0.35) * w : 0);
      const r = s.r + (motion ? Math.sin(time * 0.17) * 0.12 * w : 0);
      camera.position.set(r * Math.sin(th), y, r * Math.cos(th));
      look.set(s.lx + lean.lx, s.ly, s.lz + lean.lz);
      camera.lookAt(look);
      camera.fov = s.fov;
      // lift the stage up the frame by tilting, not shifting the lens (the floor mirror needs that)
      camera.rotateX(-s.lift * THREE.MathUtils.degToRad(s.fov));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return { dist: camera.position.distanceTo(look), fd: s.fd, fr: s.fr, bk: s.bk };
    },
  };
}
