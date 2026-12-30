// Walkout intro on the page: the pre-rendered video (PC or phone cut) starts by itself, without sound.
// It covers the tunnel while the 3D gets ready; once you are out on the floor the live arena takes over on the
// same camera path, mid-stride, so the walk ends at the real trophy and the real crowd. If the 3D is not ready
// (or the device is on the light profile) the video simply plays on and cross-fades on its last second. No button: "Skip intro" or Esc leaves early. The head script decides whether it runs
// (adds html.wo). Events to main.js: 'hr-walkout' with detail 'pause' | 'resume' | 'done'.
import pcVideo from './walkout/walkout-pc.mp4?url';
import phoneVideo from './walkout/walkout-phone.mp4?url';

const RESUME_AT = 8.4; // seconds into the video: the arena starts drawing again underneath
const LIVE_FROM = 3.8; // clear of the tunnel: from here the live camera can take over
const FADE_AT = 9.3; // cross-fade to the live site (video is 10.2 s and lands on the opening view)

export function initWalkout() {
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
  video.src = portrait ? phoneVideo : pcVideo;
  video.preload = 'auto';
  video.load();

  let state = 'idle';
  function finish(fast) {
    if (state === 'done' || state === 'out') return;
    state = 'out';
    clearInterval(watchdog);
    try { sessionStorage.setItem('hr-walked', '1'); } catch (e) { /* ignore */ }
    emit('resume');
    html.classList.add('wo-in', 'wo-out');
    html.classList.remove('wo-hold');
    layer.style.transitionDuration = fast ? '0.45s' : '0.9s';
    behind.forEach((el) => { if (el) el.inert = false; });
    setTimeout(() => {
      state = 'done';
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
    state = 'live';
    const c0 = video.currentTime, t0 = performance.now();
    const over = () => finish(true);
    skipped = () => emit({ at: () => 1e9, over });
    emit({ at: () => c0 + (performance.now() - t0) / 1000, over });
    setTimeout(() => html.classList.add('wo-live'), 140); // two or three live frames are up before the video lets go
    setTimeout(() => video.pause(), 900);
  }
  let skipped = null;
  const leave = () => (state === 'live' ? skipped() : finish(true));

  // start straight away: muted video is allowed to play by itself everywhere
  state = 'playing';
  html.classList.add('wo-playing');
  emit('pause');
  video.muted = true;
  // A slow connection shouldn't hold anyone at the door, or halfway down the tunnel. Watch the picture
  // itself: if it has not moved for a while, go on to the site. Time while the page is hidden or too busy
  // to run this doesn't count against the video.
  let at = 0, still = 0, seen = performance.now(), live = 0;
  const watchdog = setInterval(() => {
    const now = performance.now(), dt = Math.min(500, now - seen);
    seen = now;
    if (document.hidden) return;
    if (state === 'live') { live += dt; if (live > 12000) finish(true); return; } // the 3D stopped mid-walk
    if (state !== 'playing') return;
    if (video.currentTime !== at) { at = video.currentTime; still = 0; return; }
    still += dt;
    if (still > (at === 0 ? 6000 : 2500)) finish(true);
  }, 250);
  video.play().catch(() => finish(true));
  skip.addEventListener('click', leave);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'done') leave(); });
  video.addEventListener('timeupdate', () => {
    if (state !== 'playing') return;
    if (video.currentTime >= LIVE_FROM && video.currentTime < 8 && html.classList.contains('gl-ready') && !html.classList.contains('lite')) return handOver();
    if (video.currentTime >= RESUME_AT && !layer.dataset.resumed) { layer.dataset.resumed = '1'; emit('resume'); }
    if (video.currentTime >= FADE_AT) finish(false);
  });
  video.addEventListener('ended', () => { if (state === 'playing') finish(false); });
  video.addEventListener('error', () => { if (state === 'playing') finish(true); });
  return true;
}
