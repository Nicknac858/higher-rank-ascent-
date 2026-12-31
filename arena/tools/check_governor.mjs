// The frame-rate governor and the device levels, on simulated screens and graphics cards.
// usage: node tools/check_governor.mjs
import { Governor, STEPS, plan, floorStep } from '../src/quality.js';
import { judge } from '../src/pace.js';
let ok = true;
const check = (name, cond, detail = '') => { ok = ok && !!cond; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` ${detail}`}`); };

// a screen that shows a frame only on its refresh, and a card whose cost follows the pixel count
function run({ hz, cost, seconds = 60, start = 0, last, target = 18.5, from = 0, gov = null, net = null }) {
  gov ??= new Governor(() => {}, target, start, last);
  const state = { eased: 0, rest: 0 };
  if (net) { gov.ease = () => { state.eased = t; }; gov.rest = () => { state.rest = t; }; }
  const tick = 1000 / hz;
  let t = from, sum = 0, n = 0;
  const seen = [];
  while (t < from + seconds * 1000) {
    if (state.rest) break;
    const c = cost(STEPS[gov.step].res, t, state.eased);
    const dt = Math.max(1, Math.ceil(c / tick - 1e-6)) * tick;
    t += dt;
    gov.sample(dt, t);
    if (!seen.length || seen.at(-1)[1] !== gov.step) seen.push([Math.round(t), gov.step]);
    if (t > from + seconds * 500) { sum += dt; n++; }
  }
  return { gov, fps: (1000 * n) / sum, step: gov.step, seen, end: t, ...state };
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
r = run({ hz: 60, cost: px(60), target: 27 });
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

// the names cards go by: old ones and built-in graphics must never get the version meant for gaming PCs
const D = ' Direct3D11 vs_5_0 ps_5_0, D3D11)';
const NAMES = {
  old: ['Intel, Intel(R) HD Graphics 4000 (0x0166)', 'Intel, Intel(R) HD Graphics (0x0102)', 'Intel, Intel(R) HD Graphics Family (0x0A16)', 'Intel, Intel(R) HD Graphics 4600', 'Intel, Mobile Intel(R) 4 Series Express Chipset Family', 'AMD, AMD Radeon(TM) R5 Graphics (0x9874)', 'AMD, AMD Radeon R4 Graphics', 'AMD, AMD Radeon HD 6450', 'AMD, AMD Radeon(TM) HD 8510G', 'NVIDIA, NVIDIA GeForce GT 710', 'NVIDIA, NVIDIA GeForce GT 630M', 'NVIDIA, NVIDIA GeForce 210', 'NVIDIA, NVIDIA GeForce 9500 GT', 'NVIDIA, NVIDIA Quadro K600'],
  light: ['Intel, Intel(R) HD Graphics 530 (0x1912)', 'Intel, Intel(R) HD Graphics 620', 'Intel, Intel(R) UHD Graphics 630', 'Intel, Intel(R) Iris(R) Xe Graphics (0x9A49)', 'AMD, AMD Radeon(TM) Graphics (0x1638)', 'AMD, AMD Radeon(TM) Vega 8 Graphics (0x15D8)', 'AMD, AMD Radeon(TM) RX Vega 10 Graphics', 'AMD, AMD Radeon Vega 3 Graphics', 'AMD, AMD Radeon(TM) 780M (0x15BF)', 'AMD, AMD Radeon 680M (0x1681)', 'AMD, AMD Radeon(TM) 890M Graphics', 'AMD, AMD Radeon R7 Graphics', 'AMD, AMD Radeon Graphics'],
  full: ['NVIDIA, NVIDIA GeForce GTX 1050', 'NVIDIA, NVIDIA GeForce GTX 750 Ti', 'NVIDIA, NVIDIA GeForce MX250', 'NVIDIA, NVIDIA GeForce RTX 3060', 'NVIDIA, NVIDIA GeForce GT 1030', 'AMD, AMD Radeon RX 580', 'AMD, AMD Radeon RX 6600', 'AMD, AMD Radeon RX Vega 56', 'AMD, Radeon RX Vega 64', 'AMD, AMD Radeon RX 5500M', 'AMD, AMD Radeon RX 6600M', 'AMD, AMD Radeon R9 390', 'AMD, AMD Radeon R7 370', 'Intel, Intel(R) Arc(TM) A750 Graphics', 'NVIDIA, NVIDIA Quadro RTX 4000', 'NVIDIA, NVIDIA Quadro P600', 'Apple, ANGLE Metal Renderer: Apple M1, Unspecified'],
  ultra: ['NVIDIA, NVIDIA GeForce RTX 4080', 'AMD, AMD Radeon RX 7900 XTX', 'NVIDIA, NVIDIA GeForce RTX 3080', 'AMD, AMD Radeon RX 6800 XT', 'NVIDIA, NVIDIA GeForce RTX 5070 Ti', 'Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified'],
};
for (const [want, list] of Object.entries(NAMES)) {
  const wrong = list.filter((g) => { const p = pc(`ANGLE (${g}${D}`, 1920, 950, 1); return (p.old ? 'old' : p.light ? 'light' : p.ultra ? 'ultra' : 'full') !== want; });
  check(`${list.length} cards that should get the ${want} version do`, !wrong.length, wrong.join(' | '));
}

// the test before the page shows, then the governor: every speed of machine ends up smooth or on the still
const cut = (res) => 0.12 + 0.88 * res * res;
const rows = [];
for (const light of [false, true]) for (const full of [2, 5, 8, 12, 16, 20, 25, 30, 40, 55, 75, 100, 140, 200, 300, 500, 800]) {
  const dpr = light ? 1 : 1.5, floor = floorStep(dpr, false), startStep = 0, lastStep = Math.min(floor, light ? 4 : 3), target = light ? 27 : 18.5;
  const v = judge({ ms: full, at: startStep, startStep, lastStep, light, floor });
  if (v.rest) { rows.push([light, full, 'still at once', 0]); continue; }
  const gov = new Governor(() => {}, target, v.step, v.ease ? floor : lastStep, { rest: () => {}, floor });
  if (v.ease) gov.eased = true;
  const o = run({ hz: 60, seconds: 40, gov, net: true, cost: (res, t, less) => full * cut(res) * (v.ease || less ? 0.78 : 1) });
  rows.push([light, full, o.rest ? 'still' : `step ${o.step}${gov.eased ? ' eased' : ''}`, o.rest ? 0 : o.fps, o.rest, dpr * STEPS[o.step].res]);
}
const slow = rows.filter((x) => x[2].startsWith('step') && x[3] < 25);
check('no machine, however slow, is left on a slide show', !slow.length, JSON.stringify(slow));
check('and none is shown a blurred arena', rows.every((x) => !x[2].startsWith('step') || x[5] >= 0.7), JSON.stringify(rows.filter((x) => x[5] < 0.7)));
check('a machine that is quick enough loses nothing', rows.filter((x) => x[1] <= 16).every((x) => x[2] === 'step 0' && x[3] > 59), JSON.stringify(rows.filter((x) => x[1] <= 16)));
check('a hopeless one gets the still before the page shows', rows.filter((x) => x[1] >= 300).every((x) => x[2] === 'still at once'), JSON.stringify(rows.filter((x) => x[1] >= 300)));
if (process.argv.includes('-v')) rows.forEach((x) => console.log(x[0] ? 'light' : 'full ', String(x[1]).padStart(4), 'ms at full ->', x[2].padEnd(14), x[3] ? `${x[3].toFixed(0)} fps, sharpness ${x[5].toFixed(2)}` : '', x[4] ? `after ${(x[4] / 1000).toFixed(1)} s` : ''));
// an app hogging the machine for a moment must not cost anyone the live arena
r = run({ hz: 60, net: true, cost: (res, t) => (t > 9000 && t < 9500 ? 160 : 9 * res * res) });
check('half a second of trouble changes nothing', !r.rest && !r.eased && r.step === 0, JSON.stringify([r.rest, r.eased, r.seen]));
r = run({ hz: 60, net: true, cost: (res, t) => (t > 9000 ? 120 : 9 * res * res) });
check('a machine that breaks down for good is on the still within ten seconds', r.rest > 9000 && r.rest < 19000, `${r.rest}`);
process.exit(ok ? 0 : 1);
