// The team grid: ten chevron banners in two bowed columns, each pointing at its station
// and tied to it by a light lead.
import * as THREE from 'three';
import { TEAMS } from './teams.js';

const SVG = 'http://www.w3.org/2000/svg';
const openCount = (team) => team.seats.filter((s) => !s).length;

export function teamSummary(team) {
  if (team.confirmed) return 'Both ZB pros confirmed.';
  const open = openCount(team);
  const names = team.seats.filter(Boolean).join(' + ');
  if (open === 2) return '2 open seats. Invite only.';
  if (open === 1) return `${names} + 1 open seat.`;
  return names;
}

// onHover(index | -1) and onPick(index) are called from pointer and keyboard
export function buildGrid({ onHover, onPick }) {
  const lists = [document.querySelector('.grid-left'), document.querySelector('.grid-right')];
  const svg = document.querySelector('.leads');
  const cards = TEAMS.map((team, i) => {
    const li = document.createElement('li');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = team.confirmed ? 'card confirmed' : 'card';
    const title = document.createElement('strong');
    title.textContent = String(team.id).padStart(2, '0'); // the number on the front of its desk
    const seats = document.createElement('span');
    seats.className = 'seats';
    // depth: the banner's thickness and its shadow behind the face; the tip marks its point,
    // which is where the lead to the desk starts (the columns are angled in 3D, so the box isn't enough)
    const cast = document.createElement('span');
    cast.className = 'cast';
    const slab = document.createElement('span');
    slab.className = 'slab';
    const tip = document.createElement('span');
    tip.className = 'tip';
    cast.ariaHidden = slab.ariaHidden = tip.ariaHidden = 'true';
    card.append(cast, slab, title, seats, tip);
    if (team.confirmed) {
      // the glint that runs across a locked-in banner (its own layer, above the raised seat plates)
      const glint = document.createElement('span');
      glint.className = 'glint';
      glint.ariaHidden = 'true';
      card.insertBefore(glint, tip);
    }
    card._tip = tip;
    team.seats.forEach((name) => {
      const seat = document.createElement('span');
      seat.className = name ? 'seat named' : 'seat';
      if (name && team.confirmed) {
        const who = document.createElement('b');
        who.textContent = name;
        const tick = document.createElement('i');
        tick.textContent = 'Confirmed';
        seat.append(who, tick);
      } else {
        seat.textContent = name || 'Open seat';
      }
      seats.appendChild(seat);
    });
    card.setAttribute('aria-label', `Team ${team.id}: ${teamSummary(team)} Show this station.`);
    card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') onHover(i); });
    card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') onHover(-1); });
    card.addEventListener('focus', () => onHover(i));
    card.addEventListener('blur', () => onHover(-1));
    card.addEventListener('click', () => onPick(i));
    li.appendChild(card);
    lists[i < 5 ? 0 : 1].appendChild(li);
    return card;
  });

  const leads = TEAMS.map(() => {
    const path = document.createElementNS(SVG, 'path');
    const dot = document.createElementNS(SVG, 'circle');
    path.setAttribute('pathLength', '1');
    path.setAttribute('stroke-dasharray', '1');
    svg.append(path, dot);
    return { path, dot };
  });

  const v = new THREE.Vector3();
  return {
    // draw: seconds since the grid started building
    update({ draw, camera, anchors, hot }) {
      const box = svg.getBoundingClientRect();
      cards.forEach((card, i) => {
        const delay = (i % 5) * 0.13 + (i < 5 ? 0 : 0.06);
        card.classList.toggle('in', draw >= delay);
        card.classList.toggle('hot', hot === i);
        const k = Math.min(1, Math.max(0, (draw - delay - 0.3) / 0.45));
        const { path, dot } = leads[i];
        path.classList.toggle('hot', hot === i);
        if (!box.width || svg.parentElement.hidden) return;
        if (!card.getBoundingClientRect().width) return;
        const left = i < 5;
        const t = card._tip.getBoundingClientRect();
        const x0 = t.left - box.left;
        const y0 = t.top - box.top;
        v.copy(anchors[i]).project(camera);
        const x1 = (v.x * 0.5 + 0.5) * box.width;
        const y1 = (0.5 - v.y * 0.5) * box.height;
        const mx = x0 + (left ? 1 : -1) * Math.max(14, Math.abs(x1 - x0) * 0.35);
        path.setAttribute('d', `M${x0.toFixed(1)} ${y0.toFixed(1)}H${mx.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`);
        path.setAttribute('stroke-dashoffset', (1 - k).toFixed(3));
        path.style.visibility = k > 0 ? 'visible' : 'hidden';
        dot.setAttribute('cx', x1.toFixed(1));
        dot.setAttribute('cy', y1.toFixed(1));
        dot.setAttribute('r', k >= 1 ? (hot === i ? 4.5 : 2.6) : 0);
      });
    },
  };
}
