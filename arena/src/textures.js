// Canvas-drawn content for the arena's LED surfaces and the broadcast screens.
// Everything here is graphic placeholder content: no logos, clients or results.
import * as THREE from 'three';
import { SPONSORS } from './sponsors.js';
import { TEAMS } from './tournament/teams.js';

export const DISPLAY = '"Archivo HR", "Archivo", "Arial Black", system-ui, sans-serif';
export const MONO = '"Plex Mono HR", ui-monospace, "SFMono-Regular", Menlo, monospace';

const WHITE = '#eef4ff';
const BLUE = '#2f7dff';
const BLUE_HI = '#8cc6ff';
const DEEP = '#0a2a80';
let ACCENT = BLUE;
let ACCENT_HI = BLUE_HI;
// Second colour for rank insignia and highlight moments (null = blue only).
export function setAccent(css) {
  ACCENT = css || BLUE;
  ACCENT_HI = css || BLUE_HI;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function font(ctx, weight, size, family, stretch = 'normal') {
  ctx.font = `${weight} ${size}px ${family}`;
  if ('fontStretch' in ctx) ctx.fontStretch = stretch;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function spacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

function finish(c, { wrap = false, mipmaps = false, premultiply = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = premultiply;
  t.generateMipmaps = mipmaps;
  t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  if (wrap) t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

// Rank insignia: stacked chevrons pointing up. Filled bands, apex at top.
export function drawChevrons(ctx, x, y, w, h, n, color, thickness = 0.28) {
  ctx.fillStyle = color;
  const step = h / (n + 0.6);
  const th = step * thickness * 2.2;
  const rise = w * 0.42;
  for (let i = 0; i < n; i++) {
    const apex = y + i * step;
    ctx.beginPath();
    ctx.moveTo(x, apex + rise);
    ctx.lineTo(x + w / 2, apex);
    ctx.lineTo(x + w, apex + rise);
    ctx.lineTo(x + w, apex + rise + th);
    ctx.lineTo(x + w / 2, apex + th);
    ctx.lineTo(x, apex + rise + th);
    ctx.closePath();
    ctx.fill();
  }
}

function fitText(ctx, text, maxWidth, weight, maxSize, family, stretch) {
  let size = maxSize;
  font(ctx, weight, size, family, stretch);
  const w = ctx.measureText(text).width;
  if (w > maxWidth) {
    size = Math.floor(size * (maxWidth / w));
    font(ctx, weight, size, family, stretch);
  }
  return size;
}

// Halo main ring: four "pages" wrapping 360 degrees.
export function makeHaloTexture() {
  const W = 4096;
  const H = 288;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const page = W / 4;

  const wordmark = (x0) => {
    drawChevrons(g, x0 + 54, 62, 120, 170, 3, ACCENT, 0.3);
    g.fillStyle = WHITE;
    g.textBaseline = 'middle';
    fitText(g, 'HIGHER RANK', page - 290, 800, 150, DISPLAY, 'expanded');
    g.fillText('HIGHER RANK', x0 + 230, H * 0.5 + 6);
    g.fillStyle = BLUE;
    g.fillRect(x0 + 232, H - 46, page - 300, 6);
  };

  // word + caption on the left, leaving ~300px on the right for a graphic
  const bigWord = (x0, word, sub) => {
    g.textBaseline = 'middle';
    g.fillStyle = WHITE;
    fitText(g, word, page - 360, 800, 150, DISPLAY, 'expanded');
    g.fillText(word, x0 + 60, H * 0.5 - 14);
    font(g, 500, 28, MONO);
    spacing(g, 6);
    let size = 28;
    while (g.measureText(sub).width > page - 380 && size > 14) {
      size -= 1;
      font(g, 500, size, MONO);
      spacing(g, Math.round(size * 0.22));
    }
    g.fillStyle = BLUE_HI;
    g.fillText(sub, x0 + 64, H - 44);
    spacing(g, 0);
  };

  // Page 1: wordmark
  wordmark(0);

  // Page 2: LIVE EVENTS + equaliser-style bars
  bigWord(page, 'LIVE EVENTS', 'PRODUCE  /  PROMOTE  /  PARTNER');
  for (let i = 0; i < 18; i++) {
    const bh = 30 + Math.abs(Math.sin(i * 0.7) * 120) + (i % 3) * 14;
    g.fillStyle = i % 4 === 0 ? ACCENT_HI : BLUE;
    g.fillRect(page * 2 - 230 + i * 11, H - 40 - bh, 6, bh);
  }

  // Page 3: wordmark again so it reads from most angles
  wordmark(page * 2);

  // Page 4: ESPORTS + bracket lines
  bigWord(page * 3, 'ESPORTS', 'PRODUCED  &  SPONSORED');
  g.strokeStyle = BLUE;
  g.lineWidth = 5;
  const bx = page * 4 - 250;
  for (let i = 0; i < 4; i++) {
    const y1 = 46 + i * 56;
    g.beginPath();
    g.moveTo(bx, y1);
    g.lineTo(bx + 60, y1);
    g.lineTo(bx + 60, y1 + 28);
    g.lineTo(bx + 110, y1 + 28);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(bx + 110, 74);
  g.lineTo(bx + 110, 186);
  g.moveTo(bx + 110, 130);
  g.lineTo(bx + 190, 130);
  g.stroke();
  g.fillStyle = ACCENT_HI;
  g.fillRect(bx + 186, 118, 24, 24);

  return finish(c, { wrap: true, mipmaps: true });
}

// Seamless scrolling ticker band.
export function makeTickerTexture({ items, height = 96, fg = BLUE_HI, accent = null, bg = '#000', band = null, width = 4096 }) {
  accent = accent || ACCENT;
  const c = makeCanvas(width, height);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, width, height);
  const size = Math.round(height * 0.56);
  font(g, 700, size, DISPLAY, 'expanded');
  spacing(g, Math.round(size * 0.06));
  const gap = size * 1.5;
  const widths = items.map((t) => g.measureText(t).width);
  const unit = widths.reduce((a, b) => a + b, 0) + gap * items.length;
  const reps = Math.max(1, Math.round(width / unit));
  const sx = width / (unit * reps);
  g.save();
  g.scale(sx, 1);
  g.textBaseline = 'middle';
  let x = gap * 0.5;
  for (let r = 0; r < reps; r++) {
    items.forEach((t, i) => {
      if (band && i % 2 === 1) {
        g.fillStyle = band;
        g.fillRect(x - gap * 0.25, 0, widths[i] + gap * 0.5, height);
      }
      g.fillStyle = i === 0 ? '#ffffff' : fg;
      g.fillText(t, x, height * 0.53);
      x += widths[i];
      // chevron separator
      const cs = size * 0.55;
      drawChevrons(g, x + gap * 0.5 - cs * 0.5, height * 0.5 - cs * 0.55, cs, cs * 1.05, 2, accent, 0.3);
      x += gap;
    });
  }
  g.restore();
  const t = finish(c, { wrap: true, mipmaps: true });
  t.anisotropy = 16; // seen at a glancing angle around the bowl; three clamps to the GPU's limit
  return t;
}

// A small trophy cup (our own simple mark: bowl, two handles, stem, foot), centred on (cx, cy), h tall.
export function drawTrophy(g, cx, cy, h, color) {
  const w = h * 0.62;
  g.fillStyle = color;
  g.strokeStyle = color;
  g.beginPath(); // bowl
  g.moveTo(cx - w / 2, cy - h / 2);
  g.lineTo(cx + w / 2, cy - h / 2);
  g.bezierCurveTo(cx + w / 2, cy + h * 0.12, cx + w * 0.2, cy + h * 0.16, cx + w * 0.1, cy + h * 0.18);
  g.lineTo(cx - w * 0.1, cy + h * 0.18);
  g.bezierCurveTo(cx - w * 0.2, cy + h * 0.16, cx - w / 2, cy + h * 0.12, cx - w / 2, cy - h / 2);
  g.fill();
  g.lineWidth = Math.max(2, h * 0.07); // handles
  for (const sgn of [-1, 1]) {
    g.beginPath();
    g.arc(cx + sgn * w * 0.52, cy - h * 0.22, h * 0.17, sgn > 0 ? -Math.PI / 2 : Math.PI / 2, sgn > 0 ? Math.PI / 2 : Math.PI * 1.5);
    g.stroke();
  }
  g.fillRect(cx - w * 0.07, cy + h * 0.16, w * 0.14, h * 0.2); // stem
  g.fillRect(cx - w * 0.36, cy + h * 0.36, w * 0.72, h * 0.14); // foot
}

// The arena's display ring: a broadcast-style LED band. Each message sits on its own coloured panel,
// with a trophy or the rank chevrons between panels and a bright frame line top and bottom.
export function makeDisplayTexture({ items, height = 256, width = 8192, accent = null }) {
  accent = accent || ACCENT;
  const c = makeCanvas(width, height);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, width, height);
  const size = Math.round(height * 0.5);
  font(g, 800, size, DISPLAY, 'expanded');
  spacing(g, Math.round(size * 0.05));
  const pad = size * 0.7;
  const icon = size * 1.5;
  const widths = items.map((t) => g.measureText(t).width);
  const unit = widths.reduce((a, b) => a + b + pad * 2 + icon, 0);
  const reps = Math.max(1, Math.round(width / unit));
  const sx = width / (unit * reps);
  const PANELS = [['#1a45c8', '#0b1f66'], ['#6a1fd0', '#2a0b66'], ['#b01c8c', '#4a0b40'], ['#0f7fb8', '#0a2f52']];
  g.save();
  g.scale(sx, 1);
  g.textBaseline = 'middle';
  let x = 0;
  let k = 0;
  for (let r = 0; r < reps; r++) {
    items.forEach((t, i) => {
      const pw = widths[i] + pad * 2;
      const [c0, c1] = PANELS[(i + r) % PANELS.length];
      const grd = g.createLinearGradient(0, 0, 0, height);
      grd.addColorStop(0, c0);
      grd.addColorStop(1, c1);
      g.fillStyle = grd;
      g.fillRect(x, height * 0.1, pw, height * 0.8);
      g.fillStyle = 'rgba(255,255,255,0.16)'; // a glossy top third, like a lit panel
      g.fillRect(x, height * 0.1, pw, height * 0.2);
      g.fillStyle = '#ffffff';
      g.fillText(t, x + pad, height * 0.53);
      x += pw;
      // between panels: trophy and chevrons take turns
      const cx = x + icon / 2;
      if (k % 2 === 0) drawTrophy(g, cx, height * 0.5, size * 0.9, '#ffd76a');
      else drawChevrons(g, cx - size * 0.32, height * 0.5 - size * 0.38, size * 0.64, size * 0.74, 3, accent, 0.3);
      k += 1;
      x += icon;
    });
  }
  g.restore();
  // frame lines
  g.fillStyle = '#9fd0ff';
  g.fillRect(0, 0, width, Math.max(3, height * 0.035));
  g.fillRect(0, height - Math.max(3, height * 0.035), width, Math.max(3, height * 0.035));
  const t = finish(c, { wrap: true, mipmaps: true });
  t.anisotropy = 16;
  return t;
}

// Underside of the halo: a dial with the rank insignia at its centre.
export function makeUndersideTexture() {
  const S = 1024;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  const cx = S / 2;
  const cy = S / 2;
  const grad = g.createRadialGradient(cx, cy, 40, cx, cy, S * 0.5);
  grad.addColorStop(0, '#0d2a6e');
  grad.addColorStop(0.55, '#06142f');
  grad.addColorStop(1, '#000');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = BLUE;
  for (const [r, w] of [[470, 10], [405, 3], [300, 6], [190, 3]]) {
    g.strokeStyle = r === 470 ? ACCENT : BLUE;
    g.lineWidth = w;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = BLUE_HI;
  g.lineWidth = 4;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r0 = i % 6 === 0 ? 410 : 428;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * 455, cy + Math.sin(a) * 455);
    g.stroke();
  }
  drawChevrons(g, cx - 150, cy - 170, 300, 340, 3, WHITE, 0.3);
  return finish(c, { mipmaps: true });
}

// Small monitor content for the players' desks.
export function makeMonitorTexture() {
  const W = 512;
  const H = 288;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0b1f4d');
  grad.addColorStop(1, '#02060f');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#2f7dff';
  g.fillRect(0, H - 30, W, 30);
  g.fillStyle = '#8cc6ff';
  for (let i = 0; i < 6; i++) g.fillRect(24 + i * 34, H - 22, 24, 14);
  g.strokeStyle = 'rgba(140,198,255,0.6)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(W / 2, H / 2 - 12, 22, 0, Math.PI * 2);
  g.moveTo(W / 2 - 40, H / 2 - 12);
  g.lineTo(W / 2 + 40, H / 2 - 12);
  g.moveTo(W / 2, H / 2 - 52);
  g.lineTo(W / 2, H / 2 + 28);
  g.stroke();
  return finish(c, { mipmaps: true });
}

// Backlit esports keyboard seen from above: dark keycaps with a cool glow around each.
export function makeKeyboardTexture() {
  const W = 512;
  const H = 168;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#05070b';
  g.fillRect(0, 0, W, H);
  const rows = [15, 15, 14, 13, 12, 8];
  const kh = 22;
  rows.forEach((n, r) => {
    const kw = (W - 24) / 15;
    const y = 10 + r * (kh + 4);
    const off = (15 - n) * kw * 0.5;
    for (let i = 0; i < n; i++) {
      const wide = r === 5 && i === 3 ? 4 : 1;
      if (r === 5 && i > 3 && i < 7) continue;
      const x = 12 + off + i * kw;
      g.fillStyle = 'rgba(60,130,255,0.55)';
      g.fillRect(x - 1, y - 1, kw * wide - 2, kh + 2);
      g.fillStyle = '#0b0e14';
      g.fillRect(x + 1, y + 1, kw * wide - 6, kh - 2);
    }
  });
  return finish(c, { mipmaps: true });
}

// Broadcast screens for the three services. Each carries a clear placeholder label.
// `scale` draws the same 1280x720 layout at a higher pixel density (1.5 on desktop).
export function makeScreenTexture(kind, scale = 1, picture = null) {
  const W = 1280;
  const H = 720;
  const c = makeCanvas(Math.round(W * scale), Math.round(H * scale));
  const g = c.getContext('2d');
  g.scale(scale, scale);

  // transparent background: this is the content layer of a glass pane, the frosted glass shows through
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, 'rgba(10,30,90,0.10)');
  bg.addColorStop(1, 'rgba(0,6,20,0.22)');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // fine grid
  g.strokeStyle = 'rgba(80,140,255,0.08)';
  g.lineWidth = 1;
  for (let x = 0; x <= W; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
  for (let y = 0; y <= H; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }

  // corner brackets
  g.strokeStyle = BLUE_HI;
  g.lineWidth = 4;
  const m = 34;
  const L = 46;
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    g.beginPath();
    g.moveTo(x, y + sy * L);
    g.lineTo(x, y);
    g.lineTo(x + sx * L, y);
    g.stroke();
  }

  // stop tag (pane order on the page: the prize, the players, the backers = kinds 2, 1, 0)
  font(g, 500, 26, MONO);
  spacing(g, 4);
  g.fillStyle = BLUE_HI;
  g.textBaseline = 'alphabetic';
  g.fillText(['03  /  WHO IS BEHIND IT', '02  /  WHO IS PLAYING', '01  /  WHAT IS AT STAKE'][kind], 74, 96);
  spacing(g, 0);

  g.lineCap = 'round';
  g.lineJoin = 'round';

  if (kind === 0) {
    // The backers: one presenting plate and four partner slots (open slots are drawn dashed).
    const slotBox = (x, y, w, h, sp, big) => {
      const open = !sp.name;
      g.fillStyle = open ? 'rgba(20,50,120,0.28)' : 'rgba(47,125,255,0.5)';
      g.fillRect(x, y, w, h);
      g.strokeStyle = open ? 'rgba(140,198,255,0.55)' : WHITE;
      g.lineWidth = open ? 2 : 4;
      g.setLineDash(open ? [12, 10] : []);
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      g.setLineDash([]);
      g.textBaseline = 'middle';
      font(g, 500, big ? 20 : 16, MONO);
      spacing(g, 3);
      g.fillStyle = BLUE_HI;
      g.fillText(sp.tier.toUpperCase(), x + 22, y + (big ? 34 : 28));
      spacing(g, 0);
      g.fillStyle = open ? 'rgba(238,244,255,0.7)' : WHITE;
      const label = (sp.name || sp.open || '').toUpperCase();
      fitText(g, label, w - 44, 800, big ? 54 : 26, DISPLAY, 'expanded');
      g.fillText(label, x + 22, y + h - (big ? 52 : 34));
    };
    slotBox(470, 140, 710, 150, SPONSORS[0], true);
    SPONSORS.slice(1, 5).forEach((sp, i) => slotBox(470 + (i % 2) * 362, 306 + Math.floor(i / 2) * 118, 348, 104, sp, false));
  } else if (kind === 1) {
    // The players: ten duos in two columns; a team lights up when both seats are confirmed.
    TEAMS.forEach((t, i) => {
      const col = i < 5 ? 0 : 1;
      const row = i % 5;
      const x = 500 + col * 346;
      const y = 140 + row * 80;
      g.fillStyle = t.confirmed ? 'rgba(47,125,255,0.6)' : 'rgba(20,50,120,0.3)';
      g.fillRect(x, y, 330, 66);
      g.strokeStyle = t.confirmed ? WHITE : 'rgba(140,198,255,0.45)';
      g.lineWidth = t.confirmed ? 3 : 2;
      g.setLineDash(t.confirmed ? [] : [10, 8]);
      g.strokeRect(x + 1, y + 1, 328, 64);
      g.setLineDash([]);
      g.textBaseline = 'middle';
      g.fillStyle = t.confirmed ? WHITE : 'rgba(238,244,255,0.65)';
      font(g, 800, 30, DISPLAY, 'expanded');
      g.fillText(`TEAM ${String(t.id).padStart(2, '0')}`, x + 20, y + 34);
      font(g, 500, 15, MONO);
      spacing(g, 2);
      g.fillStyle = BLUE_HI;
      g.fillText(t.confirmed ? 'CONFIRMED' : 'OPEN', x + 222, y + 34);
      spacing(g, 0);
    });
  } else {
    // The prize: the rank mark, large, over a plinth line.
    // (the trophy's own portrait goes on last, over the lower third)
    if (!picture) drawChevrons(g, 760, 120, 300, 400, 3, BLUE_HI, 0.3);
  }

  // lower third
  const sure = TEAMS.filter((t) => t.confirmed).length;
  const title = ['SPONSOR SLOTS', `${sure} IN, ${TEAMS.length - sure} OPEN`, 'DUOS CHAMPION'][kind];
  const lt = g.createLinearGradient(0, H - 190, 0, H);
  lt.addColorStop(0, 'rgba(0,4,14,0)');
  lt.addColorStop(0.3, 'rgba(0,4,14,0.62)');
  lt.addColorStop(1, 'rgba(0,4,14,0.8)');
  g.fillStyle = lt;
  g.fillRect(0, H - 190, W, 190);
  g.fillStyle = ACCENT;
  g.fillRect(74, H - 112, 10, 74);
  g.fillStyle = WHITE;
  g.textBaseline = 'middle';
  fitText(g, title, kind === 2 ? 600 : W - 220, 800, 64, DISPLAY, 'expanded');
  g.fillText(title, 108, H - 74);
  if (kind === 2 && picture) {
    const glow = g.createRadialGradient(925, 340, 20, 925, 340, 400);
    glow.addColorStop(0, 'rgba(110,60,255,0.42)');
    glow.addColorStop(1, 'rgba(110,60,255,0)');
    g.fillStyle = glow;
    g.fillRect(480, 0, 800, H);
    g.drawImage(picture, 925 - 330, 26, 660, 660);
  }

  const t = finish(c, { mipmaps: true, premultiply: true });
  t.anisotropy = 16; // the panes turn edge-on; three clamps this to what the GPU supports
  return t;
}
