// Walkout intro on the page: a poster with "Enter the Arena", then the pre-rendered video (PC or phone cut),
// cross-fading into the live arena on its last second. The head script decides whether it runs
// (adds html.wo). Events to main.js: 'hr-walkout' with detail 'pause' | 'resume' | 'done'.
import pcVideo from './walkout/walkout-pc.mp4?url';
import phoneVideo from './walkout/walkout-phone.mp4?url';

const RESUME_AT = 8.4; // seconds into the video: the arena starts drawing again underneath
const FADE_AT = 9.3; // cross-fade to the live site (video is 10.2 s and lands on the opening view)

export function initWalkout() {
  const html = document.documentElement;
  const layer = document.getElementById('walkout');
  if (!html.classList.contains('wo') || !layer) {
    layer?.remove();
    return false;
  }
  const video = layer.querySelector('.wo-video');
  const go = layer.querySelector('.wo-go');
  const skip = layer.querySelector('.wo-skip');
  const behind = [document.querySelector('main'), document.querySelector('.nav')];
  behind.forEach((el) => { if (el) el.inert = true; });
  const emit = (phase) => document.dispatchEvent(new CustomEvent('hr-walkout', { detail: phase }));

  const portrait = innerHeight / innerWidth > 1.25;
  video.src = portrait ? phoneVideo : pcVideo;
  video.preload = 'auto';
  video.load();
  go.focus({ preventScroll: true });

  let state = 'idle';
  let watchdog = 0;
  function finish(fast) {
    if (state === 'done' || state === 'out') return;
    state = 'out';
    clearTimeout(watchdog);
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

  go.addEventListener('click', () => {
    if (state !== 'idle') return;
    state = 'playing';
    html.classList.add('wo-playing');
    emit('pause');
    video.muted = false;
    const started = () => clearTimeout(watchdog);
    video.addEventListener('playing', started, { once: true });
    // a slow connection shouldn't hold anyone at the door
    watchdog = setTimeout(() => finish(true), 6000);
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => finish(true));
    });
  });
  skip.addEventListener('click', () => finish(true));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'done') finish(true); });
  video.addEventListener('timeupdate', () => {
    if (state !== 'playing') return;
    if (video.currentTime >= RESUME_AT && !layer.dataset.resumed) { layer.dataset.resumed = '1'; emit('resume'); }
    if (video.currentTime >= FADE_AT) finish(false);
  });
  video.addEventListener('ended', () => finish(false));
  video.addEventListener('error', () => { if (state === 'playing') finish(true); });
  return true;
}
