// Getting ready without being noticed. Everything a page will draw is prepared before its first visible frame,
// in the exact form it will be drawn, on the browser's background threads, and in small steps so a film playing
// at the same moment keeps its own frame rate.
import * as THREE from 'three';

// let the browser put a frame up before the next piece of work
export const breathe = () => new Promise((done) => {
  if (document.hidden) { setTimeout(done, 0); return; }
  const late = setTimeout(done, 120);
  requestAnimationFrame(() => { clearTimeout(late); setTimeout(done, 0); });
});

// A shader is built for where its picture goes: into a buffer (every scene here) or straight to the screen.
// Built for the wrong one it is thrown away and built again, in the middle of the first frame.
async function into(renderer, target, scene, camera) {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  let ready;
  try { ready = renderer.compileAsync(scene, camera); } finally { renderer.setRenderTarget(was); }
  await Promise.race([ready, new Promise((r) => setTimeout(r, 8000))]);
}
export async function warmScene(renderer, target, scene, camera) {
  try { await into(renderer, target, scene, camera); } catch (e) { console.warn('warm', e); }
}

// the finishing passes keep their materials to themselves: find them
function materialsOf(o, out, seen = new Set(), depth = 0) {
  if (!o || typeof o !== 'object' || seen.has(o) || depth > 6) return out;
  seen.add(o);
  if (o.isMaterial) { out.add(o); return out; }
  if (o.isObject3D) { if (o.material) materialsOf(o.material, out, seen, depth + 1); return out; }
  if (o.isTexture || o.isRenderTarget || o.isWebGLRenderer || o.isBufferGeometry || ArrayBuffer.isView(o) || o instanceof Node) return out;
  const inside = o instanceof Map || o instanceof Set || Array.isArray(o) ? o.values() : Object.values(o);
  for (const v of inside) materialsOf(v, out, seen, depth + 1);
  return out;
}
export async function warmPasses(renderer, composer, camera) {
  try {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const stage = (list) => { const s = new THREE.Scene(); list.forEach((m) => s.add(new THREE.Mesh(tri, m))); return s; };
    const last = materialsOf(composer.passes.at(-1), new Set()), rest = new Set();
    composer.passes.slice(0, -1).forEach((p) => materialsOf(p, rest));
    await Promise.all([into(renderer, composer.inputBuffer, stage([...rest]), camera), into(renderer, null, stage([...last]), camera)]);
  } catch (e) { console.warn('warm passes', e); }
}

// pictures go to the graphics card one at a time instead of all in the first frame that shows them
export async function warmTextures(renderer, scene, { calm = false, skip = null } = {}) {
  const list = new Set();
  const take = (v) => { if (v && v.isTexture && !v.isRenderTargetTexture && v.image && !v.isCubeTexture) list.add(v); };
  const walk = (o, fn) => { if (o === skip) return; fn(o); o.children.forEach((c) => walk(c, fn)); };
  walk(scene, (o) => {
    for (const m of [].concat(o.material || [])) {
      Object.values(m).forEach(take);
      if (m.uniforms) Object.values(m.uniforms).forEach((u) => take(u?.value));
    }
  });
  let since = performance.now();
  for (const t of list) {
    try { renderer.initTexture(t); } catch (e) { /* it loads when it is first drawn */ }
    if (calm && performance.now() - since > 5) { await breathe(); since = performance.now(); }
  }
}

// A look all round from one spot, one side per frame while a film is playing, instead of six at once.
export async function lookRound(renderer, eye, scene, pause = () => null) {
  if (eye.coordinateSystem !== renderer.coordinateSystem) { eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); }
  if (eye.parent === null) eye.updateMatrixWorld();
  const rt = eye.renderTarget, mips = rt.texture.mipmapsAutoUpdate;
  for (let i = 0; i < 6; i++) {
    const was = renderer.getRenderTarget();
    rt.texture.mipmapsAutoUpdate = i === 5 && mips; // the smaller sizes once, from the finished six
    renderer.setRenderTarget(rt, i, eye.activeMipmapLevel);
    renderer.render(scene, eye.children[i]);
    renderer.setRenderTarget(was);
    if (i < 5) await pause();
  }
  rt.texture.mipmapsAutoUpdate = mips;
  rt.texture.needsPMREMUpdate = true;
}
