// The first page's music. Browsers allow no sound until a visitor has tapped, clicked or pressed a key, so the
// first of those starts it: no "enter" button. The walk-in stays silent; a tap during it (Skip intro) means the
// music is there as the page arrives. The icon in the menu turns it off and on, and the choice is remembered.
// Nothing is downloaded before that first tap.
import url from './audio/arena-loop.mp3?url';

const LOOP = 57.6, LEAD = 0.5; // seconds: the loop, and the run-in the file carries at each end (tools/make_music.py)
const LEVEL = 0.42;
const KEY = 'hr-music';

export function initMusic(button) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!button || !Ctx) { button?.remove(); return; }
  const html = document.documentElement;
  const stored = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const keep = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* private window: just for this visit */ } };
  let ctx = null, gain = null, loading = null, on = false, leaving = false;
  const quiet = () => html.classList.contains('wo') && !html.classList.contains('wo-out'); // the walk-in is on

  function show() {
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Turn music off' : 'Turn music on';
  }
  function level(to, seconds) {
    if (!gain) return;
    const t = ctx.currentTime, g = gain.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + seconds);
  }
  function load() {
    loading ??= (async () => {
      const file = await fetch(url);
      if (!file.ok) throw new Error(`music ${file.status}`);
      const bytes = await file.arrayBuffer();
      const sound = await new Promise((ok, no) => { const p = ctx.decodeAudioData(bytes, ok, no); p?.catch?.(no); });
      const src = ctx.createBufferSource();
      src.buffer = sound; src.loop = true;
      // players pad the file's ends by a few hundredths; inside the run-in that makes no difference
      src.loopStart = LEAD / 2; src.loopEnd = LEAD / 2 + LOOP;
      src.connect(gain); src.start(0, LEAD);
    })().catch((e) => { console.warn('music', e); loading = null; on = false; show(); });
    return loading;
  }
  // must be called from a tap, click or key: that is what lets it make a sound
  function play() {
    if (!ctx) {
      ctx = new Ctx();
      gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
    }
    on = true; show();
    ctx.resume();
    if (quiet()) { document.addEventListener('hr-walkout', arrive); return; }
    begin();
  }
  function arrive(e) {
    if (e.detail !== 'resume' && e.detail !== 'done') return;
    document.removeEventListener('hr-walkout', arrive);
    if (on) begin();
  }
  async function begin() {
    await load();
    if (on && !leaving && !document.hidden) { ctx.resume(); level(LEVEL, 2.4); }
  }
  function stop() {
    on = false; show(); level(0, 0.5);
    setTimeout(() => { if (!on) ctx?.suspend(); }, 600);
  }

  button.addEventListener('click', () => { if (on) { stop(); keep('off'); } else { keep('on'); play(); } });

  const FIRST = ['click', 'keydown'];
  function first(e) {
    if (e.target instanceof Element && e.target.closest('.music')) { done(); return; } // the icon speaks for itself
    if (e.type === 'keydown' && ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    const a = e.target instanceof Element && e.target.closest('a[href]');
    if (a && !a.getAttribute('href').startsWith('#')) return; // on their way to another page, or to their mail
    done();
    play();
  }
  const done = () => FIRST.forEach((t) => removeEventListener(t, first, true));
  if (stored() !== 'off') FIRST.forEach((t) => addEventListener(t, first, true));

  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) { level(0, 0.05); ctx.suspend(); } else begin();
  });
  addEventListener('pagehide', () => { leaving = true; ctx?.suspend(); });
  addEventListener('pageshow', (e) => { if (e.persisted) { leaving = false; if (on) begin(); } });
  // going to another page of the site: bow out as the picture dissolves
  document.addEventListener('click', (e) => { const a = e.target instanceof Element && e.target.closest('a[href^="./"]'); if (a && on && !e.ctrlKey && !e.metaKey && !e.shiftKey) level(0, 0.4); });
  show();
}
