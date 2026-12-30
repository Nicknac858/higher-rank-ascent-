// Ten duos, twenty invited players. `confirmed: true` marks a duo as locked in. A seat stays null until
// its player's name can be shown: put the name in `seats` and it appears on the team's banner, its
// monitors and its lines of text. Until then a confirmed duo reads "Names to come". Never invent one.
const CONFIRMED = { 1: true, 2: true, 3: true, 4: true }; // 2026-12-04: ZB pros confirmed in both seats
export const TEAMS = Array.from({ length: 10 }, (_, i) => {
  const id = i + 1;
  return CONFIRMED[id] ? { id, seats: [null, null], confirmed: true } : { id, seats: [null, null] };
});

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
export const word = (n) => WORDS[n] || String(n);
// how full the field is, in one sentence; every page that says it reads it from here
export function countWords() {
  const n = TEAMS.filter((t) => t.confirmed).length, left = TEAMS.length - n;
  if (!left) return 'All ten teams are confirmed.';
  return `${word(n)} team${n === 1 ? ' is' : 's are'} confirmed, ${word(left).toLowerCase()} spot${left === 1 ? ' is' : 's are'} open.`;
}
export const fillCounts = () => document.querySelectorAll('[data-count]').forEach((e) => { e.textContent = countWords(); });

// Stage angle of each team in degrees (0 = toward the camera). The numbers run round the stage like a
// clock face: 1 at the back left, 5 and 6 side by side at the front, 10 at the back right. So the next
// team is always the next desk.
export const TEAM_ANGLE = [-150, -120, -90, -60, -30, 30, 60, 90, 120, 150];

// Order the stations power up in: front pairs first, sweeping back on both sides.
export const BOOT_ORDER = [4, 5, 3, 6, 2, 7, 1, 8, 0, 9];
