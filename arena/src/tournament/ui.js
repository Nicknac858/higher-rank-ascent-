// The page's side of the lineup. In 3D the lineup is ten LED banners (banners.js); here each one gets a real,
// see-through button laid exactly over it, so it can be pointed at, clicked, tabbed to and read aloud.
// On phones the buttons sit in a strip that scrolls sideways, and the strip's position is what moves
// the camera round the banners. Without 3D the same buttons are drawn as a plain list of teams.
import { TEAMS, word } from './teams.js';
import { TEAM_KITS } from '../gear/esports.js';

const openCount = (team) => team.seats.filter((s) => !s).length;
export const kitCss = (i) => `#${TEAM_KITS[i % TEAM_KITS.length].toString(16).padStart(6, '0')}`;
// what the bar says before a banner is picked out
export function lineupWords() {
  const n = TEAMS.filter((t) => t.confirmed).length, left = TEAMS.length - n;
  return { num: String(TEAMS.length), head: 'The lineup', line: `${word(n)} confirmed${left ? `, ${word(left).toLowerCase()} open` : ''}. Pick a banner.` };
}

export function teamSummary(team) {
  const names = team.seats.filter(Boolean).join(' + ');
  if (team.confirmed) return names || 'Confirmed. Names to come.';
  const open = openCount(team);
  if (open === 2) return 'Two seats open. Invite only.';
  if (open === 1) return `${names} + one seat open.`;
  return names;
}

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export function buildGrid({ onHover, onPick, onSwipe, onScroll = () => {} }) {
  const strip = document.querySelector('.lineup');
  const list = strip.querySelector('.grid');
  const cards = TEAMS.map((team, i) => {
    const li = el('li');
    li.style.setProperty('--kit', kitCss(i));
    const card = el('button', team.confirmed ? 'card confirmed' : 'card');
    card.type = 'button';
    const words = el('span', 'words');
    words.ariaHidden = 'true';
    words.append(el('strong', '', String(team.id).padStart(2, '0')), ' ', el('span', '', team.confirmed && !team.seats.some(Boolean) ? 'Confirmed, names to come' : team.seats.map((s) => s || 'Seat open').join(', ')));
    card.append(words);
    // begins with the words on show, so saying them out loud finds the button
    card.setAttribute('aria-label', `${words.textContent}. Team ${team.id}, go to this station.`);
    card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') onHover(i); });
    card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') onHover(-1); });
    card.addEventListener('focus', () => { if (card.matches(':focus-visible')) { onHover(i); if (swiping()) centre(i, 'smooth'); } });
    card.addEventListener('blur', () => onHover(-1));
    card.addEventListener('click', () => onPick(i));
    li.append(card);
    list.append(li);
    return card;
  });

  const swiping = () => getComputedStyle(strip).overflowX === 'auto';
  const pitch = () => (cards[9].parentElement.offsetLeft - cards[0].parentElement.offsetLeft) / 9 || 1;
  function centre(i, behavior = 'instant') { if (swiping()) strip.scrollTo({ left: i * pitch(), behavior }); }
  let at = -1;
  strip.addEventListener('scroll', () => {
    if (!swiping()) return;
    onScroll(Math.min(9, Math.max(0, strip.scrollLeft / pitch())));
    const k = Math.min(9, Math.max(0, Math.round(strip.scrollLeft / pitch())));
    if (k !== at) { at = k; onSwipe(k); }
  }, { passive: true });

  return {
    cards,
    swiping,
    // the slider moves the strip: its snapping waits until the slider is at rest
    scrub(f) { if (swiping()) { strip.style.scrollSnapType = 'none'; strip.scrollLeft = f * pitch(); } },
    settle() { strip.style.scrollSnapType = ''; },
    centre,
    // how far along the strip the thumb is: 0 = team 1, 9 = team 10
    place: () => Math.min(9, Math.max(0, strip.scrollLeft / pitch())),
    // lay each button over its banner
    fit(i, r) {
      const s = cards[i].parentElement.style;
      if (!r) { s.visibility = 'hidden'; return; }
      s.visibility = '';
      s.left = `${r[0].toFixed(1)}px`; s.top = `${r[1].toFixed(1)}px`; s.width = `${r[2].toFixed(1)}px`; s.height = `${r[3].toFixed(1)}px`;
    },
  };
}
