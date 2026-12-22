// The stands, filled with people instead of points of light: every seat that had a dot now has a
// figure with a head, shoulders and clothes, lit by the stage in front of them and by any beam that
// crosses them. Some stand with their arms up, some hold a phone. One draw call; each one moves on
// their own clock.
import * as THREE from 'three';
import { CROWD_BEAMS, fogUniforms } from '../materials.js';

export function buildPeople(crowd) {
  const src = crowd.geometry.attributes;
  const n = src.position.count;
  const base = [], data = [];
  for (let i = 0; i < n; i++) {
    if (src.aData.getY(i) > 1.5) continue; // the aisle step lights
    base.push(src.position.getX(i), src.position.getY(i), src.position.getZ(i));
    data.push(src.aData.getX(i), src.aData.getY(i), src.aData.getZ(i), src.aData.getW(i));
  }
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index;
  g.setAttribute('position', q.attributes.position);
  g.setAttribute('uv', q.attributes.uv);
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(base), 3));
  g.setAttribute('aWho', new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
  g.instanceCount = base.length / 3;
  const cu = crowd.material.uniforms;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: cu.uTime, uPower: cu.uPower, uMotion: cu.uMotion, uBeams: cu.uBeams, uBeamCols: cu.uBeamCols, uWave: cu.uWave, uWaveOn: cu.uWaveOn, uWaveWidth: cu.uWaveWidth, uWaveColor: cu.uWaveColor, ...fogUniforms },
    vertexShader: /* glsl */ `
      attribute vec3 aBase; attribute vec4 aWho;
      uniform float uTime, uPower, uMotion, uWave, uWaveOn, uWaveWidth, uFogDensity;
      uniform vec3 uWaveColor;
      uniform vec4 uBeams[${CROWD_BEAMS}]; uniform vec3 uBeamCols[${CROWD_BEAMS}];
      varying vec2 vP; varying vec4 vWho; varying vec3 vLit; varying vec3 vSide; varying float vFade; varying float vUp;
      float h1(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main(){
        float a = h1(aBase * 3.1), b = h1(aBase * 7.7 + 4.0), t = uTime * uMotion;
        vWho = vec4(aWho.x, aWho.y, a, b);
        float tall = 0.9 + 0.2 * b;
        // about one in seven is on their feet with their arms up; who that is changes slowly
        float wave = 0.5 + 0.5 * sin(t * 0.17 + a * 40.0 + sin(t * 0.07 + b * 20.0) * 2.0);
        vUp = smoothstep(0.86, 0.95, wave);
        vec2 size = vec2(1.15, 1.5) * tall;
        vec3 toEye = cameraPosition - aBase; toEye.y = 0.0; toEye = normalize(toEye);
        vec3 right = vec3(toEye.z, 0.0, -toEye.x);
        vP = (uv - vec2(0.5, 0.0)) * vec2(1.15, 1.5);
        float sway = sin(t * (1.1 + a * 1.5) + b * 6.28) * (0.02 + 0.05 * vUp) * uv.y;
        float bob = abs(sin(t * (1.6 + a) + a * 6.28)) * 0.07 * vUp;
        vec3 p = aBase + vec3(0.0, -0.78 + 0.16 * vUp + bob, 0.0) + right * (position.x * size.x + sway) + vec3(0.0, uv.y * size.y, 0.0);
        // the stage lights the front rows; it falls off up the stands
        float rad = length(aBase.xz);
        vLit = mix(vec3(0.16, 0.24, 0.62), vec3(0.42, 0.2, 0.62), smoothstep(-0.5, 0.5, sin(atan(aBase.x, aBase.z) * 2.0 + 0.6))) * (0.05 + 0.5 * exp(-(rad - 27.0) * 0.055)) * uPower;
        vSide = vec3(0.0);
        for (int i = 0; i < ${CROWD_BEAMS}; i++) {
          vec3 d = aBase - uBeams[i].xyz;
          vSide += uBeamCols[i] * exp(-dot(d, d) / (uBeams[i].w * uBeams[i].w)) * 1.1;
        }
        float dA = abs(mod(atan(aBase.x, aBase.z) - uWave + 3.14159, 6.28318) - 3.14159);
        vSide += uWaveColor * exp(-dA * dA * uWaveWidth) * uWaveOn * 0.35;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float fd = uFogDensity * -mv.z;
        vFade = exp(-fd * fd * 1.6);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec4 vWho; varying vec3 vLit; varying vec3 vSide; varying float vFade; varying float vUp;
      uniform vec3 uFogColor;
      float cap(vec2 p, vec2 a, vec2 b, float r){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
      void main(){
        vec2 p = vP;
        float lean = (vWho.z - 0.5) * 0.12; p.x -= lean * p.y;
        vec2 hc = vec2(0.0, 0.98);
        float head = length((p - hc) / vec2(0.088, 0.115)) - 1.0; head *= 0.095;
        float hair = length((p - hc - vec2((vWho.w - 0.5) * 0.03, 0.03)) / vec2(0.105 + 0.02 * vWho.w, 0.12)) - 1.0; hair *= 0.105;
        float body = min(cap(p, vec2(-0.13, 0.72), vec2(0.13, 0.72), 0.095), cap(p, vec2(0.0, 0.66), vec2(0.0, 0.1), 0.2));
        body = min(body, cap(p, vec2(0.0, 0.86), vec2(0.0, 0.78), 0.05));
        // arms: hanging by the sides, or thrown up; one in eight holds a phone out in front
        vec2 q = vec2(abs(p.x), p.y);
        vec2 el = mix(vec2(0.27, 0.45), vec2(0.34, 0.98), vUp), hd = mix(vec2(0.2, 0.25), vec2(0.3 + 0.1 * vWho.z, 1.28), vUp);
        float arms = min(cap(q, vec2(0.19, 0.72), el, 0.052), cap(q, el, hd, 0.042));
        float d = min(min(head, hair), min(body, arms));
        float px = fwidth(vP.y) * 0.5;
        if (d > px * 0.35) discard;
        // clothes: mostly dark, some mid tones, a few bright shirts; skin from pale to deep
        float c = vWho.x;
        vec3 cloth = c < 0.6 ? vec3(0.05, 0.05, 0.065) * (0.6 + c) : c < 0.86 ? mix(vec3(0.16, 0.17, 0.22), vec3(0.2, 0.12, 0.13), vWho.w) : mix(vec3(0.34), vec3(0.26, 0.1, 0.4), step(0.93, c));
        vec3 skin = mix(vec3(0.42, 0.29, 0.235), vec3(0.1, 0.058, 0.04), vWho.w);
        vec3 hairC = mix(vec3(0.02, 0.017, 0.015), vec3(0.16, 0.1, 0.05), step(0.8, vWho.z) * 0.8);
        float isHead = step(head, min(body, arms));
        float face = step(length((p - hc - vec2(lean * 0.4, -0.03)) / vec2(0.074, 0.088)), 1.0);
        vec3 col = min(head, hair) < min(body, arms) ? (face > 0.5 ? skin : hairC) : (arms < body && length(q - hd) < 0.07 ? skin : cloth);
        // round them off: brighter toward the light above and in front, dark into the edges and the lap
        float edge = clamp(-d / 0.09, 0.0, 1.0);
        float top = smoothstep(0.1, 1.05, p.y);
        float sh = (0.25 + 0.75 * edge) * (0.12 + 0.88 * top);
        float rim = (1.0 - edge) * smoothstep(0.55, 1.0, p.y);
        vec3 light = vLit * 1.55 + vSide * 0.8;
        vec3 o = col * light * sh * 1.5 + light * rim * 0.13;
        gl_FragColor = vec4(mix(uFogColor, o, vFade), 1.0);
      }`,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.layers.set(1); // the floor mirrors skip them, like the old points
  return m;
}
