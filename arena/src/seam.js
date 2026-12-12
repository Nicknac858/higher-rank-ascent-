// Buttons and menu links as words on a line of light (the stage's LED lip). On hover a pane of
// frosted glass rises out of the line; main actions keep a faint pane at rest. The look lives in
// style.css; this adds the two pieces each button needs and the one glass pane the menu shares.

let n = 0;

// The line: a flat stroke and an arched one, cross-faded on hover. The strokes keep their width
// however wide the button is (non-scaling stroke on a stretched 100 x 14 box).
function line(id) {
  return `<svg class="seam-line" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true" focusable="false">`
    + `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">`
    + `<stop offset="0" stop-color="#5b8dff" stop-opacity="0"/><stop offset="0.16" stop-color="#5b8dff"/>`
    + `<stop offset="0.5" stop-color="#c04bff"/><stop offset="0.84" stop-color="#ff2bd6"/>`
    + `<stop offset="1" stop-color="#ff2bd6" stop-opacity="0"/></linearGradient></defs>`
    + `<path class="flat" d="M1 9H99" stroke="url(#${id})" vector-effect="non-scaling-stroke"/>`
    + `<path class="arc" d="M1 9Q50 1.5 99 9" stroke="url(#${id})" vector-effect="non-scaling-stroke"/></svg>`;
}

export function seam(el) {
  if (!el || el.classList.contains('seam')) return;
  el.classList.add('seam');
  el.insertAdjacentHTML('beforeend', `<span class="seam-glass" aria-hidden="true"></span>${line(`seam-${n++}`)}`);
}

// One pane for the whole menu: it rises under the first item the pointer reaches, then glides
// from item to item, and sinks when the pointer leaves the menu.
function glide(menu) {
  if (!menu || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let pane = menu.querySelector('.menu-pill');
  if (!pane) {
    pane = document.createElement('span');
    pane.className = 'menu-pill';
    pane.setAttribute('aria-hidden', 'true');
    menu.prepend(pane);
  }
  const to = (a) => {
    const place = () => {
      pane.style.left = `${a.offsetLeft}px`;
      pane.style.width = `${a.offsetWidth}px`;
    };
    if (!pane.classList.contains('on')) {
      // arriving: jump to the item, then rise there (no slide in from the last place)
      pane.classList.add('jump');
      place();
      void pane.offsetWidth;
      pane.classList.remove('jump');
    } else place();
    pane.classList.add('on');
  };
  const off = () => pane.classList.remove('on');
  menu.addEventListener('pointerover', (e) => {
    const a = e.target.closest('a');
    if (a && menu.contains(a)) to(a);
  });
  menu.addEventListener('pointerleave', off);
  menu.addEventListener('focusin', (e) => {
    const a = e.target.closest('a');
    if (a && a.matches(':focus-visible')) to(a);
  });
  menu.addEventListener('focusout', off);
}

export function seamAll(root = document) {
  root.querySelectorAll('.btn, .menu a, .skip-dive, .cc-back').forEach(seam);
  glide(root.querySelector('.menu'));
}
