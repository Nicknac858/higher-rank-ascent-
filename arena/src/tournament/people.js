// The stands, filled with people instead of points of light: every seat that had a dot now has a
// figure with a head, shoulders and clothes, lit by the stage in front of them and by any beam that
// crosses them. Some stand with their arms up, some hold a phone. One draw call; each one moves on
// their own clock. A second crowd stands on the floor behind the barricades (venue.js).
import * as THREE from 'three';
import { CROWD_BEAMS, fogUniforms } from '../materials.js';

// standing: extra people on the floor, [x, y, z] of their feet
// walk: the walk-in's lights and clock (walkfx.js); while it runs, people near the walkway have their arms up
export function buildPeople(crowd, standing = [], walk = null) {
  const src = crowd.geometry.attributes;
  const n = src.position.count;
  const base = [], data = [];
  for (let i = 0; i < n; i++) {
    if (src.aData.getY(i) > 1.5) continue; // the aisle step lights
    base.push(src.position.getX(i), src.position.getY(i), src.position.getZ(i));
    data.push(src.aData.getX(i), src.aData.getY(i), src.aData.getZ(i), src.aData.getW(i));
  }
  let seed = 4711;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [x, y, z] of standing) {
    base.push(x, y + 1.38, z);
    data.push(rnd(), 3, 1, 0); // y = 3: on their feet, drawn with legs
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
    uniforms: { uTime: cu.uTime, uPower: cu.uPower, uMotion: cu.uMotion, uBeams: cu.uBeams, uBeamCols: cu.uBeamCols, uWave: cu.uWave, uWaveOn: cu.uWaveOn, uWaveWidth: cu.uWaveWidth, uWaveColor: cu.uWaveColor, uWalk: walk ? walk.turn : { value: 0 }, uLampPos: { value: walk ? walk.lamps.pos : Array.from({ length: 6 }, () => new THREE.Vector4(0, -100, 0, 1)) }, uLampCol: { value: walk ? walk.lamps.col : Array.from({ length: 6 }, () => new THREE.Vector3()) }, ...fogUniforms },
    vertexShader: /* glsl */ `
      attribute vec3 aBase; attribute vec4 aWho;
      uniform float uTime, uPower, uMotion, uWave, uWaveOn, uWaveWidth, uFogDensity, uWalk;
      uniform vec4 uLampPos[6]; uniform vec3 uLampCol[6];
      uniform vec3 uWaveColor;
      uniform vec4 uBeams[${CROWD_BEAMS}]; uniform vec3 uBeamCols[${CROWD_BEAMS}];
      varying vec2 vP; varying vec4 vWho; varying vec3 vLit; varying vec3 vSide; varying float vFade; varying float vUp; varying float vSun; varying float vBack; varying float vNear;
      float h1(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main(){
        float a = h1(aBase * 3.1), b = h1(aBase * 7.7 + 4.0), t = uTime * uMotion;
        vWho = vec4(aWho.x, aWho.y, a, b);
        float stand = step(2.5, aWho.y);
        float tall = 0.88 + 0.22 * b;
        // about one in seven is on their feet with their arms up; who that is changes slowly
        float wave = 0.5 + 0.5 * sin(t * 0.17 + a * 40.0 + sin(t * 0.07 + b * 20.0) * 2.0);
        vUp = smoothstep(mix(0.84, 0.6, stand), mix(0.95, 0.75, stand), wave);
        vUp = max(vUp, uWalk * stand * step(0.35, a) * (1.0 - smoothstep(5.0, 8.0, abs(aBase.x))) * smoothstep(12.0, 15.0, aBase.z));
        float low = 0.62 * stand; // legs
        vec2 size = vec2(1.15, 1.5 + low) * tall;
        vec3 toEye = cameraPosition - aBase; toEye.y = 0.0; toEye = normalize(toEye);
        vec3 right = vec3(toEye.z, 0.0, -toEye.x);
        // everyone watches the stage: from behind you see the back of their heads, edged by its light
        vBack = smoothstep(-0.1, 0.3, dot(toEye.xz, normalize(aBase.xz)));
        vP = (uv - vec2(0.5, 0.0)) * vec2(1.15, 1.5 + low) - vec2(0.0, low);
        if (fract(a * 37.0) > 0.5) vP.x = -vP.x;
        float sway = sin(t * (1.1 + a * 1.5) + b * 6.28) * (0.02 + 0.05 * vUp) * uv.y;
        float bob = abs(sin(t * (1.6 + a) + a * 6.28)) * 0.07 * vUp;
        vec3 p = aBase + vec3(0.0, -0.78 - low * tall + (stand > 0.5 ? 0.0 : 0.16 * vUp + 0.14 * (a - 0.5)) + bob, 0.0) + right * (b - 0.5) * 0.22 + right * (position.x * size.x + sway) + vec3(0.0, uv.y * size.y, 0.0);
        // the stage lights the front rows; it falls off up the stands
        float rad = length(aBase.xz);
        vLit = mix(vec3(0.16, 0.24, 0.62), vec3(0.42, 0.2, 0.62), smoothstep(-0.5, 0.5, sin(atan(aBase.x, aBase.z) * 2.0 + 0.6))) * (0.08 + 0.58 * exp(-max(rad - 25.0, 0.0) * 0.045)) * uPower;
        // anyone right in front of the lens is a dark shape against the show
        float near = smoothstep(3.0, 13.0, distance(cameraPosition, aBase)); vNear = 1.0 - near;
        vLit *= mix(1.0, 0.22 + 0.78 * near, vBack);
        // which side the hall's light catches them from
        vSun = sin(atan(aBase.x, aBase.z) * 3.0 + 1.1) > 0.0 ? 1.0 : -1.0;
        if (fract(a * 37.0) > 0.5) vSun = -vSun;
        vSide = vec3(0.0);
        for (int i = 0; i < ${CROWD_BEAMS}; i++) {
          vec3 d = aBase - uBeams[i].xyz;
          vSide += uBeamCols[i] * exp(-dot(d, d) / (uBeams[i].w * uBeams[i].w)) * 1.1;
        }
        float dA = abs(mod(atan(aBase.x, aBase.z) - uWave + 3.14159, 6.28318) - 3.14159);
        vSide += uWaveColor * exp(-dA * dA * uWaveWidth) * uWaveOn * 0.35;
        for (int i = 0; i < 6; i++) {
          vec3 d = aBase - uLampPos[i].xyz;
          vSide += uLampCol[i] * exp(-dot(d, d) / (uLampPos[i].w * uLampPos[i].w));
        }
        vSide *= mix(1.0, 0.3 + 0.7 * near, vBack);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float fd = uFogDensity * -mv.z;
        vFade = exp(-fd * fd * 1.6);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec4 vWho; varying vec3 vLit; varying vec3 vSide; varying float vFade; varying float vUp; varying float vSun; varying float vBack; varying float vNear;
      uniform vec3 uFogColor;
      float cap(vec2 p, vec2 a, vec2 b, float r){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
      // a limb: thicker at one end than the other
      float limb(vec2 p, vec2 a, vec2 b, float r0, float r1){ vec2 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0.0, 1.0); return length(q - d * h) - mix(r0, r1, h); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(12.9, 78.2)), dot(i + vec2(1, 0), vec2(12.9, 78.2)), dot(i + vec2(0, 1), vec2(12.9, 78.2)), dot(i + vec2(1, 1), vec2(12.9, 78.2)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
      void main(){
        vec2 p = vP;
        float lean = (vWho.z - 0.5) * 0.2; p.x -= lean * max(p.y, 0.0);
        float a = vWho.z, b = vWho.w, wide = 0.86 + 0.3 * fract(a * 13.0);
        // heads tip and turn; hair is short, long, tied up, or under a cap or hood
        vec2 hc = vec2((fract(b * 17.0) - 0.5) * 0.05, 0.97 + 0.03 * fract(a * 29.0));
        vec2 hp = p - hc; float tip = (fract(b * 7.0) - 0.5) * 0.5; hp = vec2(hp.x + hp.y * tip, hp.y);
        float head = (length(hp / vec2(0.08, 0.108)) - 1.0) * 0.085;
        float style = fract(b * 5.0);
        float hair = (length((hp - vec2(0.012, 0.028)) / vec2(0.086, 0.112)) - 1.0) * 0.095;
        if (style > 0.72) hair = min(hair, cap(hp, vec2(-0.05, 0.02), vec2(-0.07, -0.2), 0.045));       // long hair
        else if (style > 0.6) hair = min(hair, length(hp - vec2(-0.03, 0.14)) - 0.042);                    // tied up
        else if (style > 0.44) hair = min(hair, cap(hp, vec2(0.02, 0.045), vec2(0.12, 0.035), 0.016));     // cap
        else if (style > 0.32) hair = (length((hp + vec2(0.0, 0.005)) / vec2(0.118, 0.135)) - 1.0) * 0.12; // hood
        float body = min(cap(p, vec2(-0.12 * wide, 0.71), vec2(0.12 * wide, 0.71), 0.088), limb(p, vec2(0.0, 0.6), vec2(0.0, 0.08), 0.178 * wide, 0.152 * wide));
        body = min(body, limb(vec2(abs(p.x), p.y), vec2(0.0, 0.81), vec2(0.15 * wide, 0.735), 0.05, 0.06)); // the slope from neck to shoulder
        body = min(body, cap(p, vec2(0.0, 0.88), vec2(0.0, 0.78), 0.054));
        float legs = min(limb(p, vec2(-0.075, 0.05), vec2(-0.1, -0.6), 0.088, 0.05), limb(p, vec2(0.075, 0.05), vec2(0.11, -0.6), 0.088, 0.05));
        body = min(body, legs);
        // what the hands are doing: both up, one up, clapping, holding a phone, a fist
        float side = p.x < 0.0 ? -1.0 : 1.0; vec2 q = vec2(abs(p.x), p.y);
        float pose = floor(fract(b * 3.0 + a) * 5.0);
        vec2 e1 = vec2(0.33, 0.96), h1 = vec2(0.28 + 0.12 * a, 1.27);
        float on = 1.0;
        if (pose == 1.0) on = step(0.0, side);
        else if (pose == 2.0) { e1 = vec2(0.27, 0.52); h1 = vec2(0.045, 0.72); }
        else if (pose == 3.0) { e1 = vec2(0.27, 0.8); h1 = vec2(0.07, 1.17); }
        else if (pose == 4.0) { e1 = vec2(0.34, 0.8); h1 = vec2(0.3, 1.1); on = step(side, 0.0); }
        float up = vUp * on;
        vec2 el = mix(vec2(0.25 * wide, 0.44), e1, up), hd = mix(vec2(0.17, 0.24), h1, up);
        float arms = min(limb(q, vec2(0.175 * wide, 0.71), el, 0.056, 0.043), limb(q, el, hd, 0.041, 0.025));
        // a hand at the end of it: palm, thumb and fingers, closed for a fist
        vec2 fd = normalize(hd - el), fs = vec2(fd.y, -fd.x); float fist = pose == 4.0 || pose == 2.0 ? 1.0 : 0.0;
        float hand = limb(q, hd + fd * 0.015, hd + fd * 0.042, 0.027, 0.03);
        hand = min(hand, limb(q, hd + fd * 0.02 + fs * 0.022, hd + fd * 0.05 + fs * 0.05, 0.011, 0.008));
        if (fist < 0.5) for (int k = 0; k < 3; k++) { float o = float(k) - 1.0; hand = min(hand, limb(q, hd + fd * 0.055 + fs * o * 0.017, hd + fd * (0.112 - 0.008 * abs(o)) + fs * o * 0.029, 0.0095, 0.007)); }
        vec2 ph = abs(p - vec2(0.0, 1.2)) - vec2(0.04, 0.075);
        float phone = pose == 3.0 && vUp > 0.6 ? max(ph.x, ph.y) : 1.0;
        float d = min(min(min(head, hair), min(body, min(arms, hand))), phone);
        float px = fwidth(vP.y) * 0.5;
        if (d > px * 0.35) discard;
        // clothes: nearly all dark, as crowds are; some denim and grey, a few bright shirts and team colours
        float c = vWho.x;
        vec3 cloth = c < 0.66 ? vec3(0.028, 0.029, 0.038) * (0.5 + 1.4 * fract(c * 9.0)) : c < 0.9 ? mix(vec3(0.07, 0.09, 0.15), vec3(0.13, 0.1, 0.1), b) : c < 0.96 ? vec3(0.34, 0.35, 0.38) : mix(vec3(0.26, 0.05, 0.36), vec3(0.04, 0.13, 0.4), step(0.5, b));
        if (p.y < 0.06) cloth = vec3(0.02, 0.022, 0.032);
        vec3 skin = mix(vec3(0.36, 0.235, 0.18), vec3(0.075, 0.042, 0.028), fract(b * 11.0));
        vec3 hairC = style > 0.32 && style < 0.6 ? cloth * 0.8 : mix(vec3(0.012, 0.01, 0.009), vec3(0.13, 0.08, 0.035), step(0.82, a) * 0.8);
        float face = step(length((hp - vec2(0.012, -0.026)) / vec2(0.062, 0.08)), 1.0);
        float hh = min(head, hair), ba = min(body, arms);
        ba = min(ba, hand); face *= step(vBack, 0.5);
        // bare forearms on about half of them, sleeves on the rest
        float bare = arms < body && dot(q - el, fd) > (fract(a * 7.0) > 0.5 ? 0.0 : 9.0) ? 1.0 : 0.0;
        vec3 col = hh < ba ? (face > 0.5 ? skin : hairC) : (hand <= min(arms, body) || bare > 0.5 ? skin : cloth);
        // cloth hangs in folds, hair falls in strands: only worth drawing close to
        float fold = vn(vec2(p.x * 15.0 + p.y * 3.0, p.y * 5.0) + a * 40.0) * 0.65 + vn(vec2(p.x * 34.0 - p.y * 8.0, p.y * 11.0) + b * 40.0) * 0.35;
        col *= 1.0 + vNear * (hh < ba ? (face > 0.5 ? 0.0 : (vn(vec2(hp.x * 150.0, hp.y * 14.0)) - 0.5) * 1.1) : (fold - 0.5) * 1.5);
        // light: a soft wash from the stage, and a hard edge from the hall lights on one side and on top
        float in1 = clamp(-d / 0.075, 0.0, 1.0);
        vec2 n = vec2(clamp((hh < ba ? hp.x / 0.09 : p.x / 0.24), -1.0, 1.0) * (1.0 - in1 * 0.6), 0.0);
        float lateral = 0.5 + 0.5 * n.x * vSun;
        float top = smoothstep(0.0, 1.05, p.y);
        float neck = hh < ba ? 1.0 : 0.45 + 0.55 * smoothstep(0.0, 0.09, hh); // the head shades the shoulders
        float wash = (0.18 + 0.82 * lateral * lateral) * (0.08 + 0.92 * top * top) * neck;
        float edge = (1.0 - in1) * smoothstep(0.45, 1.0, lateral) * smoothstep(0.35, 0.95, p.y);
        vec3 light = vLit * 1.5 + vSide * 0.85;
        // seen from behind: a dark shape with the show's light caught along its edges, fuzzy on hair, crisp on cloth
        float rim = exp(min(d, 0.0) / (hh < ba ? 0.013 : 0.009)) * (0.35 + 0.65 * top) * (0.45 + 0.55 * lateral);
        wash *= 1.0 - 0.72 * vBack; edge = mix(edge, rim * 1.7, vBack);
        vec3 o = col * light * wash * 1.9 + light * edge * (0.1 + 0.5 * col);
        if (phone < 0.0) o = max(ph.x + 0.007, ph.y + 0.007) < 0.0 ? vec3(0.32, 0.42, 0.7) * 0.8 : vec3(0.004);
        gl_FragColor = vec4(mix(uFogColor, o, vFade), 1.0);
      }`,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.layers.set(1); // the floor mirrors skip them, like the old points
  return m;
}
