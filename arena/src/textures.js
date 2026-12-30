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

  // the content layer of a glass pane: smoked enough that the arena's screens behind it don't fight the words
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, 'rgba(9,13,42,0.72)');
  bg.addColorStop(1, 'rgba(3,4,16,0.82)');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // corner brackets
  g.strokeStyle = BLUE_HI;
  g.lineWidth = 4;
  const m = 30;
  const L = 42;
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    g.beginPath();
    g.moveTo(x, y + sy * L);
    g.lineTo(x, y);
    g.lineTo(x + sx * L, y);
    g.stroke();
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.textBaseline = 'middle';
  // everything here has to be read on a window a third of the screen wide, or a phone: nothing under 32 px
  const X = 70, FULL = W - 2 * X, GAP = 20, HALF = (FULL - GAP) / 2;
  const word = (text, x, y, size, max, color = WHITE, align = 'left') => {
    g.textAlign = align;
    g.fillStyle = color;
    fitText(g, text, max, 800, size, DISPLAY, 'expanded');
    g.fillText(text, x, y);
    g.textAlign = 'left';
  };

  if (kind === 0) {
    // The backers: the presenting plate, then the four partner places (open ones are drawn dashed).
    const place = (x, y, w, h, sp, big) => {
      const open = !sp.name;
      g.fillStyle = open ? 'rgba(24,42,110,0.42)' : 'rgba(47,125,255,0.6)';
      g.fillRect(x, y, w, h);
      g.strokeStyle = open ? 'rgba(150,196,255,0.7)' : WHITE;
      g.lineWidth = open ? 3 : 5;
      g.setLineDash(open ? [14, 11] : []);
      g.strokeRect(x + 2, y + 2, w - 4, h - 4);
      g.setLineDash([]);
      word(sp.tier, x + 28, y + (big ? 54 : 48), big ? 40 : 34, w - 56, open ? '#a9d0ff' : '#e2efff');
      word(sp.name || sp.open || '', x + 28, y + h - (big ? 82 : 54), big ? 112 : 46, w - 56);
    };
    place(X, 66, FULL, 226, SPONSORS[0], true);
    SPONSORS.slice(1, 5).forEach((sp, i) => place(X + (i % 2) * (HALF + GAP), 312 + Math.floor(i / 2) * 174, HALF, 156, sp, false));
  } else if (kind === 1) {
    // The players: ten duos in two columns; a team lights up when both seats are confirmed.
    const sure = TEAMS.filter((t) => t.confirmed).length;
    word(`${sure} in, ${TEAMS.length - sure} open`, X, 106, 84, FULL);
    TEAMS.forEach((t, i) => {
      const x = X + (i < 5 ? 0 : HALF + GAP), y = 176 + (i % 5) * 98;
      g.fillStyle = t.confirmed ? 'rgba(47,125,255,0.66)' : 'rgba(24,42,110,0.42)';
      g.fillRect(x, y, HALF, 84);
      g.strokeStyle = t.confirmed ? WHITE : 'rgba(150,196,255,0.6)';
      g.lineWidth = t.confirmed ? 4 : 3;
      g.setLineDash(t.confirmed ? [] : [12, 9]);
      g.strokeRect(x + 2, y + 2, HALF - 4, 80);
      g.setLineDash([]);
      word(`Team ${t.id}`, x + 24, y + 44, 46, 250);
      word(t.confirmed ? 'Confirmed' : 'Open', x + HALF - 24, y + 44, 34, 250, t.confirmed ? '#e2efff' : '#a9d0ff', 'right');
    });
  } else {
    // The prize: the trophy itself, as large as the window allows, and what it takes to win it.
    if (picture) {
      const glow = g.createRadialGradient(905, 352, 20, 905, 352, 430);
      glow.addColorStop(0, 'rgba(120,70,255,0.5)');
      glow.addColorStop(1, 'rgba(120,70,255,0)');
      g.fillStyle = glow;
      g.fillRect(440, 0, 840, H);
      g.drawImage(picture, 905 - 356, 4, 712, 712);
    } else drawChevrons(g, 760, 130, 300, 400, 3, BLUE_HI, 0.3);
    word('Duos', X, 128, 104, 520);
    word('champion', X, 226, 104, 520);
    [['10', 'teams'], ['20', 'players'], ['1', 'trophy']].forEach(([n, what], i) => {
      const y = 378 + i * 104;
      word(n, X + 140, y, 88, 140, i === 2 ? '#e7a6ff' : WHITE, 'right');
      word(what, X + 172, y + 5, 52, 320, '#cfe2ff');
    });
  }

  const t = finish(c, { mipmaps: true, premultiply: true });
  t.anisotropy = 16; // the panes turn edge-on; three clamps this to what the GPU supports
  return t;
}
