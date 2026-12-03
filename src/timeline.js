// The whole page is one camera journey. Scroll progress is expressed in "u" units:
// 1 u ≈ one viewport height of scrolling. Everything (camera, hologram, text panels)
// reads from the same u value so the 3D world and the copy always stay in sync.

export const PLANET_COUNT = 8;

export const TOUR_START = 5.5; // camera leaves the hologram overview and dives to planet 01
export const STEP = 1.0; // scroll length per planet
export const TRAVEL = 0.45; // part of each step spent flying between planets

export const planetArrive = (i) => TOUR_START + i * STEP + TRAVEL;
export const planetLeave = (i) => TOUR_START + (i + 1) * STEP;

export const TOUR_END = planetLeave(PLANET_COUNT - 1); // 13.5
export const WHY_ARRIVE = TOUR_END + 1.0; // camera settles above the whole system
export const U_TOTAL = WHY_ARRIVE + 1.5;

// Chapters for the side rail + HUD readout. `from` = where the chapter starts, `jump` = where a click lands.
export const CHAPTERS = [
  { id: 'hero', num: '01', label: 'الرئيسية', deck: 'DECK 01 · BRIDGE', from: 0, jump: 0 },
  { id: 'about', num: '02', label: 'معنى كون', deck: 'DECK 02 · CORRIDOR', from: 1.7, jump: 2.62 },
  { id: 'services', num: '03', label: 'الكواكب الثمانية', deck: 'DECK 03 · HOLO CHAMBER', from: 3.85, jump: 4.98 },
  { id: 'why', num: '04', label: 'ليش كون؟', deck: 'DECK 04 · GRAVITY CORE', from: TOUR_END + 0.25, jump: WHY_ARRIVE + 0.3 },
];

// [fadeInStart, fadeInEnd, fadeOutStart, fadeOutEnd] for each text panel
export const PANEL_WINDOWS = {
  hero: [-1, -0.5, 0.4, 0.66],
  about: [1.95, 2.3, 3.0, 3.32],
  services: [4.42, 4.75, 5.3, 5.62],
  why: [WHY_ARRIVE - 0.42, WHY_ARRIVE + 0.02, 1e9, 1e9],
};
for (let i = 0; i < PLANET_COUNT; i++) {
  PANEL_WINDOWS[`planet-${i}`] = [planetArrive(i) - 0.22, planetArrive(i) + 0.02, planetLeave(i) - 0.04, planetLeave(i) + 0.16];
}

export const jumpTarget = (key) => {
  if (key.startsWith('planet-')) return planetArrive(Number(key.slice(7))) + 0.2;
  const c = CHAPTERS.find((ch) => ch.id === key);
  return c ? c.jump : 0;
};

// ---------- tiny math helpers ----------
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutBack = (t) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** 0 → ramps to 1 over [a,b], holds, ramps back to 0 over [c,d] */
export function window01(u, [a, b, c, d]) {
  if (u <= a || u >= d) return 0;
  if (u < b) return smoothstep(a, b, u);
  if (u <= c) return 1;
  return 1 - smoothstep(c, d, u);
}
