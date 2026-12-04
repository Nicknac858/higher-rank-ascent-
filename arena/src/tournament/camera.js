// Camera shots for the tournament page. A shot is held in cylindrical coordinates around the
// stage so that moving between shots always orbits the centre and never cuts through the trophy.
import * as THREE from 'three';
import { DESK_R } from './stage.js';

const shot = (th, r, y, look, fov, lift = 0) => ({ th, r, y, lx: look[0], ly: look[1], lz: look[2], fov, lift });

export function shots(aspect) {
  const tall = aspect < 0.9;
  // narrow landscape windows widen the lens so the side stations stay in frame
  const wideFov = Math.max(40, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(33)) / Math.max(aspect, 0.9))));
  return {
    tall,
    gate: tall ? shot(0, 42, 10, [0, 5.2, 0], 58, 0.1) : shot(0, 28.5, 9.4, [0, 4.2, 0], 40, 0.12),
    stage: tall ? shot(0, 23, 18.5, [0, 1.2, 0], 56, 0.11) : shot(0, 15.9, 8.7, [0, 1.8, 0], wideFov, 0.012),
    // behind a duo's chairs, looking across their screens at the trophy
    team: (angle) => shot(angle, tall ? DESK_R + 8.4 : DESK_R + 5.9, tall ? 6.6 : 5.3, [Math.sin(angle) * 1.8, 2.1, Math.cos(angle) * 1.8], tall ? 56 : 42, tall ? 0.08 : 0.035),
    trophy: tall ? shot(0.5, 12.5, 4.0, [0, 3.0, 0], 52, 0.06) : shot(0.5, 10.2, 3.8, [0, 3.0, 0], 40, 0.065),
  };
}

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const lerp = THREE.MathUtils.lerp;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createRig() {
  let from = null;
  let to = null;
  let t0 = 0;
  let dur = 0;
  let dip = 0;
  let swing = 0;
  const current = shot(0, 31, 8.4, [0, 4.7, 0], 40);
  const look = new THREE.Vector3();

  function evaluate(now) {
    if (!to) return current;
    if (!from || dur <= 0) return Object.assign(current, to);
    const k = ease(THREE.MathUtils.clamp((now - t0) / dur, 0, 1));
    const arc = Math.sin(Math.PI * k);
    current.th = from.th + wrap(to.th - from.th) * k + swing * arc;
    current.y = lerp(from.y, to.y, k) - dip * arc;
    for (const key of ['r', 'lx', 'ly', 'lz', 'fov', 'lift']) current[key] = lerp(from[key], to[key], k);
    return current;
  }

  return {
    // jump or travel to a shot; dip/swing bend the path (used by the dive into the stage)
    go(next, now, seconds = 0, bend = {}) {
      from = seconds > 0 ? { ...evaluate(now) } : null;
      to = { ...next };
      t0 = now;
      dur = seconds;
      dip = bend.dip || 0;
      swing = bend.swing || 0;
    },
    // keep the same travel but update the destination (window resize)
    retarget(next) { to = { ...next }; },
    busy(now) { return !!from && now - t0 < dur; },
    apply(camera, now, { time, pointer, motion }) {
      const s = evaluate(now);
      const th = s.th + (motion ? Math.sin(time * 0.1) * 0.028 + pointer.x * 0.05 : 0);
      const y = s.y + (motion ? Math.sin(time * 0.13) * 0.08 - pointer.y * 0.35 : 0);
      camera.position.set(s.r * Math.sin(th), y, s.r * Math.cos(th));
      look.set(s.lx, s.ly, s.lz);
      camera.lookAt(look);
      camera.fov = s.fov;
      // lift the stage up the frame by tilting, not shifting the lens (the floor mirror needs that)
      camera.rotateX(-s.lift * THREE.MathUtils.degToRad(s.fov));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return camera.position.distanceTo(look);
    },
  };
}
