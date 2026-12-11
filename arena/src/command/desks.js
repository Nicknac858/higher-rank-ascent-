// The three workstations you can step up to: the video desk (live content), the streaming desk
// (marketing) and the producer's desk (logistics). For each: where the camera goes when you open it,
// where its marker floats, an invisible volume the pointer is tested against, and a soft glow on the
// desk top that comes up under the pointer. Nothing here adds a light, a pass or a render target.
import * as THREE from 'three';
import { ROOM } from './room.js';
import { wing } from './stations.js';

const R = ROOM;
const TOP = R.deskH + 0.006; // wing desk surface
const PTOP = R.tierH + R.deskH + 0.0225; // producer desk surface
export const DESK_KEYS = ['live-content', 'marketing', 'logistics'];

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const onWing = (side, s, off, y) => { const p = wing(side, s, off); return V(p.x, y, p.z); };

// Camera poses in room coordinates. Wide: the desk sits on the side away from its brief panel.
// Tall (phones): the brief comes up from the bottom, so the desk sits in the top half of the frame.
function poses(side) {
  return {
    wide: { eye: onWing(side, 0.46, 2.15, 1.62), look: onWing(side, 0.66, 0.35, 1.06), fov: 52 },
    tall: { eye: onWing(side, 0.5, 2.45, 1.7), look: onWing(side, 0.58, 0.55, 0.62), fov: 66 },
  };
}

const glowVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// a pool of accent light on the desk top: soft to the edges, a little brighter in the middle
const glowFrag = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uColor;
  uniform float uI;
  void main() {
    vec2 d = abs(vUv - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(0.3, 1.0, max(d.x, d.y));
    float core = pow(max(1.0 - length(d * vec2(0.75, 1.0)), 0.0), 1.6);
    float a = (edge * 0.5 + core * 0.5) * uI;
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`;

export function buildDesks({ room, accent = 0x9d00ff }) {
  const root = new THREE.Group();
  root.name = 'desks';
  root.userData.dynamic = true; // stays out of the static merge
  room.root.add(root);
  const color = new THREE.Color(accent).multiplyScalar(0.75);

  const glowPlane = (w, d, at, yaw) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color }, uI: { value: 0 } },
      vertexShader: glowVert, fragmentShader: glowFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    m.rotation.set(-Math.PI / 2, 0, yaw, 'YXZ');
    m.position.copy(at);
    m.renderOrder = 2;
    m.visible = false;
    root.add(m);
    return m;
  };
  const hitBox = (w, h, d, at, yaw) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
    m.position.copy(at);
    m.rotation.y = yaw;
    m.visible = false; // never drawn; the raycaster still finds it
    root.add(m);
    return m;
  };

  const desks = [];
  for (const [key, side] of [['live-content', -1], ['marketing', 1]]) {
    const c = wing(side, 0.52, 0.81);
    const angled = Math.hypot(R.hw - 0.05 - R.xc, R.zs - R.zf);
    const desk = {
      key,
      side: side < 0 ? 'left' : 'right',
      pose: poses(side),
      anchor: onWing(side, 0.6, 0.62, TOP + 0.98),
      glows: [
        glowPlane(angled - 0.1, 0.86, V(c.x, TOP + 0.004, c.z), c.yaw),
        glowPlane(0.86, 0.86, V(side * (R.xc - 0.45), TOP + 0.004, R.zf + 0.81), 0),
      ],
      hits: [
        hitBox(angled, 2.0, 1.3, V(c.x, 1.0, c.z), c.yaw),
        hitBox(R.xc - 1.95 + 0.3, 2.0, 1.3, V(side * (R.xc + 1.95) / 2, 1.0, R.zf + 0.8), 0),
      ],
      glow: 0,
    };
    desks.push(desk);
  }
  desks.push({
    key: 'logistics',
    side: 'center',
    pose: {
      wide: { eye: V(0.55, R.tierH + 1.34, 2.08), look: V(1.12, PTOP + 0.1, 0.58), fov: 50 },
      tall: { eye: V(0.9, R.tierH + 1.42, 2.25), look: V(1.2, PTOP - 0.34, 0.7), fov: 64 },
    },
    anchor: V(0.62, PTOP + 0.5, R.tierZ + 0.3),
    glows: [glowPlane(4.2, 0.74, V(0, PTOP + 0.003, R.tierZ + 0.39), 0)],
    hits: [hitBox(4.4, 1.4, 0.95, V(0, R.tierH + 0.7, R.tierZ + 0.45), 0)],
    glow: 0,
  });
  // the order the brief panels step through
  desks.sort((a, b) => DESK_KEYS.indexOf(a.key) - DESK_KEYS.indexOf(b.key));
  const byKey = Object.fromEntries(desks.map((d) => [d.key, d]));
  const hitMeshes = desks.flatMap((d) => d.hits.map((m) => { m.userData.desk = d.key; return m; }));

  function pose(key, tall) {
    const p = byKey[key].pose[tall ? 'tall' : 'wide'];
    return { eye: p.eye.clone(), look: p.look.clone(), fov: p.fov };
  }
  function anchorWorld(key, out = new THREE.Vector3()) {
    return out.copy(byKey[key].anchor).applyMatrix4(room.root.matrixWorld);
  }
  function hitTest(raycaster) {
    const hit = raycaster.intersectObjects(hitMeshes, false)[0];
    return hit ? hit.object.userData.desk : null;
  }
  function update({ dt, hover = null, open = null }) {
    const k = 1 - Math.exp(-7 * dt);
    for (const d of desks) {
      const target = d.key === hover ? 1 : d.key === open ? 0.45 : 0;
      d.glow += (target - d.glow) * k;
      if (Math.abs(d.glow - target) < 0.002) d.glow = target;
      for (const g of d.glows) {
        g.material.uniforms.uI.value = d.glow;
        g.visible = d.glow > 0.002;
      }
    }
  }
  const glow = (key) => byKey[key].glow;

  return { desks, byKey, pose, anchorWorld, hitTest, update, glow };
}
