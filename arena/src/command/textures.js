// Surfaces for the Command Center booth, drawn on canvases so nothing extra is downloaded.
// Everything is low-key: a dark production room where the light comes from screens, strips and the arena.
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tex(c, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// Acoustic fabric: a fine basket weave in charcoal with a slow mottle, so a big wall never reads flat.
export function fabricTexture() {
  const S = 512;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const r = rng(11);
  const mottle = new Float32Array(16 * 16).map(() => r());
  const sm = (x, y) => {
    const fx = (x / S) * 16;
    const fy = (y / S) * 16;
    const x0 = Math.floor(fx) & 15;
    const y0 = Math.floor(fy) & 15;
    const x1 = (x0 + 1) & 15;
    const y1 = (y0 + 1) & 15;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const a = mottle[y0 * 16 + x0] * (1 - tx) + mottle[y0 * 16 + x1] * tx;
    const b = mottle[y1 * 16 + x0] * (1 - tx) + mottle[y1 * 16 + x1] * tx;
    return a * (1 - ty) + b * ty;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const cell = ((x >> 2) + (y >> 2)) & 1;
      const thread = cell ? Math.abs(Math.sin((x + 0.5) * Math.PI / 4)) : Math.abs(Math.sin((y + 0.5) * Math.PI / 4));
      const v = 20 + thread * 9 + sm(x, y) * 6 + r() * 5;
      const i = (y * S + x) * 4;
      img.data[i] = v * 0.92;
      img.data[i + 1] = v * 0.95;
      img.data[i + 2] = v * 1.08;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c, { repeat: [3, 3] });
}

// Carpet tiles, 60 cm, laid in alternating directions (a quarter-turn checker), with a fleck.
export function carpetTexture() {
  const S = 512; // = 2 x 2 tiles
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const r = rng(23);
  const H = S / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const tile = ((x / H) | 0) + ((y / H) | 0);
      const lx = x % H;
      const ly = y % H;
      const along = tile & 1 ? lx : ly;
      const row = 0.5 + 0.5 * Math.sin(along * 0.9);
      let v = 22 + row * 5 + r() * 8;
      if (r() > 0.992) v += 18; // fleck
      if (lx < 1 || ly < 1) v *= 0.55; // seam
      const i = (y * S + x) * 4;
      img.data[i] = v * 0.95;
      img.data[i + 1] = v;
      img.data[i + 2] = v * 1.12;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

// Desk tops: blackened oak, very fine grain lines under a satin lacquer.
export function deskTexture() {
  const W = 1024;
  const H = 256;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#0c0d10';
  g.fillRect(0, 0, W, H);
  const r = rng(37);
  for (let i = 0; i < 260; i++) {
    const y = r() * H;
    const a = 0.025 + r() * 0.05;
    g.strokeStyle = `rgba(${r() > 0.5 ? '60,54,48' : '30,32,38'},${a})`;
    g.lineWidth = 0.6 + r() * 1.6;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= W; x += 32) g.lineTo(x, y + Math.sin(x * 0.006 + i) * 3 + (r() - 0.5) * 1.2);
    g.stroke();
  }
  return tex(c, { repeat: [1, 1] });
}

// Glass: almost clean. A few soft hand marks along the rail height, a faint dust haze toward the
// bottom and two or three cleaning streaks; read as alpha, it is what tells the eye "there is glass".
export function smudgeTexture() {
  const W = 1024;
  const H = 512;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const r = rng(51);
  // dust settling toward the sill
  const dust = g.createLinearGradient(0, 0, 0, H);
  dust.addColorStop(0, 'rgba(255,255,255,0.0)');
  dust.addColorStop(0.75, 'rgba(255,255,255,0.03)');
  dust.addColorStop(1, 'rgba(255,255,255,0.12)');
  g.fillStyle = dust;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 5000; i++) {
    const y = H * Math.pow(r(), 0.45);
    g.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.12})`;
    g.fillRect(r() * W, y, 1, 1);
  }
  // cleaning streaks: long, soft, slightly diagonal
  for (let i = 0; i < 3; i++) {
    const x = r() * W;
    const grad = g.createLinearGradient(x - 60, 0, x + 60, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.05)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.translate(x, H / 2);
    g.rotate((r() - 0.5) * 0.3);
    g.translate(-x, -H / 2);
    g.fillStyle = grad;
    g.fillRect(x - 60, -H * 0.2, 120, H * 1.4);
    g.restore();
  }
  // hand marks at rail height (about a metre up a 3.3 m pane)
  for (let i = 0; i < 7; i++) {
    const x = 60 + r() * (W - 120);
    const y = H * (0.62 + r() * 0.14);
    const rad = 14 + r() * 16;
    for (let k = 0; k < 5; k++) {
      const fx = x + (k - 2) * rad * 0.55 + (r() - 0.5) * 4;
      const fy = y - Math.abs(k - 2) * rad * 0.25 + (r() - 0.5) * 4;
      const grad = g.createRadialGradient(fx, fy, 0, fx, fy, rad * 0.4);
      grad.addColorStop(0, 'rgba(255,255,255,0.10)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(fx, fy, rad * 0.3, rad * 0.42, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  return tex(c, { srgb: false });
}

// Ceiling: matte black acoustic tiles with a faint perforation grid.
export function ceilingTexture() {
  const S = 256;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#0a0b0e';
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  for (let y = 4; y < S; y += 8) for (let x = 4; x < S; x += 8) g.fillRect(x, y, 2, 2);
  g.fillStyle = 'rgba(255,255,255,0.035)';
  g.fillRect(0, 0, S, 1);
  g.fillRect(0, 0, 1, S);
  return tex(c, { repeat: [6, 6] });
}
