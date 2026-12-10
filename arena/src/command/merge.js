// Merge everything in the booth that never moves into one mesh per material. The room is built from
// a couple of hundred small parts (desk panels, monitor housings, mic stands...); each part is a
// separate draw call, and built-in graphics in particular pay heavily per draw call. Merged, the
// picture is identical and the GPU gets a handful of calls instead.
//
// Left alone: anything under an object marked userData.dynamic (moving parts), instanced meshes,
// transparent or sorted meshes (glass, screen overlays), meshes with a hand-set matrix (the mirrored
// reflections) and materials used only once (nothing to merge).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const visit = (o, dynamic) => {
    const dyn = dynamic || o.userData.dynamic === true;
    if (o.isMesh && !dyn && !o.isInstancedMesh && o.visible && o.matrixAutoUpdate && o.renderOrder === 0 && !Array.isArray(o.material) && !o.material.transparent) {
      const key = o.material.uuid;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    for (const c of o.children) visit(c, dyn);
  };
  visit(root, false);
  let before = 0;
  let after = 0;
  const m4 = new THREE.Matrix4();
  for (const [, meshes] of groups) {
    before += meshes.length;
    if (meshes.length < 2) { after += meshes.length; continue; }
    const geos = [];
    let ok = true;
    for (const m of meshes) {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) { ok = false; break; }
      g.clearGroups();
      m4.multiplyMatrices(inv, m.matrixWorld);
      g.applyMatrix4(m4);
      // a mirrored transform flips triangle winding: put it back so faces still face out
      if (m4.determinant() < 0) {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i += 3) {
          for (const attr of Object.values(g.attributes)) {
            const sz = attr.itemSize;
            for (let c = 0; c < sz; c++) {
              const a = attr.array[(i + 1) * sz + c];
              attr.array[(i + 1) * sz + c] = attr.array[(i + 2) * sz + c];
              attr.array[(i + 2) * sz + c] = a;
            }
          }
        }
      }
      geos.push(g);
    }
    const merged = ok ? mergeGeometries(geos, false) : null;
    if (!merged) { after += meshes.length; continue; }
    const mesh = new THREE.Mesh(merged, meshes[0].material);
    mesh.name = `merged:${meshes[0].material.name || meshes[0].material.type}`;
    root.add(mesh);
    for (const m of meshes) m.parent.remove(m);
    after += 1;
  }
  return { before, after };
}
