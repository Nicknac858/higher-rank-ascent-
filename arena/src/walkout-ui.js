// Walkout intro on the page: the pre-rendered video (PC or phone cut) starts by itself, without sound.
// It covers the tunnel while the 3D gets ready; once you are out on the floor the live arena takes over on the
// same camera path, mid-stride, so the walk ends at the real trophy and the real crowd. If the 3D is not ready
// (or the device is on the light profile) the video simply plays on and cross-fades on its last second. No button: "Skip intro" or Esc leaves early. The head script decides whether it runs
// (adds html.wo). Events to main.js: 'hr-walkout' with detail 'pause' | 'resume' | 'done'.
import pcAv1 from './walkout/walkout-pc.av1.mp4?url';
import pcHevc from './walkout/walkout-pc.hevc.mp4?url';
import pcH264 from './walkout/walkout-pc.mp4?url';
import pcSmall from './walkout/walkout-pc.720.mp4?url';
import phoneAv1 from './walkout/walkout-phone.av1.mp4?url';
import phoneHevc from './walkout/walkout-phone.hevc.mp4?url';
import phoneH264 from './walkout/walkout-phone.mp4?url';

// The same walk in three codecs. The first two run at 60 frames a second and are a fraction of the size, but only
// help where a chip plays them: in software they would fight the 3D for the processor. The last plays anywhere.
const CUTS = {
  pc: { width: 1920, height: 1080, any: pcH264, small: pcSmall, best: [[pcAv1, 'av01.0.09M.10'], [pcHevc, 'hvc1.2.4.L123.B0']] },
  phone: { width: 1080, height: 2340, any: phoneH264, best: [[phoneAv1, 'av01.0.12M.10'], [phoneHevc, 'hvc1.2.4.L150.B0']] },
};
async function pick({ width, height, any, small, best }) {
  const ask = async () => {
    for (const [url, codec] of best) {
      const contentType = `video/mp4; codecs="${codec}"`;
      const can = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType, width, height, bitrate: 4e6, framerate: 60 } });
      if (can.supported && can.smooth && can.powerEfficient) return url;
    }
    // no chip for the plain one either: the processor has to draw every frame, so give it fewer dots
    if (small) {
      const plain = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: 'video/mp4; codecs="avc1.640028"', width, height, bitrate: 7e6, framerate: 30 } });
      if (!plain.smooth || !plain.powerEfficient) return small;
    }
    return any;
  };
  // no answer, or a slow one: the version that plays anywhere
  return Promise.race([ask().catch(() => any), new Promise((r) => setTimeout(r, 400, any))]);
}

const RESUME_AT = 8.4; // seconds into the video: the arena starts drawing again underneath
const LIVE_FROM = 3.8; // clear of the tunnel: from here the live camera can take over
const FADE_AT = 9.3; // cross-fade to the live site (video is 10.2 s and lands on the opening view)

const run = { started: false, state: 'done', rolling: null, over: null, strained: 0 };
// for main.js, which arrives later: where the opening stands, and when it is safe to start heavy work
export const walkoutState = () => run.state;
// The film is moving and has a couple of seconds in hand (or there is no film)
export const filmRolling = () => run.rolling || Promise.resolve();
export const filmOver = () => run.over || Promise.resolve();
// The film is dropping frames: whoever is building the arena behind it waits a moment (not for ever)
export async function filmSteady() {
  for (let i = 0; i < 12 && run.state === 'playing' && performance.now() - run.strained < 600; i++) await new Promise((r) => setTimeout(r, 100));
}

export function initWalkout() {
  if (run.started) return run.state !== 'done';
  run.started = true;
  const html = document.documentElement;
  const layer = document.getElementById('walkout');
  if (!html.classList.contains('wo') || !layer) {
    layer?.remove();
    return false;
  }
  const video = layer.querySelector('.wo-video');
  const skip = layer.querySelector('.wo-skip');
  const behind = [document.querySelector('main'), document.querySelector('.nav')];
  behind.forEach((el) => { if (el) el.inert = true; });
  const emit = (phase) => document.dispatchEvent(new CustomEvent('hr-walkout', { detail: phase }));

  const portrait = innerHeight / innerWidth > 1.25;

  let state = 'idle', rolled = null, ended = null;
  run.rolling = new Promise((r) => { rolled = r; setTimeout(r, 5000); });
  run.over = new Promise((r) => { ended = r; });
  const now = (s) => { state = run.state = s; if (s !== 'playing') { rolled(); ended(); } };
  function finish(fast) {
    if (state === 'done' || state === 'out') return;
    now('out');
    clearInterval(watchdog);
    try { sessionStorage.setItem('hr-walked', '1'); } catch (e) { /* ignore */ }
    emit('resume');
    html.classList.add('wo-in', 'wo-out');
    html.classList.remove('wo-hold');
    layer.style.transitionDuration = fast ? '0.45s' : '0.9s';
    behind.forEach((el) => { if (el) el.inert = false; });
    if (!html.classList.contains('gl-ready') && !html.classList.contains('no-gl')) html.classList.add('waiting'); // the arena is still being built: its still until then
    setTimeout(() => {
      now('done');
      html.classList.remove('wo', 'wo-playing', 'wo-out');
      video.pause();
      video.removeAttribute('src');
      video.load();
      layer.remove();
      emit('done');
      setTimeout(() => html.classList.remove('wo-in'), 1600);
    }, fast ? 480 : 950);
  }

  // the live arena picks the walk up at the second the video has reached
  function handOver() {
    now('live');
    const c0 = video.currentTime, t0 = performance.now();
    const over = () => finish(true);
    skipped = () => emit({ at: () => 1e9, over });
    // the video lets go once live frames are really on screen, however long the first of them takes
    const shown = () => html.classList.add('wo-live');
    emit({ at: () => c0 + (performance.now() - t0) / 1000, over, shown });
    setTimeout(shown, 1500);
    // the rest of the film isn't needed: stop it, and stop downloading it
    setTimeout(() => { if (state !== 'live') return; video.pause(); video.removeAttribute('src'); video.load(); }, 900);
  }
  let skipped = null;
  const leave = () => (state === 'live' ? skipped() : finish(true));

  // start straight away: muted video is allowed to play by itself everywhere
  now('playing');
  html.classList.add('wo-playing');
  emit('pause');
  video.muted = true;
  // A slow connection shouldn't hold anyone at the door, or halfway down the tunnel. Watch the picture
  // itself: if it has not moved for a while, go on to the site. Time while the page is hidden or too busy
  // to run this doesn't count against the video.
  let at = 0, still = 0, seen = performance.now(), live = 0, choppy = 0;
  const drops = [];
  const watchdog = setInterval(() => {
    const t = performance.now(), dt = Math.min(500, t - seen);
    seen = t;
    if (document.hidden) return;
    if (state === 'live') { live += dt; if (live > 12000) finish(true); return; } // the 3D stopped mid-walk
    if (state !== 'playing') return;
    // frames thrown away over the last second and a half
    const f = video.getVideoPlaybackQuality?.();
    if (f && video.currentTime > 0.5) {
      drops.push([f.totalVideoFrames, f.droppedVideoFrames]);
      if (drops.length > 6) drops.shift();
      const [n0, d0] = drops[0], n = f.totalVideoFrames - n0, d = f.droppedVideoFrames - d0;
      if (drops.length === 6 && n > 15 && d / n > 0.4) { run.strained = t; choppy += dt; } else choppy = Math.max(0, choppy - dt);
      if (choppy > 3000 && video.currentTime < 7) { finish(true); return; } // it is not going to get better: straight in
    }
    if (video.currentTime !== at) { at = video.currentTime; still = 0; return; }
    still += dt;
    if (still > (at === 0 ? 6000 : 2500)) finish(true);
  }, 250);
  const cut = portrait ? CUTS.phone : CUTS.pc;
  let film = null;
  function start(url) {
    if (state !== 'playing') return; // already skipped
    film = url;
    video.preload = 'auto';
    video.src = url;
    // Start with something in hand: a film that begins on its first few frames runs dry and stutters. The first
    // frame is already up as the still behind it. Phones that load nothing until asked are asked at once.
    const t0 = performance.now();
    const go = () => { clearInterval(wait); if (state === 'playing' && url === film) video.play().catch(() => fail(url)); };
    const wait = setInterval(() => {
      const t = performance.now() - t0, b = video.buffered, got = b.length ? b.end(b.length - 1) : 0;
      if (video.readyState === 4 || got > 1.4 || t > 1200 || (t > 500 && video.readyState === 0)) go();
    }, 40);
  }
  // a light film that won't start after all: the plain one. If that won't either, straight in to the site
  function fail(url) {
    if (state !== 'playing' || url !== film) return;
    if (url !== cut.any && !video.currentTime) start(cut.any); else finish(true);
  }
  pick(cut).then(start);
  skip.addEventListener('click', leave);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'done') leave(); });
  video.addEventListener('timeupdate', () => {
    if (video.currentTime > 0.25) rolled();
    if (state !== 'playing') return;
    if (video.currentTime >= LIVE_FROM && video.currentTime < 8 && html.classList.contains('gl-ready') && !html.classList.contains('lite') && !html.classList.contains('film-on')) return handOver();
    if (video.currentTime >= RESUME_AT && !layer.dataset.resumed) { layer.dataset.resumed = '1'; emit('resume'); }
    if (video.currentTime >= FADE_AT) finish(false);
  });
  video.addEventListener('ended', () => { if (state === 'playing') finish(false); });
  video.addEventListener('error', () => { if (video.error) fail(film); });
  return true;
}
