// The way round the ten teams: one glass bar with a knob you can take hold of. Slide it and the page
// follows live, let go and it springs onto the nearest team; the numbers swell and step aside as it
// passes, it takes each team's colour on the way, and stretches the faster it goes. The numbers are
// still real buttons and so are the arrows, so taps, keys and screen readers work as before.
const N = 10;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

export function buildSlider(nav, { teams, kit, motion, onPick, onStep, onGrab = () => {}, onSlide = () => {}, onCross = () => {}, onDrop = () => {}, onRest = () => {} }) {
  const rail = nav.querySelector('.rail'), prev = nav.querySelector('.team-prev'), next = nav.querySelector('.team-next');
  const kits = teams.map((_, i) => rgb(kit(i)));
  const mix = (f) => { const c = clamp(f, 0, N - 1), k = Math.min(N - 2, Math.floor(c)), u = c - k; return kits[k].map((v, j) => Math.round(v + (kits[k + 1][j] - v) * u)).join(' '); };
  const stops = teams.map((team, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = team.confirmed ? 'stop full' : 'stop';
    b.style.setProperty('--own', kit(i));
    b.setAttribute('aria-label', `Team ${team.id}`);
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = team.id;
    b.append(n);
    b.addEventListener('click', () => { if (performance.now() - slidAt > 120) onPick(i); });
    rail.append(b);
    return { b, n };
  });
  const knob = document.createElement('span');
  knob.className = 'knob';
  knob.setAttribute('aria-hidden', 'true');
  const digit = document.createElement('span');
  knob.append(digit);
  rail.append(knob);

  let x = 0, v = 0, goal = 0; // where the knob is, how fast, and where it is headed, in teams
  let held = null, live = false, wrap = 0; // a pointer holding it; whether the page follows; which end it is leaving by
  let idle = false, face = -1, raf = 0, last = 0, slidAt = -1e9, pad = 8, pitch = 30;

  function measure() {
    pad = parseFloat(getComputedStyle(rail).paddingLeft) || 0;
    pitch = (rail.clientWidth - 2 * pad) / N || pitch;
  }
  function paint() {
    const c = mix(x), k = clamp(Math.round(x), 0, N - 1);
    const out = Math.max(0, -x - 0.35, x - (N - 1) - 0.35); // sliding off an end: it shrinks into the arrow
    const none = idle && !held && !live; // nothing picked yet: ten plain numbers and no knob, so no team looks chosen
    const s = none ? 0 : wrap ? clamp(1 - out / 0.8, 0, 1) : 1;
    const pull = motion ? Math.min(0.3, Math.abs(v) * 0.022) : 0, lift = held ? 1.1 : 1;
    const px = pad + (x + 0.5) * pitch;
    knob.style.transform = `translate3d(${px.toFixed(2)}px, 0, 0) translateX(-50%) scale(${(s * lift * (1 + pull)).toFixed(3)}, ${(s * lift * (1 - pull * 0.55)).toFixed(3)})`;
    knob.style.opacity = s.toFixed(2);
    nav.style.setProperty('--live', c);
    nav.style.setProperty('--x', `${(rail.offsetLeft + px).toFixed(1)}px`);
    // how far the next number has to step aside to stand clear of the knob, however tight the bar is
    const clear = Math.max(9, knob.offsetWidth / 2 + 16 - pitch);
    stops.forEach(({ b, n }, i) => {
      const d = i - x, a = Math.abs(d);
      const room = i === 0 || i === N - 1 ? Math.min(clear, pitch / 2 + pad - 10) : clear; // the end ones stay off the arrows
      const push = Math.sign(d) * room * Math.min(1, a) * Math.exp(-Math.max(0, a - 1) * 0.85) * s;
      b.style.setProperty('--push', `${push.toFixed(2)}px`); // its dot goes with it
      const big = 1 + 0.3 * Math.exp(-Math.pow(a - 1, 2) * 1.6) * s * (held || Math.abs(v) > 0.4 ? 1 : 0.35);
      n.style.transform = `translateX(${push.toFixed(2)}px) scale(${big.toFixed(3)})`;
      n.style.opacity = (1 - s * clamp(1 - (a - 0.45) / 0.35, 0, 1)).toFixed(2);
    });
    if (k !== face) {
      const from = face;
      face = k;
      digit.textContent = teams[k].id;
      prev.style.setProperty('--to', kit((k + N - 1) % N));
      next.style.setProperty('--to', kit((k + 1) % N));
      if (motion && from >= 0) digit.animate([{ transform: `translateX(${k > from ? 9 : -9}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: 'ease-out' });
      if (held) { try { navigator.vibrate?.(7); } catch (e) { /* not on this device */ } onCross(k); }
    }
  }
  function tick(now) {
    raf = 0;
    const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (held) {
      const was = x;
      x += (goal - x) * (1 - Math.exp(-30 * dt));
      v += ((x - was) / dt - v) * 0.4;
    } else {
      for (let k = 0; k < 4; k++) { v += (-210 * (x - goal) - 21 * v) * (dt / 4); x += v * (dt / 4); }
      if (wrap && (wrap > 0 ? x > N - 1 + 1.1 : x < -1.1)) { x = wrap > 0 ? -1.1 : N - 1 + 1.1; goal = wrap > 0 ? 0 : N - 1; v = wrap * 9; }
      if (wrap && Math.abs(x - goal) < 0.3 && goal >= 0 && goal <= N - 1) wrap = 0;
    }
    const still = !held && Math.abs(x - goal) < 0.004 && Math.abs(v) < 0.05;
    if (still) { x = goal; v = 0; }
    paint();
    if (live) onSlide(clamp(x, 0, N - 1), !!held);
    if (still) { if (live) { live = false; onRest(goal); } } else wake();
  }
  const wake = () => { if (!raf) { if (performance.now() - last > 80) last = performance.now() - 16; raf = requestAnimationFrame(tick); } };

  function mark(i) { stops.forEach(({ b }, k) => (k === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'))); if (idle !== i < 0) { idle = i < 0; nav.classList.toggle('idle', idle); paint(); } }
  // spring to a team. through: 1 or -1 leaves by that end and comes back in at the other. drive: the page follows the ride
  function to(i, { through = 0, drive = false } = {}) {
    if (held) return;
    measure();
    if (!motion || !nav.offsetWidth) { x = goal = i; v = 0; wrap = 0; paint(); if (drive) { onSlide(i, false); onRest(i); } return; }
    wrap = through; live = drive;
    goal = through > 0 ? N + 0.4 : through < 0 ? -1.4 : i;
    wake();
  }
  // something else is moving (the banners under a thumb): stay with it
  function follow(f) { if (held || live) return; wrap = 0; x = goal = f; v = 0; measure(); paint(); }
  // nothing further that way: lean into the end and come back
  function bump(dir) { if (!motion || held) return; v = dir * 9; wake(); }
  // it opens out from the knob, like the bar on a phone
  let hinted = false;
  function open(delay = 380) {
    measure(); paint();
    if (!motion) return;
    const w = nav.offsetWidth, c = rail.offsetLeft + pad + (x + 0.5) * pitch;
    nav.animate([
      { clipPath: `inset(2px ${Math.max(0, w - c - 27)}px 2px ${Math.max(0, c - 27)}px round 27px)`, opacity: 0, transform: 'scale(0.7)', transformOrigin: `${c}px 50%` },
      { clipPath: `inset(2px ${Math.max(0, w - c - 27)}px 2px ${Math.max(0, c - 27)}px round 27px)`, opacity: 1, transform: 'scale(1)', transformOrigin: `${c}px 50%`, offset: 0.32 },
      { clipPath: 'inset(-30px -30px -30px -30px round 60px)', opacity: 1, transform: 'none', transformOrigin: `${c}px 50%` },
    ], { duration: 900, delay, easing: 'cubic-bezier(0.3, 0.9, 0.25, 1)', fill: 'backwards' });
    stops.forEach(({ b }, i) => b.animate([{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: delay + 330 + Math.abs(i - x) * 34, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1.4)', fill: 'backwards' }));
    // the first time, the knob gives a small tug to show that it slides
    if (!hinted) { hinted = true; setTimeout(() => { if (!held && !raf && !idle && nav.offsetWidth) { v = x > N - 2 ? -7 : 7; wake(); } }, delay + 1250); }
  }

  // taking hold: the knob at once, anywhere else on the bar after a small sideways move (so a tap is still a tap)
  let down = null;
  const at = (e) => (e.clientX - rail.getBoundingClientRect().left - pad) / pitch - 0.5;
  function grab(e) {
    held = { id: e.pointerId, off: down.knob ? x - at(e) : 0 };
    wrap = 0; live = true;
    try { rail.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
    nav.classList.add('held');
    onGrab();
  }
  rail.addEventListener('pointerdown', (e) => {
    if (e.button || held) return;
    measure();
    down = { id: e.pointerId, x: e.clientX, knob: !!e.target.closest('.knob') };
  });
  rail.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    if (!held) { if (Math.abs(e.clientX - down.x) < (down.knob ? 2 : 6)) return; grab(e); }
    let f = at(e) + held.off;
    if (f < 0) f = -0.6 * (1 - Math.exp(f)); else if (f > N - 1) f = N - 1 + 0.6 * (1 - Math.exp(N - 1 - f)); // rubber ends
    goal = f;
    wake();
  });
  function release(e) {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    if (!held) return;
    held = null;
    slidAt = performance.now();
    nav.classList.remove('held');
    goal = clamp(Math.round(goal + clamp(v * 0.07, -1.2, 1.2)), 0, N - 1); // a flick carries on a little
    onDrop(goal);
    wake();
  }
  rail.addEventListener('pointerup', release);
  rail.addEventListener('pointercancel', release);
  addEventListener('pointerup', release);

  const shoot = (b, dir) => {
    if (motion) b.querySelector('.chev').animate([{ translate: '0' }, { translate: `${dir * 15}px`, opacity: 0, offset: 0.42 }, { translate: `${-dir * 13}px`, opacity: 0, offset: 0.43 }, { translate: '0', opacity: 1 }], { duration: 330, easing: 'ease-in-out' });
    onStep(dir);
  };
  prev.addEventListener('click', () => shoot(prev, -1));
  next.addEventListener('click', () => shoot(next, 1));
  addEventListener('resize', () => { if (nav.offsetWidth) { measure(); paint(); } });
  measure(); paint();
  return { to, follow, mark, bump, open, get busy() { return !!held || live; }, get place() { return x; } };
}
