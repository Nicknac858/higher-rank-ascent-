// Post effects shared by the home page and the tournament page.
import * as THREE from 'three';
import { Effect, EffectAttribute } from 'postprocessing';

// ---------- grain + corner haze (perceptual space, after tone mapping) ----------
export class GrainEffect extends Effect {
  constructor({ amount = 0.03, haze = 1 } = {}) {
    super('GrainEffect', /* glsl */ `
      uniform float uAmount;
      uniform float uHaze;
      float gh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec3 s = pow(max(inputColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
        float n = gh(floor(uv * resolution) + floor(fract(time * 24.0) * 97.0)) - 0.5;
        s += n * uAmount;
        vec2 q = (uv - vec2(0.0, 1.0)) * vec2(aspect, 1.0);
        s += vec3(0.008, 0.030, 0.055) * uHaze * smoothstep(1.15, 0.0, length(q));
        vec2 q2 = (uv - vec2(1.0, 0.0)) * vec2(aspect, 1.0);
        s += vec3(0.0, 0.016, 0.045) * uHaze * smoothstep(1.0, 0.0, length(q2));
        outputColor = vec4(pow(max(s, vec3(0.0)), vec3(2.2)), inputColor.a);
      }
    `, {
      uniforms: new Map([['uAmount', new THREE.Uniform(amount)], ['uHaze', new THREE.Uniform(haze)]]),
    });
  }
}

// Contrast-adaptive sharpening after tone mapping: crisp fine lines without halos.
export class SharpenEffect extends Effect {
  constructor({ amount = 0.55 } = {}) {
    super('SharpenEffect', /* glsl */ `
      uniform float uSharp;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec3 c = inputColor.rgb;
        vec3 a = texture2D(inputBuffer, uv + vec2(-texelSize.x, 0.0)).rgb;
        vec3 b = texture2D(inputBuffer, uv + vec2(0.0, -texelSize.y)).rgb;
        vec3 d = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb;
        vec3 e = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb;
        vec3 mn = min(min(min(a, b), min(d, e)), c);
        vec3 mx = max(max(max(a, b), max(d, e)), c);
        vec3 amp = sqrt(clamp(min(mn, 2.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
        vec3 w = amp * (-1.0 / mix(8.0, 5.0, uSharp));
        vec3 res = (c + (a + b + d + e) * w) / (1.0 + 4.0 * w);
        outputColor = vec4(max(res, vec3(0.0)), inputColor.a);
      }
    `, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([['uSharp', new THREE.Uniform(amount)]]),
    });
  }
}
