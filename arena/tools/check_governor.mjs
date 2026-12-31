// The frame-rate governor and the device levels, on simulated screens and graphics cards.
// usage: node tools/check_governor.mjs
import { Governor, STEPS, plan } from '../src/quality.js';
let ok = true;
const check = (name, cond, detail = '') => { ok = ok && !!cond; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` ${detail}`}`); };

// a screen that shows a frame only on its refresh, and a card whose cost follows the pixel count
function run({ hz, cost, seconds = 60, start = 0, last, target = 18.5, from = 0, gov = null }) {
  gov ??= new Governor(() => {}, target, start, last);
  const tick = 1000 / hz;
  let t = from, sum = 0, n = 0;
  const seen = [];
  while (t < from + seconds * 1000) {
    const c = cost(STEPS[gov.step].res, t);
    const dt = Math.max(1, Math.ceil(c / tick - 1e-6)) * tick;
    t += dt;
    gov.sample(dt, t);
    if (!seen.length || seen.at(-1)[1] !== gov.step) seen.push([Math.round(t), gov.step]);
    if (t > from + seconds * 500) { sum += dt; n++; }
  }
  return { gov, fps: (1000 * n) / sum, step: gov.step, seen, end: t };
}
const px = (full, fixed = 0) => (res) => fixed + full * res * res; // ms at full resolution

let r = run({ hz: 60, cost: px(9) });
check('strong card at 60 Hz: full sharpness, 60 fps', r.step === 0 && r.fps > 59, JSON.stringify(r.seen));
r = run({ hz: 60, cost: px(20) });
check('card that needs 20 ms at 60 Hz settles at a steady 60 fps', r.fps > 57 && r.step >= 1, `${r.fps} ${JSON.stringify(r.seen)}`);
r = run({ hz: 60, cost: px(9), start: 2 });
check('starting low on a 60 Hz screen, sharpness is earned back (v4 never climbed at 60 Hz)', r.step === 0 && r.fps > 59, JSON.stringify(r.seen));
r = run({ hz: 120, cost: px(7) });
check('120 Hz phone or monitor: full sharpness at 120 fps', r.step === 0 && r.fps > 115, `${r.fps}`);
r = run({ hz: 144, cost: px(13.5) });
check('144 Hz screen, card that manages 13.5 ms: stays sharp, over 60 fps', r.step === 0 && r.fps >= 60, `${r.fps} ${r.step}`);
r = run({ hz: 60, cost: (res, t) => (t > 10000 && t < 16000 ? 30 : 9 * res * res), seconds: 60 });
check('a busy spell of 6 s is recovered from', r.step === 0, JSON.stringify(r.seen));
r = run({ hz: 60, cost: () => 33.3, seconds: 14 });
check('a phone held at 30 fps by its battery saver keeps its sharpness', r.step === 0, JSON.stringify(r.seen));
r = run({ hz: 60, cost: px(17.6), seconds: 240 });
check('on the edge it does not flicker between levels', r.seen.length < 14, `${r.seen.length} ${JSON.stringify(r.seen)}`);
r = run({ hz: 60, cost: px(60), target: 36 });
check('built-in graphics still aim for about 30 fps', r.fps >= 28, `${r.fps}`);

// device levels
const pc = (gpu, w, h, dpr) => plan({ gpu, mobile: false, dev: dpr, w, h });
const share = (q, dpr) => q.dpr / dpr;
let q = pc('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11)', 2560, 1440, 1.5);
check('RTX 4070, 4K at 150%: ultra, starts at native 4K', q.ultra && q.startStep === 0 && share(q, 1.5) > 0.999, JSON.stringify(q));
q = pc('ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Direct3D11 vs_5_0 ps_5_0, D3D11)', 2560, 1440, 1.5);
check('GTX 1660, 4K at 150%: starts where v4 did, may climb to native', !q.ultra && share(q, 1.5) > 0.999 && (q.dpr * STEPS[q.startStep].res) ** 2 * 2560 * 1440 <= 5.2e6, JSON.stringify(q));
q = pc('NVIDIA GeForce GTX 980, or similar', 1920, 1080, 1);
check('Firefox hides the card: not ultra, 1.5x supersampled at 1080p as before', !q.ultra && q.dpr === 1.5 && q.startStep === 0, JSON.stringify(q));
check('Radeon RX 7800 XT and RX 9070 are ultra', pc('ANGLE (AMD, AMD Radeon RX 7800 XT Direct3D11)', 1920, 1080, 1).ultra && pc('ANGLE (AMD, AMD Radeon RX 9070 Direct3D11)', 1920, 1080, 1).ultra);
check('Apple M3 Max is ultra', pc('ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)', 1728, 1117, 2).ultra);
check('RTX 3050, RX 580 and Intel HD 530 are not', !['NVIDIA GeForce RTX 3050 Direct3D11', 'AMD Radeon RX 580 Direct3D11', 'Intel(R) HD Graphics 530 Direct3D11'].some((g) => pc(g, 1920, 1080, 1).ultra));
q = pc('ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11)', 1920, 1080, 1);
check('built-in graphics keep the light version', q.light && !q.ultra, JSON.stringify(q));
const ph = (gpu, dpr, w = 390, h = 844) => plan({ gpu, mobile: true, dev: dpr, w, h });
q = ph('Adreno (TM) 740', 3, 412, 915);
check('Galaxy S23 Ultra class: over 80% of full sharpness from the start', share(q, 3) > 0.8 && q.startStep === 0, JSON.stringify(q));
q = ph('Apple GPU', 3);
check('iPhone: may reach over 80%, starts a little lower', share(q, 3) > 0.8 && q.startStep === 1, JSON.stringify(q));
q = ph('Adreno (TM) 618', 2.75);
check('older phone starts no heavier than v4 did', q.dpr * STEPS[q.startStep].res <= 1.76, JSON.stringify(q));
process.exit(ok ? 0 : 1);
