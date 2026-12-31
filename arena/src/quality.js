// Device tiers and a frame-time governor that trades resolution for smoothness.

const TIERS = {
  // ultra: the strongest cards. Native 4K, finer mirrors, a fuller house.
  4: { tier: 4, dpr: 2, msaa: 4, refl: 0.7, crowd: 26000, dust: 520, spots: 16, washes: 12, realSpots: 3, trussSegs: 128 },
  3: { tier: 3, dpr: 1.5, msaa: 4, refl: 0.5, crowd: 20000, dust: 380, spots: 16, washes: 12, realSpots: 3, trussSegs: 96 },
  2: { tier: 2, dpr: 1.25, msaa: 4, refl: 0.42, crowd: 14000, dust: 300, spots: 16, washes: 8, realSpots: 2, trussSegs: 80 },
  1: { tier: 1, dpr: 1.0, msaa: 0, refl: 0.32, crowd: 7000, dust: 180, spots: 12, washes: 0, realSpots: 1, trussSegs: 64 },
};

export function probeGPU() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return { webgl2: false, renderer: '' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl2: true, renderer: String(renderer || '') };
  } catch (e) {
    return { webgl2: false, renderer: '' };
  }
}

// Built-in laptop/desktop graphics (measured on an Intel HD 530).
const BUILT_IN = /intel|iris|uhd graphics|hd graphics|radeon\(tm\) graphics|radeon vega|mali|powervr/i;
// Cards that hold 60+ fps at 4K with everything on. A browser that hides the card's name gets the full
// version and climbs from there.
const ULTRA = /rtx\s*(2080|30[789]0|40[6789]0|50[6789]0)|rx\s*(6[789]\d0|7[6789]00|90\d0)|arc\S*\s*b[57]\d0|apple m\d+ (pro|max|ultra)|apple m[4-9]/i;
// This year's and the last few years' top phones.
const NEW_PHONE = /adreno\D*(7[3-9]\d|8\d\d)|immortalis|mali-g(71[05]|72\d|9\d\d)|xclipse\s*9[2-9]\d/i;

// Resolution steps: share of the device's best, and of its mirrors. Lowest last.
export const STEPS = [
  { res: 1.0, refl: 1.0 },
  { res: 0.86, refl: 0.85 },
  { res: 0.74, refl: 0.7 },
  { res: 0.62, refl: 0.55 },
  { res: 0.52, refl: 0.45 },
  { res: 0.42, refl: 0.4 },
];

// What this device may reach (dpr), and the step it starts on. From there the governor works by what it
// measures: down when 60 fps slips, up when there is room.
export function plan({ gpu = '', mobile, dev, w, h, tier = 0 }) {
  const css = Math.max(1, w * h);
  const light = !mobile && BUILT_IN.test(gpu) && !/arc/i.test(gpu);
  const ultra = tier ? tier === 4 : !mobile && !light && ULTRA.test(gpu);
  let dpr, first;
  if (mobile) {
    const strong = NEW_PHONE.test(gpu), apple = /apple/i.test(gpu);
    dpr = Math.min(dev, strong || apple ? 2.5 : 2);
    first = strong ? 2.5 : apple ? 2.2 : 1.75;
  } else {
    // Native up to a little over 4K. Below that a desktop renders above native where the budget allows, so
    // fine lines (truss lacing, LED strips, rails) stay crisp.
    const t = tier || (ultra ? 4 : 3);
    const want = t >= 3 ? Math.min(2, Math.max(dev, 1.5)) : t === 2 ? Math.min(1.5, Math.max(dev, 1.25)) : 1;
    const start = ultra ? 9.5e6 : t === 3 ? 5.2e6 : 3.4e6;
    const native = t >= 3 ? 9.5e6 : start;
    dpr = Math.max(1, Math.min(want, Math.max(Math.min(dev, Math.sqrt(native / css)), Math.sqrt((ultra ? 8.3e6 : start) / css))));
    first = Math.sqrt(start / css);
  }
  let startStep = STEPS.findIndex((s) => dpr * s.res <= first + 1e-3);
  if (startStep < 0) startStep = STEPS.length - 1;
  startStep = Math.min(startStep, 3);
  // never softer than it had to be before the ceiling went up
  const least = 0.5 * Math.min(dpr, first);
  let lastStep = STEPS.length - 1;
  while (lastStep > startStep && dpr * STEPS[lastStep].res < least) lastStep--;
  return { dpr, startStep, lastStep, light, ultra };
}

export function detectQuality(params) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const mobile = coarse && small;
  const gpu = probeGPU();
  if (!gpu.webgl2) return { ok: false, mobile, reason: 'no-webgl2' };
  const software = /swiftshader|llvmpipe|software|basic render|softpipe/i.test(gpu.renderer);
  const forced = params.get('q');
  const force = { low: 1, mid: 2, high: 3, film: 3, ultra: 4 }[forced] || 0;
  const dev = window.devicePixelRatio || 1;
  const p = plan({ gpu: gpu.renderer, mobile, dev, w: innerWidth, h: innerHeight, tier: mobile ? 0 : force });
  const tier = force || (mobile ? 2 : p.ultra ? 4 : 3);
  // targetMs: the governor steps in when frames take longer than this. 18.5 keeps a steady 60.
  const q = { ...TIERS[tier], mobile, software, gpu: gpu.renderer, ok: true, profile: 'full', ultra: p.ultra, startStep: p.startStep, lastStep: p.lastStep, smaa: false, cheap: false, reflEvery: 1, reflHide: false, bloomScale: 1, targetMs: 18.5 };
  // built-in graphics: keep native resolution and cut the costly effects instead; MSAA and the full
  // reflection were the big ones
  if ((p.light && !forced) || forced === 'light') {
    Object.assign(q, { tier: 2, profile: 'light', ultra: false, startStep: 0, lastStep: 4, msaa: 0, smaa: true, cheap: true, refl: 0.3, reflEvery: 2, reflHide: true, bloomScale: 0.5, washes: 0, crowd: 14000, dust: 260, realSpots: 2, targetMs: 36 });
  }
  // smooth edges built up over several frames (temporal.js): every PC. Phones have the pixels and multisampling
  q.taa = !mobile && forced !== 'film' && params.get('taa') !== '0';
  // film: offline video renders, no frame budget
  if (forced === 'film') {
    Object.assign(q, { profile: 'film', crowd: 40000, dust: 520, msaa: 4, refl: 0.8, spots: 16, washes: 12, realSpots: 4, trussSegs: 128 });
    return q;
  }
  if (mobile) {
    q.dpr = p.dpr;
    q.refl = 0.36 * Math.min(1, 1.75 / p.dpr); // the mirrors keep the size they had
    q.crowd = Math.min(q.crowd, 10000);
    q.dust = Math.min(q.dust, 240);
    q.msaa = 4;
  } else if (q.profile === 'light') {
    // native resolution (up to ~1080p worth of pixels on hi-dpi screens)
    const css = Math.max(1, innerWidth * innerHeight);
    q.dpr = Math.max(1, Math.min(dev, Math.sqrt(2.2e6 / css)));
  } else {
    q.dpr = p.dpr;
    q.msaa = q.dpr >= 1.45 ? 2 : q.msaa;
  }
  return q;
}

// Holds a steady frame rate by trading resolution. It learns the screen's own refresh rate, because on a
// 60 Hz screen a frame never arrives in under 16.7 ms however strong the card: keeping up with the screen
// is as fast as it can look, and counts as room to try the next step up.
export class Governor {
  constructor(onChange, targetMs = 18.5, startStep = 0, lastStep = STEPS.length - 1) {
    this.onChange = onChange;
    this.slowMs = targetMs;
    this.lastStep = lastStep;
    this.step = Math.min(startStep, lastStep);
    this.ema = 16.7;
    this.refresh = 16.7;
    this.recent = [];
    this.slow = 0;
    this.fastSince = 0;
    this.last = 0;
    this.lastUp = -1e9;
    this.frames = 0;
    this.start = 0;
    this.capStep = 0;
    this.capUntil = 0;
    this.capFor = 30000;
    this.chain = null; // where a run of steps down began, and how slow it was there
    this.holdUntil = 0;
  }
  get current() { return STEPS[this.step]; }
  get fastMs() { return Math.max(this.refresh * 1.06, this.slowMs * (this.slowMs > 30 ? 0.75 : 0.65)); }
  set(step, nowMs) {
    this.step = step;
    this.last = nowMs;
    this.slow = 0;
    this.fastSince = 0;
    this.onChange(STEPS[this.step]);
  }
  sample(dtMs, nowMs) {
    if (dtMs <= 0) return;
    if (!this.start) this.start = nowMs;
    // warm-up: first frames include shader compiles and uploads, not real cost
    if (nowMs - this.start < 2200) return;
    // the quickest frames of the last forty show the screen's refresh
    this.recent.push(dtMs);
    if (this.recent.length >= 40) {
      this.refresh = Math.max(4, Math.min(this.refresh, this.recent.sort((a, b) => a - b)[6]));
      this.recent.length = 0;
    }
    // the loop pauses while the tab is hidden, so long frames here are real: count them, but
    // one-off stalls (another app, a screenshot, GC) shouldn't read as a slow device
    const d = Math.min(dtMs, this.slowMs * 3);
    this.frames++;
    const k = this.frames < 20 ? 0.25 : 0.07;
    this.ema = this.ema * (1 - k) + d * k;
    if (this.frames < 6) return;
    if (this.ema > this.slowMs) {
      this.slow += Math.min(3, Math.max(1, Math.round(d / 16.7)));
      this.fastSince = 0;
    } else {
      this.slow = 0;
      if (this.ema < this.fastMs) { if (!this.fastSince) this.fastSince = nowMs; } else this.fastSince = 0;
    }
    if (nowMs - this.last < 1500) return;
    if (this.slow > 45 && nowMs > this.holdUntil) {
      // two steps down and no faster: something else sets the pace (a battery saver's 30 fps, the
      // processor). Give the sharpness back and leave it for a minute.
      if (this.chain && this.chain.n >= 2 && this.ema > this.chain.ema * 0.92) {
        this.holdUntil = nowMs + 60000;
        this.set(this.chain.step, nowMs);
        this.chain = null;
        return;
      }
      if (this.step >= this.lastStep) return;
      // too heavy soon after stepping up: hold below it, longer each time it happens
      if (nowMs - this.lastUp < 6000) {
        this.capStep = this.step + 1;
        this.capUntil = nowMs + this.capFor;
        this.capFor = Math.min(480000, this.capFor * 2);
      }
      this.chain ??= { step: this.step, ema: this.ema, n: 0 };
      this.chain.n++;
      this.set(Math.min(this.lastStep, this.step + (this.ema > this.slowMs * 2.8 ? 2 : 1)), nowMs);
    } else if (this.fastSince && nowMs - this.fastSince > 1500) {
      this.chain = null;
      const floor = nowMs < this.capUntil ? this.capStep : 0;
      if (this.step - 1 >= floor) {
        this.lastUp = nowMs;
        this.set(this.step - 1, nowMs);
      }
    }
  }
}
