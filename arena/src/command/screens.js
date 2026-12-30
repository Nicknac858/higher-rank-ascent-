// What the booth's screens show. Live camera pictures come from feeds.js; everything drawn here is
// the information layer on top: tally borders, labels, timecode, scopes, dashboards, run of show.
// Figures are invented for the look and every such screen says SAMPLE DATA.
import * as THREE from 'three';
import { DISPLAY, MONO } from '../textures.js';
import { SPONSORS } from '../sponsors.js';

const RED = '#ff3348';
const GREEN = '#21e07a';
const AMBER = '#ffb547';
const INK = '#e9f0ff';
const DIM = 'rgba(200,214,255,0.55)';
const FAINT = 'rgba(200,214,255,0.18)';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h);
}

function label(g, text, x, y, { size = 20, color = INK, font = MONO, weight = 500, align = 'left', base = 'alphabetic' } = {}) {
  g.font = `${weight} ${size}px ${font}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = base;
  g.fillText(text, x, y);
}

function pill(g, text, x, y, color, { size = 18, solid = true, align = 'left' } = {}) {
  g.font = `600 ${size}px ${MONO}`;
  const w = g.measureText(text).width + size * 1.1;
  const h = size * 1.5;
  const x0 = align === 'right' ? x - w : x;
  rrect(g, x0, y, w, h, 4);
  g.fillStyle = solid ? color : 'rgba(0,0,0,0.55)';
  g.fill();
  if (!solid) { g.strokeStyle = color; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = solid ? '#08090c' : color;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(text, x0 + size * 0.55, y + h / 2 + 1);
  return w;
}

export function timecode(t) {
  const d = new Date();
  const f = Math.floor((t * 30) % 30);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}:${p(f)}`;
}

function chevrons(g, x, y, s, color) {
  g.fillStyle = color;
  for (let i = 0; i < 2; i++) {
    const yy = y + i * s * 0.55;
    g.beginPath();
    g.moveTo(x, yy + s * 0.5);
    g.lineTo(x + s * 0.5, yy + s * 0.15);
    g.lineTo(x + s, yy + s * 0.5);
    g.lineTo(x + s, yy + s * 0.68);
    g.lineTo(x + s * 0.5, yy + s * 0.33);
    g.lineTo(x, yy + s * 0.68);
    g.closePath();
    g.fill();
  }
}

// glass on a panel: a soft diagonal sheen, strongest top left
function sheen(g, W, H) {
  const s = g.createLinearGradient(0, 0, W * 0.7, H);
  s.addColorStop(0, 'rgba(255,255,255,0.025)');
  s.addColorStop(0.35, 'rgba(255,255,255,0.006)');
  s.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = s;
  g.fillRect(0, 0, W, H);
}

// a little random walk for charts and meters that never repeats
function walker(seed, lo, hi, step) {
  let s = seed >>> 0;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  let v = (lo + hi) / 2;
  return () => { v += (r() - 0.5) * step; v = Math.min(hi, Math.max(lo, v)); return v; };
}

// ---------- overlays (transparent where the camera picture shows through) ----------

export const overlays = {
  // the programme monitor: what is going out
  program(g, W, H, s) {
    g.clearRect(0, 0, W, H);
    const m = W * 0.035;
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 2;
    const cx = W * 0.05; const cy = H * 0.05; const L = W * 0.03;
    for (const [x, y, dx, dy] of [[cx, cy, 1, 1], [W - cx, cy, -1, 1], [cx, H - cy, 1, -1], [W - cx, H - cy, -1, -1]]) {
      g.beginPath(); g.moveTo(x + dx * L, y); g.lineTo(x, y); g.lineTo(x, y + dy * L); g.stroke();
    }
    pill(g, 'PGM', m, m, RED, { size: 22 });
    pill(g, `● LIVE`, W - m, m, RED, { size: 22, align: 'right' });
    label(g, `CAM ${s.pgm} · ${s.pgmName}`, m, H - m - 8, { size: 22, color: INK });
    label(g, timecode(s.t), m, H - m - 40, { size: 26, color: INK });
    chevrons(g, W - m - 46, H - m - 58, 46, s.accent);
    label(g, 'HIGHER RANK', W - m - 58, H - m - 22, { size: 22, color: INK, font: DISPLAY, weight: 800, align: 'right' });
    // the sponsor bug: each backer's slot in turn (open slots are shown as open, dashed)
    {
      const sp = SPONSORS[Math.floor((s.t || 0) / 6) % SPONSORS.length];
      const open = !sp.name;
      const bw = W * 0.3; const bh = 62; const bx = (W - bw) / 2; const by = m - 6;
      g.fillStyle = 'rgba(8,8,16,0.78)';
      g.fillRect(bx, by, bw, bh);
      g.strokeStyle = open ? 'rgba(255,255,255,0.55)' : s.accent;
      g.lineWidth = 2;
      g.setLineDash(open ? [8, 6] : []);
      g.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
      g.setLineDash([]);
      label(g, sp.tier.toUpperCase(), W / 2, by + 22, { size: 15, color: DIM, align: 'center' });
      label(g, (sp.name || sp.open).toUpperCase(), W / 2, by + 50, { size: 24, color: INK, font: DISPLAY, weight: 800, align: 'center' });
    }
    // a lower third now and then
    if (s.lower > 0) {
      const a = Math.min(1, s.lower * 3);
      g.globalAlpha = a;
      const y = H * 0.7;
      g.fillStyle = 'rgba(8,8,16,0.82)';
      g.fillRect(m, y, W * 0.48, 64);
      g.fillStyle = s.accent;
      g.fillRect(m, y, 8, 64);
      label(g, 'ZERO BUILD DUOS', m + 26, y + 30, { size: 28, color: INK, font: DISPLAY, weight: 800 });
      label(g, 'INVITE ONLY · 2027', m + 26, y + 54, { size: 18, color: DIM });
      g.globalAlpha = 1;
    }
    sheen(g, W, H);
  },
  preview(g, W, H, s) {
    g.clearRect(0, 0, W, H);
    const m = W * 0.035;
    pill(g, 'PVW', m, m, GREEN, { size: 22 });
    label(g, `CAM ${s.pvw} · ${s.pvwName}`, m, H - m - 8, { size: 22 });
    label(g, `NEXT IN ${s.left.toFixed(1)}s`, W - m, H - m - 8, { size: 22, color: GREEN, align: 'right' });
    sheen(g, W, H);
  },
  // 3 x 2 multiview: five cameras and the programme, each with its label, tally and audio
  multiview(g, W, H, s) {
    g.fillStyle = '#05060a';
    g.fillRect(0, 0, W, H);
    label(g, 'MULTIVIEW · PRODUCTION A', 14, 24, { size: 18, color: DIM });
    label(g, timecode(s.t), W - 14, 24, { size: 18, color: INK, align: 'right' });
    for (const tile of s.tiles) {
      const { x, y, w, h, id, name } = tile;
      g.clearRect(x, y, w, h);
      const on = id === 0 || id === s.pgm ? RED : id === s.pvw ? GREEN : null;
      g.strokeStyle = on || 'rgba(255,255,255,0.12)';
      g.lineWidth = on ? 6 : 2;
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.fillRect(x, y + h - 30, w, 30);
      label(g, id === 0 ? 'PGM' : `${id} ${name}`, x + 10, y + h - 9, { size: 17, color: on || INK });
      if (id !== 0) {
        // two audio bars on the right edge of the tile
        for (let k = 0; k < 2; k++) {
          const lv = s.levels[(id * 2 + k) % s.levels.length];
          const bh = (h - 44) * lv;
          g.fillStyle = 'rgba(0,0,0,0.5)';
          g.fillRect(x + w - 22 + k * 9, y + 8, 6, h - 44);
          const gr = g.createLinearGradient(0, y + h - 36, 0, y + 8);
          gr.addColorStop(0, GREEN); gr.addColorStop(0.7, AMBER); gr.addColorStop(1, RED);
          g.fillStyle = gr;
          g.fillRect(x + w - 22 + k * 9, y + h - 36 - bh, 6, bh);
        }
      }
    }
  },
  // camera shading: the picture with its waveform scope and the lens settings
  shading(g, W, H, s) {
    g.fillStyle = '#05060a';
    g.fillRect(0, 0, W, H);
    const pw = Math.round(W * 0.6);
    const ph = Math.round((pw * 9) / 16);
    g.clearRect(12, 40, pw, ph);
    label(g, `CCU · CAM ${s.shade}`, 14, 28, { size: 20, color: INK });
    label(g, 'SHADING', W - 14, 28, { size: 18, color: AMBER, align: 'right' });
    // waveform: luma traces drawn as a dense scatter
    const sx = pw + 26; const sw = W - sx - 14; const sy = 40; const sh = ph;
    g.strokeStyle = FAINT;
    g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = sy + (sh * i) / 4; g.beginPath(); g.moveTo(sx, y); g.lineTo(sx + sw, y); g.stroke(); }
    g.fillStyle = 'rgba(80,255,150,0.5)';
    for (let i = 0; i < 900; i++) {
      const u = (i * 0.618) % 1;
      const band = Math.sin(u * 9 + s.t * 0.7) * 0.18 + Math.sin(u * 23 - s.t) * 0.08;
      const v = 0.25 + band + Math.random() * 0.18 + (u > 0.42 && u < 0.58 ? 0.35 : 0);
      g.fillRect(sx + u * sw, sy + sh * (1 - Math.min(0.98, v)), 1.5, 1.5);
    }
    label(g, 'WFM', sx, sy + sh + 22, { size: 16, color: DIM });
    const rows = [['IRIS', `F${(2.8 + Math.sin(s.t * 0.21) * 0.3).toFixed(1)}`], ['GAIN', '0 dB'], ['SHUTTER', '1/60'], ['WB', '5600K'], ['ND', '1/4']];
    rows.forEach(([k, v], i) => {
      const x = 14 + (i % 5) * ((W - 28) / 5);
      const y = H - 22;
      label(g, k, x, y - 24, { size: 15, color: DIM });
      label(g, v, x, y, { size: 21, color: INK });
    });
    sheen(g, W, H);
  },
  // scopes on the director's desk: where the picture's colours sit (vectorscope) and its brightness (waveform)
  vectorscope(g, W, H, s) {
    g.fillStyle = '#03050a';
    g.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2 + 8, R0 = Math.min(W, H) * 0.4;
    g.strokeStyle = 'rgba(120,160,255,0.35)';
    g.lineWidth = 1.5;
    for (const k of [1, 0.66, 0.33]) { g.beginPath(); g.arc(cx, cy, R0 * k, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(cx - R0, cy); g.lineTo(cx + R0, cy); g.moveTo(cx, cy - R0); g.lineTo(cx, cy + R0); g.stroke();
    // colour targets
    [['R', 1.8, '#ff4a5a'], ['Mg', 1.05, '#ff5ad0'], ['B', 0.2, '#5a8bff'], ['Cy', -1.35, '#3fe6e0'], ['G', -2.1, '#4be07a'], ['Yl', 2.95, '#ffd84a']].forEach(([n, a, c]) => {
      const x = cx + Math.cos(a) * R0 * 0.82, y = cy - Math.sin(a) * R0 * 0.82;
      g.strokeStyle = c; g.strokeRect(x - 7, y - 7, 14, 14);
    });
    // the trace: this shot's colours, leaning toward blue and magenta like the arena, never still
    const lean = [0.2, 0.6, 1.05, 0.35, 0.8, 0.5][(s.pgm || 1) % 6];
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 260; i++) {
      const a = lean + Math.sin(i * 12.9898 + s.t * 0.9) * 0.9 + Math.sin(i * 3.7) * 0.5;
      const r = R0 * (0.08 + 0.5 * Math.abs(Math.sin(i * 78.233 + s.t * 0.37)) * Math.abs(Math.sin(i * 0.61)));
      g.fillStyle = `hsla(${200 + ((i * 37) % 120)}, 90%, 70%, 0.35)`;
      g.fillRect(cx + Math.cos(a) * r, cy - Math.sin(a) * r, 2.4, 2.4);
    }
    g.globalCompositeOperation = 'source-over';
    label(g, 'VECTOR', 10, 22, { size: 15, color: DIM });
    label(g, `CAM ${s.pgm}`, W - 10, 22, { size: 15, color: DIM, align: 'right' });
    sheen(g, W, H);
  },
  waveform(g, W, H, s) {
    g.fillStyle = '#03050a';
    g.fillRect(0, 0, W, H);
    const x0 = 34, y0 = 30, w = W - x0 - 10, h = H - y0 - 14;
    g.strokeStyle = 'rgba(120,160,255,0.28)';
    g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) { const y = y0 + (h * k) / 4; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); label(g, String(100 - k * 25), 6, y + 5, { size: 12, color: DIM }); }
    g.globalCompositeOperation = 'lighter';
    const ph = (s.pgm || 1) * 1.7;
    for (let i = 0; i < w; i += 2) {
      const u = i / w;
      // a dark hall with bright lights: most of the picture low, peaks where the fixtures are
      const base = 0.14 + 0.1 * Math.sin(u * 9 + ph) + 0.06 * Math.sin(u * 31 + s.t * 0.8);
      const peak = Math.pow(Math.abs(Math.sin(u * 13 + ph * 2 + s.t * 0.25)), 9) * 0.7;
      for (let k = 0; k < 5; k++) {
        const v = Math.min(0.98, base + peak * (k / 4) + 0.03 * Math.sin(i * 1.3 + k * 2.1 + s.t * 3));
        g.fillStyle = 'rgba(110,230,170,0.5)';
        g.fillRect(x0 + i, y0 + h * (1 - v), 2, 2);
      }
    }
    g.globalCompositeOperation = 'source-over';
    label(g, 'WAVEFORM', x0, 20, { size: 15, color: DIM });
    sheen(g, W, H);
  },
  router(g, W, H, s) {
    g.fillStyle = '#05060a';
    g.fillRect(0, 0, W, H);
    label(g, 'VIDEO ROUTER', 14, 28, { size: 20 });
    label(g, 'SAMPLE', W - 14, 28, { size: 15, color: DIM, align: 'right' });
    const src = ['CAM 1', 'CAM 2', 'CAM 3', 'CAM 4', 'CAM 5', 'GFX', 'REPLAY', 'STREAM'];
    const dst = ['PGM', 'PVW', 'MV 1', 'MV 2', 'REC A', 'REC B', 'STREAM', 'STAGE'];
    const x0 = 110; const y0 = 70; const cw = (W - x0 - 20) / src.length; const ch = (H - y0 - 20) / dst.length;
    src.forEach((n, i) => label(g, n.replace('CAM ', 'C'), x0 + i * cw + cw / 2, y0 - 10, { size: 14, color: DIM, align: 'center' }));
    dst.forEach((n, j) => {
      label(g, n, 14, y0 + j * ch + ch * 0.65, { size: 15, color: DIM });
      const pick = j === 0 ? s.pgm - 1 : j === 1 ? s.pvw - 1 : j === 6 ? 7 : j === 7 ? s.pgm - 1 : (j * 3 + 1) % 7;
      src.forEach((_, i) => {
        g.fillStyle = i === pick ? (j === 0 ? RED : j === 1 ? GREEN : s.accent) : 'rgba(255,255,255,0.06)';
        g.fillRect(x0 + i * cw + 4, y0 + j * ch + 4, cw - 8, ch - 8);
      });
    });
    sheen(g, W, H);
  },
  // the streaming station: picture thumbnail, health and a chat pane
  stream(g, W, H, s) {
    g.fillStyle = '#06070c';
    g.fillRect(0, 0, W, H);
    const tw = Math.round(W * 0.5); const th = Math.round((tw * 9) / 16);
    g.clearRect(14, 46, tw, th);
    label(g, 'STREAM CONTROL', 14, 30, { size: 20 });
    const live = pill(g, '● LIVE', W - 14, 10, RED, { size: 18, align: 'right' });
    void live;
    const up = s.t + 4021;
    const hh = Math.floor(up / 3600); const mm = Math.floor((up % 3600) / 60); const ss = Math.floor(up % 60);
    label(g, `UP ${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`, W - 140, 30, { size: 17, color: DIM, align: 'right' });
    // bitrate chart
    const cx = tw + 30; const cw = W - cx - 14; const cy = 46; const chh = th * 0.55;
    label(g, 'BITRATE', cx, cy + 14, { size: 14, color: DIM });
    label(g, `${Math.round(s.bitrate[s.bitrate.length - 1])} kbps`, cx + cw, cy + 14, { size: 16, color: INK, align: 'right' });
    g.strokeStyle = s.accent;
    g.lineWidth = 2;
    g.beginPath();
    s.bitrate.forEach((v, i) => { const x = cx + (i / (s.bitrate.length - 1)) * cw; const y = cy + 24 + chh * (1 - (v - 5400) / 900); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
    const stats = [['FPS', '60'], ['DROPPED', '0'], ['HEALTH', 'GOOD']];
    stats.forEach(([k, v], i) => {
      const x = cx + i * (cw / 3);
      label(g, k, x, cy + chh + 58, { size: 13, color: DIM });
      label(g, v, x, cy + chh + 82, { size: 19, color: i === 2 ? GREEN : INK });
    });
    // chat
    const y0 = 46 + th + 22;
    label(g, 'CHAT · SAMPLE', 14, y0, { size: 14, color: DIM });
    s.chat.forEach((line, i) => {
      const y = y0 + 26 + i * 25;
      if (y > H - 8) return;
      label(g, line[0], 14, y, { size: 16, color: line[2] });
      g.font = `400 16px ${MONO}`;
      const off = g.measureText(line[0]).width + 12;
      label(g, line[1], 14 + off, y, { size: 16, color: INK });
    });
    label(g, 'SAMPLE DATA', W - 14, H - 12, { size: 13, color: DIM, align: 'right' });
    sheen(g, W, H);
  },
  // producer: the running order with the current segment and a countdown
  runofshow(g, W, H, s) {
    g.fillStyle = '#06070c';
    g.fillRect(0, 0, W, H);
    label(g, 'RUN OF SHOW', 16, 32, { size: 22 });
    label(g, timecode(s.t).slice(0, 8), W - 16, 32, { size: 22, color: INK, align: 'right' });
    const items = ['Doors', 'Walk-out', 'Team intros', 'Round 1', 'Round 2', 'Halftime show', 'Final', 'Trophy'];
    const cur = s.segment % items.length;
    items.forEach((n, i) => {
      const y = 64 + i * ((H - 120) / items.length);
      const rh = (H - 120) / items.length - 6;
      if (i === cur) {
        g.fillStyle = 'rgba(255,51,72,0.16)';
        g.fillRect(10, y, W - 20, rh);
        g.fillStyle = RED;
        g.fillRect(10, y, 5, rh);
        g.fillStyle = 'rgba(255,51,72,0.5)';
        g.fillRect(16, y + rh - 4, (W - 32) * s.segT, 3);
      }
      label(g, String(i + 1).padStart(2, '0'), 26, y + rh * 0.68, { size: 17, color: i < cur ? FAINT : DIM });
      label(g, n, 68, y + rh * 0.68, { size: 20, color: i < cur ? FAINT : i === cur ? INK : DIM, font: DISPLAY, weight: i === cur ? 700 : 500 });
      label(g, i === cur ? 'ON AIR' : i === cur + 1 ? 'NEXT' : '', W - 20, y + rh * 0.68, { size: 15, color: i === cur ? RED : AMBER, align: 'right' });
    });
    const rem = Math.max(0, s.segLeft);
    label(g, `NEXT: ${items[(cur + 1) % items.length].toUpperCase()} IN ${Math.floor(rem / 60)}:${String(Math.floor(rem % 60)).padStart(2, '0')}`, 16, H - 20, { size: 18, color: AMBER });
    label(g, 'SAMPLE', W - 16, H - 20, { size: 15, color: DIM, align: 'right' });
    sheen(g, W, H);
  },
  // producer: programme and preview side by side with comms keys
  pgmpvw(g, W, H, s) {
    g.fillStyle = '#05060a';
    g.fillRect(0, 0, W, H);
    for (const t of s.tiles) {
      g.clearRect(t.x, t.y, t.w, t.h);
      const pg = t.id === 'pgm';
      g.strokeStyle = pg ? RED : GREEN;
      g.lineWidth = 5;
      g.strokeRect(t.x + 1, t.y + 1, t.w - 2, t.h - 2);
      label(g, `${pg ? 'PGM' : 'PVW'} · CAM ${pg ? s.pgm : s.pvw}`, t.x + 8, t.y + 24, { size: 17, color: pg ? RED : GREEN });
    }
    const keys = ['DIRECTOR', 'CAMS', 'AUDIO', 'STAGE', 'STREAM', 'SECURITY'];
    keys.forEach((k, i) => {
      const w = (W - 28 - 5 * 8) / 6;
      const x = 14 + i * (w + 8); const y = H - 60;
      const talk = s.talk === i;
      rrect(g, x, y, w, 44, 4);
      g.fillStyle = talk ? 'rgba(255,181,71,0.85)' : 'rgba(255,255,255,0.07)';
      g.fill();
      label(g, k, x + w / 2, y + 28, { size: 13, color: talk ? '#0b0b10' : DIM, align: 'center' });
    });
    label(g, 'INTERCOM', 14, H - 72, { size: 13, color: DIM });
    sheen(g, W, H);
  },
  // the laptop: a website being written, line by line, with a blinking cursor
  code(g, W, H, s) {
    g.fillStyle = '#0a0c14';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#11131d';
    g.fillRect(0, 0, W, 26);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(14 + i * 16, 13, 5, 0, 7); g.fill(); });
    label(g, 'arena / index.html', W / 2, 18, { size: 12, color: DIM, align: 'center' });
    const lines = [
      ['<', 'section', ' class=', '"arena"', '>'],
      ['  <', 'canvas', ' id=', '"stage"', '></canvas>'],
      ['  <', 'h1', '>', 'Higher Rank', '</h1>'],
      ['  <', 'a', ' class=', '"btn hot"', '>'],
      ['    Enter the Tournament'],
      ['  </', 'a', '>'],
      ['</', 'section', '>'],
      [''],
      ['<', 'script', ' type=', '"module"', '>'],
      ['  ', 'import', ' { buildArena } ', 'from', ' "./arena.js"'],
      ['  ', 'const', ' arena = buildArena({ crowd: ', '20000', ' })'],
      ['  arena.', 'ignite', '()'],
      ['</', 'script', '>'],
    ];
    const cols = [DIM, '#ff7ab6', '#8cc6ff', AMBER, DIM];
    const shown = s.typed;
    let n = 0;
    lines.forEach((parts, i) => {
      const y = 50 + i * 19;
      if (y > H - 8) return;
      label(g, String(i + 1).padStart(2, ' '), 8, y, { size: 12, color: FAINT });
      let x = 34;
      for (let p = 0; p < parts.length; p++) {
        const txt = parts[p];
        const take = Math.max(0, Math.min(txt.length, shown - n));
        n += txt.length;
        if (!take) continue;
        const part = txt.slice(0, take);
        label(g, part, x, y, { size: 13, color: cols[p % cols.length] });
        g.font = `500 13px ${MONO}`;
        x += g.measureText(part).width;
        if (take < txt.length || (n >= shown && p === parts.length - 1)) {
          if (Math.floor(s.t * 2) % 2 === 0) { g.fillStyle = INK; g.fillRect(x + 1, y - 11, 7, 14); }
        }
      }
    });
  },
};

// ---------- screens ----------

const SCREEN_BLACK = new THREE.MeshBasicMaterial({ color: 0x020203 });

// A screen: an optional set of live-picture tiles under a drawn overlay. `tiles` are in overlay
// pixels; their camera is chosen each frame by the station code (tile.feed = a texture).
// dom: the overlay canvas is shown by the browser itself, placed over the 3D screen with a CSS 3D
// transform (see main.js), so its text stays sharp whatever resolution the 3D scene is drawn at.
export function buildScreen({ w, h, px = 1024, draw, tiles = [], every = 0.2, brightness = 0.85, dom = false }) {
  const group = new THREE.Group();
  const ph = Math.round((px * h) / w);
  const c = canvas(px, ph);
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8; // screens are seen at an angle: keep their text crisp
  const tileMeshes = tiles.map((t) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(brightness * 0.8), toneMapped: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry((t.w / px) * w, (t.h / ph) * h), mat);
    m.position.set(((t.x + t.w / 2) / px - 0.5) * w, (0.5 - (t.y + t.h / 2) / ph) * h, 0.0005);
    group.add(m);
    return { ...t, mesh: m };
  });
  // the screen's own black (seen wherever neither a tile nor the overlay draws)
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), SCREEN_BLACK);
  group.add(back);
  const over = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: dom ? null : tex, transparent: true, color: new THREE.Color().setScalar(brightness), toneMapped: false, depthWrite: false }));
  over.position.z = 0.001;
  over.renderOrder = 2;
  over.visible = !dom; // in dom mode it only marks where the canvas goes
  group.add(over);
  let due = Math.random() * every;
  let power = 1;
  return {
    group,
    tiles: tileMeshes,
    canvas: c,
    over,
    element: dom ? c : null,
    worldW: w,
    // redraw the overlay when due; power 0..1 dims the whole screen (arrival, flicker)
    update(t, state, dt = 1 / 60, force = false, canDraw = true) {
      due -= dt;
      let drew = false;
      if (force || (due <= 0 && canDraw)) {
        due = every;
        draw(g, px, ph, state);
        if (!dom) tex.needsUpdate = true;
        drew = true;
      }
      for (const tm of tileMeshes) {
        const feed = tm.feed;
        if (feed && tm.mesh.material.map !== feed) { tm.mesh.material.map = feed; tm.mesh.material.needsUpdate = true; }
      }
      if (dom) c.style.opacity = String(power);
      else over.material.color.setScalar(brightness * power);
      for (const tm of tileMeshes) tm.mesh.material.color.setScalar(brightness * 0.8 * power);
      return drew;
    },
    setPower(p) { power = p; },
  };
}

export const sample = {
  walker,
  // chat lines: generic handles and reactions (no real people)
  chatPool: [
    ['viewer_2187', 'lets goooo'], ['zb_fan', 'that halo screen is clean'], ['duo_watch', 'who drops first?'],
    ['mod', 'welcome in, be kind in chat'], ['viewer_0442', 'production is crazy'], ['nightshift', 'GG already'],
    ['arena_cam', 'camera 4 swing was nice'], ['viewer_9021', 'invite only??'], ['zbq', 'W stream'],
    ['viewer_3310', 'audio is perfect'], ['lowping', 'that walkout tho'], ['viewer_7765', 'hype'],
  ],
  chatColors: ['#8cc6ff', '#ff7ab6', '#ffb547', '#21e07a', '#c9a0ff'],
};
