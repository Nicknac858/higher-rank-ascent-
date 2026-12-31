// Temporal anti-aliasing: every frame is drawn a fraction of a pixel off the last one, and the frames are
// averaged, following the camera and the parts that turn. Edges, light strips a pixel wide and crystal
// facets come out as if drawn at many times the resolution, for one full-screen pass. It is what makes
// smooth edges affordable on built-in graphics, where multisampling costs too much.
//
// begin() shifts the camera; TemporalPass.settle (a pass placed after the scene and its corner shading) puts
// it back, so the glass and its text, drawn later, stand still.
import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { DIM } from './dims.js';

// what turns about the middle of the arena: the trophy's crystals, and the screens hanging over it
export const SPINS = [[1.5, DIM.stageH + 1.3, DIM.stageH + 5.2], [DIM.haloR + 0.3, DIM.tickY - DIM.tickH / 2 - 0.2, DIM.haloY + DIM.haloH / 2 + 0.3]];

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const JITTER = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

class Settle extends Pass {
  constructor(owner) { super('TemporalSettle'); this.owner = owner; this.needsSwap = false; }
  render() { this.owner.settleCamera(); }
}

export class TemporalPass extends Pass {
  // spins: parts that turn about the arena's upright axis, as [outer radius, lowest y, highest y]
  constructor(camera, { type, spins = [] }) {
    super('TemporalPass');
    this.needsDepthTexture = true;
    this.view = camera;
    this.settle = new Settle(this);
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    this.turned = spins.map(() => null);
    this.n = 0; // frames since the last clean start
    this.k = 0;
    this.shifted = false;
    this.keep = new THREE.Matrix4();
    this.keepInv = new THREE.Matrix4();
    this.vp = new THREE.Matrix4();
    this.prevVP = new THREE.Matrix4();
    this.u = {
      tNow: { value: null }, tPast: { value: null }, tDepth: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uToWorld: { value: new THREE.Matrix4() }, uPrevVP: { value: this.prevVP },
      uSpin: { value: spins.map((s) => new THREE.Vector4(...s, 0)) },
      uBlend: { value: 0.1 },
    };
    this.blend = 0.09;
    const S = spins.length;
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tNow, tPast;
        uniform highp sampler2D tDepth;
        uniform vec2 uTexel;
        uniform highp mat4 uToWorld, uPrevVP;
        ${S ? `uniform highp vec4 uSpin[${S}];` : ''}
        uniform float uBlend;
        varying highp vec2 vUv;
        // work in roughly what the eye sees, so a bright edge on a dark hall averages evenly. The clamps also
        // stop a bad pixel from living on in the history.
        vec3 enc(vec3 c){ return sqrt(clamp(c, vec3(0.0), vec3(16.0))); }
        // five-tap Catmull-Rom: the picture stays sharp however often it is carried over
        vec3 past(vec2 uv){
          vec2 size = 1.0 / uTexel, p = uv * size, c = floor(p - 0.5) + 0.5, f = p - c;
          vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
          vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
          vec2 w12 = w1 + w2, t0 = (c - 1.0) * uTexel, t3 = (c + 2.0) * uTexel, t12 = (c + w2 / w12) * uTexel;
          float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
          vec3 r = enc(texture2D(tPast, vec2(t12.x, t0.y)).rgb) * a + enc(texture2D(tPast, vec2(t0.x, t12.y)).rgb) * b
                 + enc(texture2D(tPast, t12).rgb) * m + enc(texture2D(tPast, vec2(t3.x, t12.y)).rgb) * d
                 + enc(texture2D(tPast, vec2(t12.x, t3.y)).rgb) * e;
          return max(r / (a + b + m + d + e), vec3(0.0));
        }
        void main(){
          vec3 now = enc(texture2D(tNow, vUv).rgb);
          vec3 lo = now, hi = now, sum = now, sq = now * now;
          highp float z = texture2D(tDepth, vUv).r;
          highp vec2 at = vUv;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            if (x == 0 && y == 0) continue;
            vec2 o = vUv + vec2(float(x), float(y)) * uTexel;
            vec3 c = enc(texture2D(tNow, o).rgb);
            lo = min(lo, c); hi = max(hi, c); sum += c; sq += c * c;
            // move with whatever is nearest here, so an outline travels with its object
            if (x != 0 && y != 0) { highp float d = texture2D(tDepth, o).r; if (d < z) { z = d; at = o; } }
          }
          highp vec4 w = uToWorld * vec4(at * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
          w /= w.w;
          ${S ? `for (int i = 0; i < ${S}; i++) {
            highp vec4 s = uSpin[i];
            if (dot(w.xz, w.xz) < s.x * s.x && w.y > s.y && w.y < s.z) {
              highp float cs = cos(s.w), sn = sin(s.w);
              w.xz = vec2(cs * w.x - sn * w.z, sn * w.x + cs * w.z); // where this spot was a frame ago
              break;
            }
          }` : ''}
          highp vec4 q = uPrevVP * w;
          highp vec2 back = vUv + (q.xy / max(q.w, 1e-4)) * 0.5 + 0.5 - at;
          float k = uBlend;
          if (q.w <= 0.0 || back.x < 0.0 || back.y < 0.0 || back.x > 1.0 || back.y > 1.0) k = 1.0;
          vec3 h = past(clamp(back, vec2(0.0), vec2(1.0)));
          // the past may only say what the pixels round here say now: no trails behind moving things
          vec3 mean = sum / 9.0, dev = sqrt(max(sq / 9.0 - mean * mean, vec3(0.0))) * 1.35 + 0.004;
          vec3 a = max(lo, mean - dev), b = min(hi, mean + dev);
          vec3 held = clamp(h, min(a, b), max(a, b));
          vec3 off = abs(h - held);
          k = max(k, min(0.45, max(off.r, max(off.g, off.b)) * 1.6)); // something new is here: take it up faster
          vec3 c = mix(held, now, k);
          gl_FragColor = vec4(c * c, 1.0);
        }
      `,
    });
    this.copy = new THREE.ShaderMaterial({
      uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERT,
      fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }',
    });
    this.fullscreenMaterial = this.mat;
  }

  reset() { this.n = 0; }

  // Call once the camera is placed and the mirrors are drawn. angles: how far each turning part has turned
  begin(angles = []) {
    const cam = this.view, p = cam.projectionMatrix;
    this.vp.multiplyMatrices(p, cam.matrixWorldInverse);
    this.u.uToWorld.value.copy(this.vp).invert();
    angles.forEach((a, i) => { this.u.uSpin.value[i].w = this.turned[i] === null ? 0 : a - this.turned[i]; this.turned[i] = a; });
    if (!this.enabled) return;
    const [x, y] = JITTER[this.k++ % JITTER.length];
    this.keep.copy(p);
    this.keepInv.copy(cam.projectionMatrixInverse);
    p.elements[8] += 2 * x * this.u.uTexel.value.x;
    p.elements[9] += 2 * y * this.u.uTexel.value.y;
    cam.projectionMatrixInverse.copy(p).invert();
    this.shifted = true;
  }

  settleCamera() {
    if (!this.shifted) return;
    this.view.projectionMatrix.copy(this.keep);
    this.view.projectionMatrixInverse.copy(this.keepInv);
    this.shifted = false;
  }

  setDepthTexture(t) { this.u.tDepth.value = t; }

  setSize(w, h) {
    this.targets.forEach((t) => t.setSize(w, h));
    this.u.uTexel.value.set(1 / w, 1 / h);
    this.reset();
  }

  render(renderer, inputBuffer, outputBuffer) {
    const [past, next] = this.targets;
    this.u.tNow.value = inputBuffer.texture;
    this.u.tPast.value = past.texture;
    this.u.uBlend.value = Math.max(this.blend, 1 / (this.n + 1)); // the first frames count evenly
    this.fullscreenMaterial = this.mat;
    renderer.setRenderTarget(next);
    renderer.render(this.scene, this.camera);
    this.copy.uniforms.t.value = next.texture;
    this.fullscreenMaterial = this.copy;
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer);
    renderer.render(this.scene, this.camera);
    this.targets.reverse();
    this.prevVP.copy(this.vp);
    this.n++;
  }
}
