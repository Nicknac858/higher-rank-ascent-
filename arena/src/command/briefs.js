import { SPONSORS } from '../sponsors.js';
// The page side of the desks: the desk buttons under the heading, the markers in the room and the
// brief panels. With the 3D running, a request goes to the camera ('cc-desk-request') and the panels
// follow the camera's answer ('cc-desk'), so a click in the room and a button press end up the same
// way. Without WebGL the buttons open the briefs directly.
export function initBriefs({ gl: glAtStart }) {
  let gl = glAtStart;
  const html = document.documentElement;
  const briefs = new Map([...document.querySelectorAll('.cc-brief')].map((el) => [el.dataset.desk, el]));
  const keys = [...briefs.keys()];
  const buttons = new Map([...document.querySelectorAll('.cc-desks [data-desk]')].map((el) => [el.dataset.desk, el]));
  let open = null;
  let opener = null;

  function show(key) {
    key = briefs.has(key) ? key : null;
    if (key === open) return;
    const was = open;
    open = key;
    for (const [k, el] of briefs) el.hidden = k !== key;
    html.classList.toggle('cc-open', !!key);
    html.classList.toggle('cc-open-left', !!key && briefs.get(key).dataset.side === 'left');
    html.classList.toggle('cc-open-right', !!key && briefs.get(key).dataset.side === 'right');
    try { history.replaceState(null, '', key ? `#${key}` : location.pathname + location.search); } catch (e) { /* some hosts refuse */ }
    if (key) {
      briefs.get(key).querySelector('h2')?.focus({ preventScroll: true });
    } else if (was) {
      (opener || buttons.get(was))?.focus({ preventScroll: true });
      opener = null;
    }
  }

  function request(key, { from = null, instant = false } = {}) {
    if (from) opener = from;
    if (gl) dispatchEvent(new CustomEvent('cc-desk-request', { detail: { key, instant } }));
    else show(key);
  }

  addEventListener('cc-desk', (e) => show(e.detail?.key));
  for (const [key, btn] of buttons) btn.addEventListener('click', () => request(key, { from: btn }));
  for (const m of document.querySelectorAll('.cc-marker')) {
    m.addEventListener('click', () => request(m.dataset.desk, { from: buttons.get(m.dataset.desk) }));
  }
  for (const [key, el] of briefs) {
    const next = keys[(keys.indexOf(key) + 1) % keys.length];
    el.querySelector('.cc-next')?.addEventListener('click', () => request(next));
    el.querySelector('.cc-back')?.addEventListener('click', () => request(null));
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) request(null);
  });

  // a link straight to a desk (#marketing): arrive at it
  const hash = decodeURIComponent(location.hash.slice(1));
  if (briefs.has(hash)) request(hash, { instant: true });

  return {
    request,
    get open() { return open; },
    // the 3D view went away (context lost): from now on the buttons open the briefs directly
    useGl(v) { gl = v; if (!v) show(null); },
  };
}

// the Sponsors brief lists the backers' slots from the same data as the home page
for (const ul of document.querySelectorAll('[data-sponsors]')) {
  for (const sp of SPONSORS) {
    const li = document.createElement('li');
    const tier = document.createElement('span');
    tier.className = 'cc-tier';
    tier.textContent = sp.tier;
    const name = document.createElement('span');
    name.className = sp.name ? 'cc-name' : 'cc-name is-open';
    name.textContent = sp.name || sp.open;
    li.append(tier, name);
    ul.append(li);
  }
}
