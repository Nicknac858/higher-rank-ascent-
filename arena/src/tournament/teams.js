// Ten duos, twenty invited players. A seat stays null until a player is in it: put the name in
// `seats` and the page shows it on the team card and on that station's monitor. `confirmed: true`
// marks the whole duo as locked in (gold-and-aqua banner, CONFIRMED on the monitors).
const CONFIRMED = { 1: true, 2: true, 3: true, 4: true }; // 2026-12-04: ZB pros confirmed in both seats
export const TEAMS = Array.from({ length: 10 }, (_, i) => {
  const id = i + 1;
  return CONFIRMED[id] ? { id, seats: ['ZB Pro', 'ZB Pro'], confirmed: true } : { id, seats: [null, null] };
});

// Stage angle of each team in degrees (0 = toward the camera). Teams 1-5 run down the left side
// from the back of the stage to the front, 6-10 down the right, matching the two card columns.
export const TEAM_ANGLE = [-150, -120, -90, -60, -30, 150, 120, 90, 60, 30];

// Order the stations power up in: front pairs first, sweeping back on both sides.
export const BOOT_ORDER = [4, 9, 3, 8, 2, 7, 1, 6, 0, 5];
