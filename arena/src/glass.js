// Broadcast windows as rigid, slightly see-through glass.
//
// GlassPass runs right after the scene render: the panes see the scene through clear glass (the sharp
// frame itself; `frost: true` brings back the old quarter-resolution blur behind them), then draws a copy of the frame plus the glass panes into the next buffer in ONE render
// call. One call matters: three.js resolves and invalidates a multisampled buffer after each render,
// so panes drawn in a second call over the scene buffer could land on undefined pixels.
//
// Supersampling (desktop): with `ss` > 1 the panes are drawn on their own into a transparent target
// `ss` times the frame's resolution (only the screen area they cover is cleared and drawn), then one
// full-frame call lays them over the scene, averaging each 2x2 block. On a standard-density PC screen a
// pane is only ~730 px wide, so this is what keeps its text, lines and rounded edges clean; phones
// already render at ~1.75x with MSAA and keep ss = 1 (the single-call path above).
//
// Each pane is a rounded slab (rounded corners, fully rounded edges). Its normals come from the slab's
// distance function per pixel, so the rim is perfectly smooth however coarse the mesh.
import * as THREE from 'three';
import { Pass, KawaseBlurPass, KernelSize } from 'postprocessing';
import { FOG } from './glsl.js';
import { fogUniforms } from './materials.js';

// What the glass reflects (shared by the glass and the screen-content shaders; needs uniform uAccent).
const ARENA_ENV = /* glsl */ `
// What the glass reflects: the arena's light columns, the ring of light at truss height, a soft roof
// and the accent glow of the stage below. No arc tangent here: on the owner's Intel GPU (ANGLE/D3D) its
// branch cut produced NaN along a line across the pane. The 7 columns come from (cos az, sin az) raised
// to the 7th power as a unit complex number, and the narrow peak from repeated squaring. Squares are
// written out: a negative base raised to a power is NaN on D3D, and bloom spreads NaN over the frame.
vec3 arenaEnv(vec3 r){
  float up = r.y;
  vec2 e = r.zx / max(length(r.zx), 1e-4);
  vec2 z2 = vec2(e.x * e.x - e.y * e.y, 2.0 * e.x * e.y);
  vec2 z4 = vec2(z2.x * z2.x - z2.y * z2.y, 2.0 * z2.x * z2.y);
  vec2 z6 = vec2(z4.x * z2.x - z4.y * z2.y, z4.x * z2.y + z4.y * z2.x);
  vec2 z7 = vec2(z6.x * e.x - z6.y * e.y, z6.x * e.y + z6.y * e.x);
  float b = max(0.5 + 0.5 * (z7.x * 0.825336 - z7.y * 0.564642), 0.0);
  float b2 = b * b; float b4 = b2 * b2; float b8 = b4 * b4; float b16 = b8 * b8;
  float cols = b16 * b16 * b8 * smoothstep(-0.05, 0.3, up) * (1.0 - smoothstep(0.6, 0.95, up));
  float re = (up - 0.38) * 8.0;
  float ring = exp(-re * re);
  float roof = smoothstep(0.55, 1.0, up);
  vec3 c = vec3(0.50, 0.70, 1.0) * (cols * 1.6 + ring * 0.55 + roof * 0.35);
  c += uAccent * 0.16 * smoothstep(0.0, -0.5, up);
  return c;
}
`;

export class GlassPass extends Pass {
  // `backdrop: false` skips the frosted blur (the screen-content pass uses this class for its
  // supersampled overlay); `ssTarget` lets two passes share one supersample buffer.
  constructor(glassScene, camera, { type = THREE.UnsignedByteType, scale = 0.25, kernel = KernelSize.LARGE, ss = 1, backdrop = true, frost = false, ssTarget = null } = {}) {
    super('GlassPass', glassScene, camera);
    this.needsSwap = true;
    this.ss = ss;
    this.size = new THREE.Vector2(1, 1);
    this.ownsTarget = !ssTarget;
    this.ssTarget = ssTarget || new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type });
    this.ssTarget.texture.name = 'Glass.Supersampled';
    this.ssTarget.scissorTest = true;
    this.composite = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          tFrame: { value: null },
          tGlass: { value: this.ssTarget.texture },
          uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
          uTexel: { value: new THREE.Vector2(1, 1) },
          uDebug: { value: 0 },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform sampler2D tFrame, tGlass;
          uniform vec4 uRect;
          uniform vec2 uTexel; // one output pixel, in uv
          uniform float uDebug;
          varying vec2 vUv;
          void main(){
            vec4 f = texture2D(tFrame, vUv);
            f = mix(f, vec4(1.0, 0.0, 1.0, 1.0), uDebug);
            if (vUv.x < uRect.x || vUv.y < uRect.y || vUv.x > uRect.z || vUv.y > uRect.w) { gl_FragColor = f; return; }
            // four bilinear taps a quarter pixel off centre: an exact 2x2 box at ss = 2, a soft tent otherwise
            vec2 o = uTexel * 0.25;
            vec4 g = 0.25 * (texture2D(tGlass, vUv + vec2(-o.x, -o.y)) + texture2D(tGlass, vUv + vec2(o.x, -o.y))
                           + texture2D(tGlass, vUv + vec2(-o.x, o.y)) + texture2D(tGlass, vUv + vec2(o.x, o.y)));
            // premultiplied panes over the frame
            gl_FragColor = vec4(max(f.rgb * (1.0 - g.a) + g.rgb, vec3(0.0)), 1.0);
          }
        `,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.composite.frustumCulled = false;
    this.compositeScene = new THREE.Scene();
    this.compositeScene.add(this.composite);
    this._clear = new THREE.Color();
    this._box = new THREE.Box3();
    this._v = new THREE.Vector3();
    this.clear = backdrop && !frost; // clear glass: panes read the sharp frame directly
    this.blur = backdrop && frost ? new KawaseBlurPass({ kernelSize: kernel, resolutionScale: scale }) : null;
    this.backdrop = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type });
    this.backdrop.texture.name = 'Glass.Backdrop';
    this.uniforms = {
      tBackdrop: { value: this.backdrop.texture },
      uResolution: { value: new THREE.Vector2(1, 1) },
    };
    // full-frame copy of the scene, drawn first in the same call as the panes (vertex shader ignores the camera)
    this.copy = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { tFrame: { value: null }, uDebug: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D tFrame; uniform float uDebug; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(tFrame, vUv), vec4(1.0, 0.0, 1.0, 1.0), uDebug); }',
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.copy.frustumCulled = false;
    this.copy.renderOrder = -100000;
    glassScene.add(this.copy);
  }

  initialize(renderer, alpha, frameBufferType) {
    if (!this.blur) return;
    this.blur.initialize(renderer, alpha, frameBufferType);
    // blur in the scene's own (half-float) format, so dark gradients behind the glass don't band
    if (frameBufferType !== undefined) {
      for (const t of [this.blur.renderTargetA, this.blur.renderTargetB]) t.texture.type = frameBufferType;
    }
  }

  // Screen-space bounds (uv) of the visible panes, padded; null when a pane reaches behind the camera.
  paneRect() {
    const cam = this.camera;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    let any = false;
    for (const m of this.scene.children) {
      if (m === this.copy || !m.visible || !m.geometry) continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      for (let i = 0; i < 8; i++) {
        const v = this._v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld);
        v.applyMatrix4(cam.matrixWorldInverse);
        if (v.z > -cam.near * 2) return null;
        v.applyMatrix4(cam.projectionMatrix);
        const u = v.x * 0.5 + 0.5;
        const w = v.y * 0.5 + 0.5;
        x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, w); y1 = Math.max(y1, w);
        any = true;
      }
    }
    if (!any) return { x0: 0, y0: 0, x1: 0, y1: 0 };
    const px = 6 / this.size.x;
    const py = 6 / this.size.y;
    return { x0: Math.max(0, x0 - px), y0: Math.max(0, y0 - py), x1: Math.min(1, x1 + px), y1: Math.min(1, y1 + py) };
  }

  render(renderer, inputBuffer, outputBuffer) {
    if (this.blur) this.blur.render(renderer, inputBuffer, this.backdrop);
    else if (this.clear) this.uniforms.tBackdrop.value = inputBuffer.texture;
    const out = this.renderToScreen ? null : outputBuffer;
    if (this.ss <= 1.01) {
      this.copy.material.uniforms.tFrame.value = inputBuffer.texture;
      renderer.setRenderTarget(out);
      renderer.render(this.scene, this.camera);
      return;
    }
    // supersampled: panes alone into the big transparent target, then one call lays them over the frame
    this.scene.updateMatrixWorld();
    const r = this.paneRect() || { x0: 0, y0: 0, x1: 1, y1: 1 };
    const t = this.ssTarget;
    // clear and draw a little beyond the composite rect, so its edge taps never read stale pixels
    const sx = Math.max(0, Math.floor(r.x0 * t.width) - 4);
    const sy = Math.max(0, Math.floor(r.y0 * t.height) - 4);
    const ex = Math.min(t.width, Math.ceil(r.x1 * t.width) + 4);
    const ey = Math.min(t.height, Math.ceil(r.y1 * t.height) + 4);
    t.scissor.set(sx, sy, Math.max(0, ex - sx), Math.max(0, ey - sy));
    const comp = this.composite.material.uniforms;
    comp.tFrame.value = inputBuffer.texture;
    comp.uRect.value.set(r.x0, r.y0, r.x1, r.y1);
    comp.uDebug.value = this.copy.material.uniforms.uDebug.value;
    if (ex > sx && ey > sy) {
      renderer.getClearColor(this._clear);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(t);
      renderer.clear(true, false, false);
      this.copy.visible = false;
      this.uniforms.uResolution.value.set(t.width, t.height);
      renderer.render(this.scene, this.camera);
      this.uniforms.uResolution.value.copy(this.size);
      this.copy.visible = true;
      renderer.setClearColor(this._clear, alpha);
    }
    renderer.setRenderTarget(out);
    renderer.render(this.compositeScene, this.camera);
  }

  setSupersample(ss) {
    if (Math.abs(ss - this.ss) < 0.01) return;
    this.ss = ss;
    this.setSize(this.size.x, this.size.y);
  }

  setSize(width, height) {
    this.size.set(width, height);
    if (this.blur) {
      this.blur.setSize(width, height);
      const r = this.blur.resolution;
      this.backdrop.setSize(r.width, r.height);
    }
    this.uniforms.uResolution.value.set(width, height);
    if (this.ss > 1.01) {
      this.ssTarget.setSize(Math.max(1, Math.round(width * this.ss)), Math.max(1, Math.round(height * this.ss)));
    } else if (this.ownsTarget) {
      this.ssTarget.setSize(1, 1);
    }
    this.composite.material.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  dispose() {
    this.blur?.dispose();
    this.backdrop.dispose();
    if (this.ownsTarget) this.ssTarget.dispose();
    this.composite.geometry.dispose();
    this.composite.material.dispose();
    this.copy.geometry.dispose();
    this.copy.material.dispose();
    super.dispose();
  }
}

// Rounded slab: W x H outer size, edge radius r (= half the thickness), outer corner radius `corner`.
export function paneGeometry(W, H, r, corner) {
  const hw = W / 2 - r;
  const hh = H / 2 - r;
  const cr = Math.max(corner - r, 0.001);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false);
  s.lineTo(hw, hh - cr);
  s.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false);
  s.lineTo(-hw + cr, hh);
  s.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false);
  s.lineTo(-hw, -hh + cr);
  s.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.0002, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 7, curveSegments: 10,
  });
  geo.translate(0, 0, -0.0001);
  geo.computeBoundingSphere();
  return geo;
}

export function glassMaterial({ map, W, H, r, corner, accent = 0x2f6dff, shared }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      ...shared,
      map: { value: map },
      uSize: { value: new THREE.Vector2(W, H) },
      uR: { value: r },
      uCorner: { value: corner },
      uObjToView: { value: new THREE.Matrix3() },
      uViewToWorld: { value: new THREE.Matrix3() },
      uPaneView: { value: new THREE.Vector3() },
      uScale: { value: 1 },
      uAccent: { value: new THREE.Color(accent) },
      uReveal: { value: 0 },
      uFocus: { value: 0 },
      uOpacity: { value: 1 },
      uEdge: { value: 1 },
      uSheen: { value: 0.06 },
      uFaceDim: { value: 0.13 },
      uSlide: { value: 0 },
      uKill: { value: new THREE.Vector4(0, 0, 0, 0) },
      ...fogUniforms,
    },
    vertexShader: /* glsl */ `
      varying vec3 vObj;
      varying float vDist;
      void main(){
        vObj = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform sampler2D tBackdrop;
      uniform vec2 uResolution;
      uniform vec2 uSize;
      uniform float uR, uCorner, uScale, uReveal, uFocus, uOpacity, uEdge, uSheen, uFaceDim;
      uniform mat3 uObjToView, uViewToWorld;
      uniform vec3 uPaneView, uAccent;
      uniform vec4 uKill; // diagnostics: x env reflection, y sheen, z edge + lip, w backdrop (skipped, not zeroed)
      varying vec3 vObj;
      varying float vDist;
      ${FOG}

      ${ARENA_ENV}

      void main(){
        vec3 p = vObj;
        // smooth slab normal from its distance function (rounded rect core, rounded edge of radius uR)
        vec2 hb = uSize * 0.5 - vec2(uR);
        float cr = max(uCorner - uR, 0.001);
        vec2 q2 = abs(p.xy) - (hb - vec2(cr));
        float d2 = length(max(q2, 0.0)) + min(max(q2.x, q2.y), 0.0) - cr;
        vec2 g2 = (q2.x > 0.0 && q2.y > 0.0) ? normalize(q2) : (q2.x > q2.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
        g2 *= vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
        float out2 = max(d2, 0.0);
        vec3 nObj = normalize(vec3(g2 * out2, p.z));
        float rim = clamp(out2 / uR, 0.0, 1.0);          // 0 across the flat face, 1 at the outer edge

        vec3 n = normalize(uObjToView * nObj);
        vec3 pv = uObjToView * (p * uScale) + uPaneView;
        vec3 V = normalize(-pv);
        float ndv = clamp(dot(n, V), 0.0, 1.0);
        float f1 = 1.0 - ndv;
        float fres = f1 * f1 * f1 * f1;

        // clear glass: the arena shows through sharp and nearly untinted, bent only where the edge rounds off
        vec2 suv = gl_FragCoord.xy / uResolution;
        vec2 off = n.xy * (0.0015 + 0.045 * rim * rim);
        vec3 back = vec3(0.05, 0.06, 0.1);
        if (uKill.w < 0.5) back = texture2D(tBackdrop, suv - off).rgb;
        vec3 col = back * mix(vec3(0.93, 0.95, 0.99), vec3(0.62, 0.72, 0.88), rim);

        // content on the face; its transparent parts let the glass show through
        vec2 cuv = p.xy / uSize + 0.5;
        float face = 1.0 - smoothstep(0.0, 0.2, rim);
        float diag = cuv.x * 0.82 + (1.0 - cuv.y) * 0.18;
        float wipe = uReveal * 1.25 - 0.1;
        float rev = smoothstep(diag - 0.02, diag, wipe) * face;
        // The content itself is drawn by the screen-content pass after tone mapping (true colours, no bloom
        // halo); here the face only darkens into smoked glass behind it, so the content reads like a screen.
        col *= mix(1.0, uFaceDim, rev);
        // the content powers on behind a crisp hairline
        float wipeLine = (1.0 - smoothstep(0.0, max(fwidth(diag), 1e-6) * 1.5, abs(diag - wipe - 0.01))) * step(uReveal, 0.98) * face;
        col += vec3(0.45, 0.68, 1.0) * wipeLine;

        // reflections: faint face-on, strong at grazing angles, so light sweeps across as the pane turns
        vec3 R = reflect(-V, n);
        if (uKill.x < 0.5) {
          vec3 Rw = uViewToWorld * R;
          col += arenaEnv(Rw) * mix(0.02, 0.45, fres) * (1.0 - 0.4 * rim);
        }

        // a broad sheen across the face; it slides as the pane turns, so light sweeps over the glass
        float sweepPos = 0.55 + n.x * 1.7;
        float se = (cuv.x + (1.0 - cuv.y) * 0.35 - sweepPos) * 3.2;
        float sheen = exp(-se * se);
        if (uKill.y < 0.5) col += vec3(0.62, 0.78, 1.0) * sheen * uSheen * face;

        // light-pipe edge: glass edges glow; cool on top, picking up the accent underneath
        float upW = (uViewToWorld * n).y;
        vec3 edgeCol = mix(vec3(0.62, 0.86, 1.0), uAccent * 1.4, smoothstep(0.2, -0.7, upW) * 0.8);
        if (uKill.z < 0.5) col += edgeCol * (rim * sqrt(rim)) * (0.55 + 1.6 * fres) * uEdge;
        // a crisp lip where the flat face rolls into the edge
        float lip = 1.0 - smoothstep(0.0, max(fwidth(d2), 1e-6) * 1.6, abs(d2 + 0.004));
        float topLit = 0.35 + 0.65 * smoothstep(-0.3, 0.7, g2.y);
        if (uKill.z < 0.5) col += vec3(0.70, 0.85, 1.0) * lip * (0.25 + 0.75 * fres) * 0.75 * topLit;

        // last line of defence: max() returns the non-NaN operand on D3D, so a stray NaN can't reach bloom
        gl_FragColor = vec4(max(applyFog(col, vDist), vec3(0.0)), uOpacity);
      }
    `,
  });
}

// The screen content of a pane, drawn after tone mapping, bloom and vignette by a second GlassPass (no
// backdrop): the artwork shows its own colours like a real display, crisp, with no glow halo around white
// type. It shares the pane's uniforms (reveal, focus, opacity, size), sits on the pane's front face, and
// keeps a faint sheen so it still reads as being behind glass. Output is premultiplied.
export function screenContentMaterial(pane, { depth }) {
  const u = pane.uniforms;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      map: u.map, uSize: u.uSize, uR: u.uR, uCorner: u.uCorner, uReveal: u.uReveal, uFocus: u.uFocus,
      uOpacity: u.uOpacity, uObjToView: u.uObjToView, uViewToWorld: u.uViewToWorld, uPaneView: u.uPaneView,
      uScale: u.uScale, uAccent: u.uAccent, uSlide: u.uSlide, uKill: u.uKill,
      uDepth: { value: depth },
      uVivid: { value: 1.35 },
      uGloss: { value: 1 },
      uGlintRest: { value: new THREE.Vector2(-0.27, 0.27) }, // the pane's pose when centred (desktop)
    },
    vertexShader: /* glsl */ `
      uniform float uDepth;
      varying vec2 vP;
      void main(){
        vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, uDepth, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec2 uSize;
      uniform float uR, uCorner, uReveal, uFocus, uOpacity, uVivid, uGloss, uScale, uSlide, uDepth;
      uniform vec2 uGlintRest;
      uniform mat3 uObjToView, uViewToWorld;
      uniform vec3 uPaneView, uAccent;
      uniform vec4 uKill;
      varying vec2 vP;
      ${ARENA_ENV}
      void main(){
        // the flat face of the slab (same rounded rect the glass shader uses), anti-aliased
        vec2 hb = uSize * 0.5 - vec2(uR);
        float cr = max(uCorner - uR, 0.001);
        vec2 q2 = abs(vP) - (hb - vec2(cr));
        float d2 = length(max(q2, 0.0)) + min(max(q2.x, q2.y), 0.0) - cr;
        float aa = max(fwidth(d2), 1e-5);
        float face = 1.0 - smoothstep(-aa, aa, d2);
        vec2 cuv = vP / uSize + 0.5;
        float diag = cuv.x * 0.82 + (1.0 - cuv.y) * 0.18;
        float wipe = uReveal * 1.25 - 0.1;
        float rev = smoothstep(diag - 0.02, diag, wipe) * face;
        vec4 c = texture2D(map, cuv);                     // premultiplied, sRGB-decoded
        float k = rev * uOpacity;
        // display punch: the artwork's translucent fills read solid and its colours saturated, like a
        // bright LED screen seen through dark glass (white type stays white)
        vec3 st = c.rgb / max(c.a, 1e-4);
        float lum = dot(st, vec3(0.2126, 0.7152, 0.0722));
        st = max(mix(vec3(lum), st, uVivid), vec3(0.0));
        st = min(st * (1.0 + 0.12 * (uVivid - 1.0) * 2.0), vec3(1.0));
        float a = clamp(c.a * (1.0 + 0.9 * (uVivid - 1.0)), 0.0, 1.0);
        vec3 rgb = st * a * (0.95 + 0.05 * uFocus) * k;
        c.a = a;
        // Glass finish over the picture (light only, so it never hides the content): the arena's light
        // columns reflected in the face, a crisp gloss streak with a broad soft sheen around it, and a soft
        // highlight across the top as if lit from above. Turning, leaning (scroll speed) and gliding across
        // the frame all move the reflections and the streak, so the glass glints as you scroll.
        float g = face * uOpacity * uGloss;
        if (g > 0.0) {
          vec3 n = normalize(uObjToView * vec3(0.0, 0.0, 1.0));
          vec3 pv = uObjToView * (vec3(vP, uDepth) * uScale) + uPaneView;
          vec3 V = normalize(-pv);
          float f1 = 1.0 - clamp(dot(n, V), 0.0, 1.0);
          float f2 = f1 * f1;
          float fres = f2 * f2;
          vec3 gl = vec3(0.0);
          // the arena's lights in the glass: faint face-on, bright as the pane turns
          if (uKill.x < 0.5) gl += arenaEnv(uViewToWorld * reflect(-V, n)) * mix(0.01, 0.6, fres);
          if (uKill.y < 0.5) {
            // gloss streak: rests across the left third while the pane is centred; comes in from the right
            // as a pane arrives, slides off left as it leaves, and wiggles with the scroll-speed lean
            float along = cuv.x + (1.0 - cuv.y) * 0.42;
            float pos = 0.5 + 0.6 * (n.x - uGlintRest.x) + 0.45 * (uSlide - uGlintRest.y);
            float sw = (along - pos) * 2.6;
            float s1 = (along - pos) * 15.0;
            float s2 = (along - pos - 0.075) * 30.0;
            // it glints while the window moves, and clears off the words once the window has settled
            gl += vec3(0.72, 0.84, 1.0) * (exp(-sw * sw) * 0.003 + exp(-s1 * s1) * 0.13 + exp(-s2 * s2) * 0.065) * (1.0 - 0.93 * uFocus);
            // overhead light: a crisp-edged gloss across the top of the glass, brightest at the very top
            float edgeY = 0.80 - 0.10 * cuv.x + 0.02 * sin(cuv.x * 3.1);
            float dy = cuv.y - edgeY;
            float top = smoothstep(-max(fwidth(dy), 1e-5), max(fwidth(dy), 1e-5), dy);
            // only a thin bright band along the very top edge: clean glass, no milky veil
            gl += vec3(0.78, 0.88, 1.0) * top * (0.004 + 0.03 * smoothstep(0.16, 0.2, dy));
          }
          rgb += gl * g;
        }
        gl_FragColor = vec4(max(rgb, vec3(0.0)), c.a * k);
      }
    `,
  });
}
