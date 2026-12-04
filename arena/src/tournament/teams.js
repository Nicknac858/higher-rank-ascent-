// Ten duos, twenty invited players. Names stay null until a player confirms: put the name in
// `seats` and the page shows it on the team card and on that station's monitor.
export const TEAMS = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, seats: [null, null] }));

// Stage angle of each team in degrees (0 = toward the camera). Teams 1-5 run down the left side
// from the back of the stage to the front, 6-10 down the right, matching the two card columns.
export const TEAM_ANGLE = [-150, -120, -90, -60, -30, 150, 120, 90, 60, 30];

// Order the stations power up in: front pairs first, sweeping back on both sides.
export const BOOT_ORDER = [4, 9, 3, 8, 2, 7, 1, 6, 0, 5];
