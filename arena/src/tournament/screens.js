// What the monitors show. One live picture of an original world (islands, sea, cloud and beacons, made
// up here, no game's artwork) seen by four flying cameras that share a single texture: one camera is
// redrawn per frame, so twenty moving monitors cost about as much as one small one. Each monitor picks a
// camera and lays its own seat's display over it.
import * as THREE from 'three';
import { DISPLAY, MONO } from '../textures.js';

const quadVert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function buildWorldFeed(renderer, { width = 1024, steps = 64, every = 1 } = {}) {
  const W = width, H = Math.round(width * 9 / 16);
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uT: { value: 0 }, uQ: { value: 0 } },
    vertexShader: quadVert,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uT, uQ;
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
      float fb(vec2 p, int n){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++){ if (i >= n) break; s += a * ns(p); p = R * p * 2.03; a *= 0.5; } return s; }
      float land(vec2 p, int n){
        float isl = smoothstep(0.4, 0.62, fb(p * 0.11 + 3.7, 3));
        float hill = fb(p * 0.42, n);
        float peak = pow(1.0 - abs(2.0 * ns(p * 0.21 + 9.0) - 1.0), 3.0);
        return isl * (0.55 + 1.6 * hill * hill + 1.5 * peak * hill) - 0.32 * (1.0 - isl);
      }
      vec3 sky(vec3 d, vec3 sun){
        float y = max(d.y, 0.0), s = max(dot(d, sun), 0.0);
        vec3 c = mix(vec3(0.98, 0.4, 0.26), vec3(0.22, 0.2, 0.62), smoothstep(0.0, 0.28, y));
        c = mix(c, vec3(0.045, 0.06, 0.24), smoothstep(0.2, 0.75, y));
        c += vec3(1.0, 0.55, 0.2) * (pow(s, 7.0) * 0.5 + pow(s, 260.0) * 4.0);
        float cl = smoothstep(0.42, 0.78, fb(d.xz / (d.y + 0.16) * 0.9 + uT * 0.015, 5)) * smoothstep(0.0, 0.12, d.y);
        return mix(c, mix(vec3(0.33, 0.2, 0.52), vec3(1.25, 0.7, 0.55), pow(s, 2.0)), cl * 0.75);
      }
      void main(){
        vec2 q = vUv * 2.0 - 1.0; q.x *= 16.0 / 9.0;
        float t = uT * 0.42 + uQ * 31.0;
        float yaw = uQ * 1.9 + 0.35 * sin(t * 0.13);
        vec3 ro = vec3(sin(yaw) * t * 0.9 + uQ * 17.0, 0.0, cos(yaw) * t * 0.9);
        ro.y = max(1.9 + 0.35 * sin(t * 0.21), land(ro.xz, 4) + 0.9);
        vec3 f = normalize(vec3(sin(yaw), -0.2 - 0.05 * uQ, cos(yaw))), r = normalize(cross(vec3(0, 1, 0), f)), u = cross(f, r);
        float roll = 0.07 * sin(t * 0.31); vec2 qq = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q;
        vec3 d = normalize(f * 1.35 + r * qq.x + u * qq.y);
        vec3 sun = normalize(vec3(sin(yaw + 0.55), 0.17, cos(yaw + 0.55)));
        float s = 0.05, hit = 0.0; vec3 p = ro;
        for (int i = 0; i < ${steps}; i++){
          p = ro + d * s; float h = land(p.xz, 4), g = p.y - h;
          if (g < 0.0025 * s) { hit = 1.0; break; }
          if (s > 26.0 || p.y > 5.5) break;
          s += max(0.008 * (1.0 + s), g * 0.45);
        }
        vec3 col = sky(d, sun);
        float ts = d.y < 0.0 ? -ro.y / d.y : 1e5;
        if (ts < s && ts < 60.0 || (hit < 0.5 && d.y < 0.0)) {
          p = ro + d * ts;
          vec3 n = normalize(vec3((ns(p.xz * 5.0 + uT) - 0.5) * 0.16, 1.0, (ns(p.xz * 5.0 - uT + 7.0) - 0.5) * 0.16));
          float fr = 0.05 + 0.95 * pow(1.0 - max(dot(n, -d), 0.0), 5.0);
          float shore = smoothstep(-0.3, 0.02, land(p.xz, 4));
          col = mix(mix(vec3(0.01, 0.09, 0.2), vec3(0.03, 0.55, 0.6), shore), sky(reflect(d, n), sun), fr);
          col += vec3(0.8) * smoothstep(-0.05, 0.0, land(p.xz, 4)) * ns(p.xz * 14.0 + uT);
          // the waterline is a soft wash of sand, never a hard cut
          float wl = land(p.xz, 4); col = mix(col, vec3(0.75, 0.58, 0.4), smoothstep(-0.05, 0.0, wl));
          s = ts;
        } else if (hit > 0.5) {
          vec2 e = vec2(0.02 + 0.002 * s, 0.0); float h = land(p.xz, 6);
          vec3 n = normalize(vec3(h - land(p.xz + e.xy, 6), e.x, h - land(p.xz + e.yx, 6)));
          float dif = max(dot(n, sun), 0.0), steep = smoothstep(0.82, 0.6, n.y);
          float tree = smoothstep(0.35, 0.75, 0.55 * ns(p.xz * 9.0) + 0.45 * ns(p.xz * 27.0)) * (1.0 - steep);
          vec3 g = mix(vec3(0.16, 0.34, 0.07), vec3(0.03, 0.13, 0.06), tree);
          // close to the lens: blades, scrub and stones, so the ground holds up when you lean in
          float close = exp(-s * 0.42), fine = 0.6 * ns(p.xz * 74.0) + 0.4 * ns(p.xz * 171.0);
          g *= 1.0 + (fine - 0.5) * 1.5 * close; g = mix(g, g * vec3(1.5, 1.25, 0.7), step(0.72, fine) * close * 0.6);
          g = mix(vec3(0.52, 0.42, 0.28), g, smoothstep(0.03, 0.16, h));
          vec3 rock = mix(vec3(0.22, 0.18, 0.2), vec3(0.42, 0.33, 0.3), ns(vec2(p.y * 9.0, p.x + p.z)));
          col = mix(g, rock, steep); col = mix(col, vec3(0.9, 0.9, 1.0), smoothstep(2.0, 2.5, h + n.y * 0.4) * (1.0 - steep));
          col *= vec3(1.9, 1.15, 0.75) * dif * 1.5 + vec3(0.24, 0.27, 0.6) * (0.55 + 0.45 * n.y);
          col = mix(vec3(0.75, 0.58, 0.4), col, smoothstep(0.0, 0.07, h));
        }
        col = mix(col, sky(normalize(vec3(d.x, 0.03, d.z)), sun) * 0.85, 1.0 - exp(-s * s * 0.0019) * step(s, 59.0) - 0.0 * s * step(d.y, 0.0) );
        if (d.y >= 0.0 && hit < 0.5) col = sky(d, sun);
        // beacons: tall lines of light standing on the islands
        for (int i = 0; i < 3; i++){
          vec2 b = ro.xz + vec2(sin(yaw + (float(i) - 1.0) * 0.5), cos(yaw + (float(i) - 1.0) * 0.5)) * (7.0 + 3.0 * float(i)); b = floor(b / 3.0) * 3.0 + 1.5;
          vec2 dn = normalize(d.xz); float a = dot(b - ro.xz, dn); float o = abs(dot(b - ro.xz, vec2(dn.y, -dn.x)));
          float dist = a / max(length(d.xz), 1e-3); float y = ro.y + d.y * dist;
          if (a > 0.0 && (hit < 0.5 || dist < s)) col += vec3(0.25, 0.75, 1.6) * (0.0016 / (o * o + 0.0012)) * smoothstep(0.2, 0.6, y) * exp(-y * 0.16) * exp(-dist * 0.05) * 0.6;
        }
        gl_FragColor = vec4(clamp(col, 0.0, 4.0), 1.0);
      }`,
  });
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const cam = new THREE.Camera();
  let n = 0;
  const w = W / 2, h = H / 2;
  function quarter(i, time) {
    const old = renderer.getRenderTarget(), auto = renderer.autoClear;
    mat.uniforms.uQ.value = i;
    mat.uniforms.uT.value = time;
    rt.viewport.set((i % 2) * w, (i >> 1) * h, w, h);
    rt.scissor.copy(rt.viewport);
    rt.scissorTest = true;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    renderer.setRenderTarget(old);
    renderer.autoClear = auto;
  }
  return {
    texture: rt.texture,
    all(time) { for (let i = 0; i < 4; i++) quarter(i, time); },
    update(time) { if (n++ % every === 0) quarter(Math.floor(n / every) % 4, time); },
  };
}

// the display laid over the picture: who sits here. Drawn once per seat, on a clear background.
function hud(team, seat, kit, scale) {
  const W = 1024, H = 576;
  const c = document.createElement('canvas');
  c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d');
  g.scale(scale, scale);
  const name = team.seats[seat] || (team.confirmed ? `Player ${seat + 1}` : null);
  const shade = (y0, y1, a0, a1) => { const l = g.createLinearGradient(0, y0, 0, y1); l.addColorStop(0, `rgba(2,3,10,${a0})`); l.addColorStop(1, `rgba(2,3,10,${a1})`); g.fillStyle = l; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
  g.textBaseline = 'alphabetic';
  if (name) {
    shade(H - 190, H, 0, 0.72);
    shade(90, 0, 0, 0.45);
    // heading strip
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = -14; i <= 14; i++) g.fillRect(W / 2 + i * 15 - 1, 26, 2, i % 7 ? 7 : 15);
    g.beginPath(); g.moveTo(W / 2 - 7, 54); g.lineTo(W / 2 + 7, 54); g.lineTo(W / 2, 46); g.fill();
    // aim point
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2.5;
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(W / 2 + x * 9, H / 2 + y * 9); g.lineTo(W / 2 + x * 21, H / 2 + y * 21); g.stroke(); }
    // name plate
    g.fillStyle = kit; g.beginPath(); g.moveTo(44, H - 106); g.lineTo(56, H - 106); g.lineTo(42, H - 40); g.lineTo(30, H - 40); g.fill();
    g.fillStyle = '#fff'; g.font = `800 50px ${DISPLAY}`; g.fillText(name, 74, H - 66);
    g.font = `600 23px ${DISPLAY}`; g.fillStyle = 'rgba(255,255,255,0.72)'; g.fillText(team.seats[seat] ? `Team ${team.id}` : `Team ${team.id}, confirmed`, 72, H - 36);
    // empty kit slots
    for (let i = 0; i < 5; i++) { const x = W - 366 + i * 66; g.fillStyle = 'rgba(10,14,34,0.55)'; g.strokeStyle = i ? 'rgba(255,255,255,0.28)' : '#fff'; g.lineWidth = i ? 1.5 : 3; g.beginPath(); g.roundRect(x, H - 98, 56, 56, 6); g.fill(); g.stroke(); }
  } else {
    g.fillStyle = 'rgba(3,4,14,0.66)'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.font = `800 104px ${DISPLAY}`; g.fillText('Seat open', 60, H - 150);
    g.fillStyle = kit; g.beginPath(); g.moveTo(66, H - 108); g.lineTo(300, H - 108); g.lineTo(296, H - 100); g.lineTo(62, H - 100); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.72)'; g.font = `600 32px ${DISPLAY}`; g.fillText(`Team ${team.id}  Invite only`, 62, H - 52);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function screenMaterial(team, i, kit, feed, scale) {
  return new THREE.ShaderMaterial({
    uniforms: { tWorld: { value: feed }, tHud0: { value: hud(team, 0, kit, scale) }, tHud1: { value: hud(team, 1, kit, scale) }, uPower: { value: 0 }, uI: { value: i }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying float vSeat; varying vec3 vN, vV; void main(){ vUv = uv; vSeat = step(-0.05, position.x); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying float vSeat; varying vec3 vN, vV;
      uniform sampler2D tWorld, tHud0, tHud1; uniform float uPower, uI;
      void main(){
        // whole numbers only: the seat arrives a hair off 0 or 1, and one pixel would then disagree with the next
        float seat = step(0.5, vSeat), cam = floor(mod(uI + seat * 2.0 + 0.5, 4.0));
        // clamped: a panel seen edge-on is sampled a hair outside itself, and the dimming below would go negative
        vec2 vuv = clamp(vUv, 0.0, 1.0);
        vec2 w = vuv; if (mod(floor((uI + seat + 0.5) / 4.0), 2.0) > 0.5) w.x = 1.0 - w.x;
        w = mix(vec2(0.012), vec2(0.988), w);
        vec3 c = texture2D(tWorld, (w + vec2(mod(cam, 2.0), floor(cam / 2.0))) * 0.5).rgb;
        vec4 h = seat > 0.5 ? texture2D(tHud1, vuv) : texture2D(tHud0, vuv);
        c = mix(c, h.rgb, h.a);
        // a real panel: a shade darker toward its edges and when seen from the side
        vec2 e = abs(vuv - 0.5) * 2.0;
        c *= (1.0 - 0.16 * pow(max(e.x, e.y), 6.0)) * (0.5 + 0.5 * smoothstep(0.0, 0.7, abs(dot(vN, vV))));
        gl_FragColor = vec4(c * uPower + vec3(0.002, 0.0025, 0.005), 1.0);
      }`,
  });
}
