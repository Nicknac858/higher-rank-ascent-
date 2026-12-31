// Walkout intro on the page: the pre-rendered video (PC or phone cut) starts by itself, without sound.
// The film has the machine to itself. Film and 3D share one graphics chip, and building the arena behind the film
// made it stutter from its first second, on good PCs and phones too (2026-12-31). So: the film plays to its end and
// lands on the opening view, a sharp still of that same view takes over, and only then is the arena built and faded
// in over it. No button: "Skip intro" or Esc leaves early. The head script decides whether it runs (adds html.wo).
// Events to main.js: 'hr-walkout' with detail 'pause' | 'resume' | 'done'.
import pcAv1 from './walkout/walkout-pc.av1.mp4?url';
import pcHevc from './walkout/walkout-pc.hevc.mp4?url';
import pcH264 from './walkout/walkout-pc.mp4?url';
import pcSmall from './walkout/walkout-pc.720.mp4?url';
import phoneAv1 from './walkout/walkout-phone.av1.mp4?url';
import phoneHevc from './walkout/walkout-phone.hevc.mp4?url';
import phoneH264 from './walkout/walkout-phone.mp4?url';

// The same walk in three codecs. The first two look best for their size, but only where a chip plays them. The last
// plays anywhere; `small` is for PCs whose processor has to draw every frame itself.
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
      const plain = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: 'video/mp4; codecs="avc1.64002a"', width, height, bitrate: 8e6, framerate: 60 } });
      if (!plain.smooth || !plain.powerEfficient) return small;
    }
    return any;
  };
  // no answer, or a slow one: the version that plays anywhere
  return Promise.race([ask().catch(() => any), new Promise((r) => setTimeout(r, 400, any))]);
}

const LENGTH = 10.2;
const STILL_AT = 3; // seconds into the film: the still of the opening view is fetched and laid underneath
const FADE_AT = 9.3; // cross-fade to it (the camera has landed on the opening view by 9.2)

const run = { started: false, state: 'done', safe: null, over: null };
// for the rest of the site, which arrives later
export const walkoutState = () => run.state;
// The film has enough of itself downloaded that other downloads can't starve it (or there is no film)
export const filmSafe = () => run.safe || Promise.resolve();
// The film is done, or was left
export const filmOver = () => run.over || Promise.resolve();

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

  let state = 'idle', safe = null, ended = null;
  run.safe = new Promise((r) => { safe = r; setTimeout(r, 6000); });
  run.over = new Promise((r) => { ended = r; });
  const now = (s) => { state = run.state = s; if (s !== 'playing') { safe(); ended(); } };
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
    if (!html.classList.contains('gl-ready') && !html.classList.contains('no-gl')) html.classList.add('waiting'); // the still of the opening view, until the arena is built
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

  // start straight away: muted video is allowed to play by itself everywhere
  now('playing');
  html.classList.add('wo-playing');
  emit('pause');
  video.muted = true;
  // A slow connection shouldn't hold anyone at the door, or halfway down the tunnel. Watch the picture
  // itself: if it has not moved for a while, go on to the site. Time while the page is hidden or too busy
  // to run this doesn't count against the video.
  let at = 0, still = 0, seen = performance.now(), choppy = 0;
  const drops = [];
  const watchdog = setInterval(() => {
    const t = performance.now(), dt = Math.min(500, t - seen);
    seen = t;
    if (document.hidden) return;
    if (state !== 'playing') return;
    // frames thrown away over the last second and a half
    const f = video.getVideoPlaybackQuality?.();
    if (f && video.currentTime > 0.5) {
      drops.push([f.totalVideoFrames, f.droppedVideoFrames]);
      if (drops.length > 6) drops.shift();
      const [n0, d0] = drops[0], n = f.totalVideoFrames - n0, d = f.droppedVideoFrames - d0;
      if (drops.length === 6 && n > 15 && d / n > 0.4) choppy += dt; else choppy = Math.max(0, choppy - dt);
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
    // Start once the rest will arrive faster than it is watched: a film that begins on its first few frames runs dry
    // and stutters. The first frame is already up as the still behind it. Phones that load nothing until asked (their
    // network state is idle) are asked at once. On a line too slow for it there is no film: straight in.
    const t0 = performance.now();
    const go = () => { clearInterval(wait); if (state === 'playing' && url === film) video.play().catch(() => fail(url)); };
    const wait = setInterval(() => {
      if (state !== 'playing' || url !== film) { clearInterval(wait); return; }
      const t = performance.now() - t0, b = video.buffered, got = b.length ? b.end(b.length - 1) : 0;
      const rate = got / Math.max(0.1, t / 1000); // seconds of film per second
      if (video.readyState === 4 || (got > 1.4 && got >= (1 - rate * 0.8) * LENGTH) || (t > 500 && video.readyState < 3 && video.networkState === 1)) go();
      else if (t > 2500) { if (rate > 0.7 || got > 4) go(); else { clearInterval(wait); finish(true); } }
    }, 40);
  }
  // a light film that won't start after all: the plain one. If that won't either, straight in to the site
  function fail(url) {
    if (state !== 'playing' || url !== film) return;
    if (url !== cut.any && url !== cut.small && !video.currentTime) start(cut.any); else finish(true); // the small one is the same kind: no use fetching the other
  }
  pick(cut).then(start);
  const leave = () => finish(true);
  skip.addEventListener('click', leave);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'done') leave(); });
  video.addEventListener('timeupdate', () => {
    if (state !== 'playing') return;
    const b = video.buffered, got = b.length ? b.end(b.length - 1) : 0;
    if (got > LENGTH - 0.5 || video.currentTime > 2.5) safe();
    if (video.currentTime > STILL_AT) html.classList.add('waiting');
    if (video.currentTime >= FADE_AT) finish(false);
  });
  // ran dry twice: the line can't carry it. Better straight in than stop and go
  let dry = 0;
  video.addEventListener('waiting', () => { if (state === 'playing' && video.currentTime > 0.05 && ++dry > 1) finish(true); });
  video.addEventListener('ended', () => { if (state === 'playing') finish(false); });
  video.addEventListener('error', () => { if (video.error) fail(film); });
  return true;
}
