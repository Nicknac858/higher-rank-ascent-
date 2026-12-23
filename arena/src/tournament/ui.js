// The team grid: ten desk fronts standing either side of the stage, each showing a real picture of its
// own station in that duo's colours. Pointing at one opens it up, lights its desk and turns the camera
// toward it. On phones the same ten become a strip you swipe, and the stage turns with your thumb.
import * as THREE from 'three';
import { TEAMS } from './teams.js';
import { TEAM_KITS } from '../gear/esports.js';

const SVG = 'http://www.w3.org/2000/svg';
const openCount = (team) => team.seats.filter((s) => !s).length;
export const kitCss = (i) => `#${TEAM_KITS[i % TEAM_KITS.length].toString(16).padStart(6, '0')}`;

export function teamSummary(team) {
  if (team.confirmed) return 'Both ZB pros confirmed.';
  const open = openCount(team);
  const names = team.seats.filter(Boolean).join(' + ');
  if (open === 2) return '2 open seats. Invite only.';
  if (open === 1) return `${names} + 1 open seat.`;
  return names;
}

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

// onHover(index | -1) and onPick(index) come from pointer and keyboard, onSwipe(index) from the phone strip
export function buildGrid({ onHover, onPick, onSwipe }) {
  const strip = document.querySelector('.lineup');
  const lists = [document.querySelector('.grid-left'), document.querySelector('.grid-right')];
  const svg = document.querySelector('.leads');
  const cards = TEAMS.map((team, i) => {
    const li = el('li');
    li.style.setProperty('--kit', kitCss(i));
    const card = el('button', team.confirmed ? 'card confirmed' : 'card');
    card.type = 'button';
    const face = el('span', 'face');
    const pic = el('canvas', 'pic');
    pic.width = 640; pic.height = 304;
    face.append(pic);
    const num = el('strong', '', String(team.id).padStart(2, '0')); // the number on the front of its desk
    const seats = el('span', 'seats');
    team.seats.forEach((name) => seats.append(el('span', name ? 'seat named' : 'seat', name || 'Open seat')));
    seats.append(el('span', 'state', team.confirmed ? 'Confirmed' : 'Invite only'));
    const bar = el('span', 'bar');
    const tip = el('span', 'tip');
    face.ariaHidden = bar.ariaHidden = tip.ariaHidden = 'true';
    card.append(face, num, seats, bar, tip);
    card._tip = tip;
    card._pic = pic;
    card.setAttribute('aria-label', `Team ${team.id}: ${teamSummary(team)} Go to this station.`);
    card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') onHover(i); });
    card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') onHover(-1); });
    card.addEventListener('focus', () => { if (card.matches(':focus-visible')) onHover(i); });
    card.addEventListener('blur', () => onHover(-1));
    card.addEventListener('click', () => onPick(i));
    li.append(card);
    lists[i < 5 ? 0 : 1].append(li);
    return card;
  });

  const leads = TEAMS.map((_, i) => {
    const path = document.createElementNS(SVG, 'path');
    const dot = document.createElementNS(SVG, 'circle');
    path.setAttribute('pathLength', '1');
    path.setAttribute('stroke-dasharray', '1');
    path.style.setProperty('--kit', kitCss(i));
    dot.style.setProperty('--kit', kitCss(i));
    svg.append(path, dot);
    return { path, dot };
  });

  // the phone strip: whichever card is nearest the middle is the one the stage turns to
  let at = 0, tick = 0;
  const swiping = () => strip.scrollWidth > strip.clientWidth + 8;
  strip.addEventListener('scroll', () => {
    if (tick || !swiping()) return;
    tick = requestAnimationFrame(() => {
      tick = 0;
      const box = strip.getBoundingClientRect();
      const mid = box.left + box.width / 2;
      let best = 0, d = 1e9;
      cards.forEach((c, i) => { const r = c.getBoundingClientRect(); const k = Math.abs(r.left + r.width / 2 - mid); if (k < d) { d = k; best = i; } });
      if (best !== at) { at = best; onSwipe(best); }
    });
  }, { passive: true });

  const v = new THREE.Vector3();
  const shown = TEAMS.map(() => 0);
  return {
    cards,
    // put a team's card in the middle of the phone strip (coming back from its desk)
    centre(i) {
      if (!swiping()) return;
      at = i;
      const c = cards[i].parentElement;
      strip.scrollTo({ left: c.offsetLeft - (strip.clientWidth - c.offsetWidth) / 2, behavior: 'instant' });
    },
    picture(i, source) {
      const { width, height } = cards[i]._pic;
      cards[i]._pic.getContext('2d').drawImage(source, 0, 0, width, height);
      cards[i].classList.add('has-pic');
    },
    // draw: seconds since the grid started building
    update({ draw, camera, anchors, hot }) {
      const box = svg.getBoundingClientRect();
      cards.forEach((card, i) => {
        const row = i < 5 ? i : 9 - i;
        const delay = row * 0.09 + (i < 5 ? 0 : 0.05);
        card.classList.toggle('in', draw >= delay);
        card.classList.toggle('hot', hot === i);
        card.parentElement.classList.toggle('hot', hot === i);
        // the lead to the desk draws itself when its card (or its desk) is pointed at
        shown[i] = Math.min(1, Math.max(0, shown[i] + (hot === i ? 0.09 : -0.14)));
        const { path, dot } = leads[i];
        const k = shown[i];
        path.style.visibility = dot.style.visibility = k > 0 ? 'visible' : 'hidden';
        if (k <= 0 || !box.width || svg.parentElement.hidden || !card.getBoundingClientRect().width) return;
        const t = card._tip.getBoundingClientRect();
        const x0 = t.left - box.left;
        const y0 = t.top - box.top;
        v.copy(anchors[i]).project(camera);
        const x1 = (v.x * 0.5 + 0.5) * box.width;
        const y1 = (0.5 - v.y * 0.5) * box.height;
        const mx = x0 + (i < 5 ? 1 : -1) * Math.max(14, Math.abs(x1 - x0) * 0.3);
        path.setAttribute('d', `M${x0.toFixed(1)} ${y0.toFixed(1)}H${mx.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`);
        path.setAttribute('stroke-dashoffset', (1 - k).toFixed(3));
        dot.setAttribute('cx', x1.toFixed(1));
        dot.setAttribute('cy', y1.toFixed(1));
        dot.setAttribute('r', k >= 1 ? 4 : 0);
      });
    },
  };
}
