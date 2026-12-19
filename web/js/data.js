// RICOCORE — game data. Pure data only so it can be tested in Node.

export const WORLD_WIDTH = 400;
export const GRID = Object.freeze({
  cols: 7,
  side: 18,
  gap: 6,
  brickH: 21,
  rowGap: 6,
  topOffset: 8,
});
export const BRICK_W = (WORLD_WIDTH - GRID.side * 2 - GRID.gap * (GRID.cols - 1)) / GRID.cols;
export const BRICK_H = GRID.brickH;
export const ROW_STEP = GRID.brickH + GRID.rowGap;

export const RARITY = Object.freeze({
  common: { label: 'COMMON', color: '#7fd8ff', glow: 'rgba(127,216,255,.35)', weight: 10 },
  rare: { label: 'RARE', color: '#b48cff', glow: 'rgba(180,140,255,.4)', weight: 6.2 },
  epic: { label: 'EPIC', color: '#ffc857', glow: 'rgba(255,200,87,.42)', weight: 3.1 },
});

// ---------------------------------------------------------------------------
// Playable cores (characters)
// ---------------------------------------------------------------------------
export const CORES = Object.freeze([
  {
    id: 'nova',
    name: 'NOVA',
    role: 'THE ALL-ROUNDER',
    desc: 'A balanced core with three hearts. Nothing wasted, nothing missing.',
    cost: 0,
    color: '#42f5ff',
    accent: '#7c5cff',
    hearts: 3,
    paddleMul: 1,
    ballSpeedMul: 1,
    scoreMul: 1,
    startBalls: 0,
    pierce: 0,
    startOverdrive: 0,
    stat: { power: 3, speed: 3, control: 3 },
  },
  {
    id: 'vesper',
    name: 'VESPER',
    role: 'TWIN-STAR GUNNER',
    desc: 'Launches one extra orb from the first serve. Two hearts. +12% ball speed. +10% score.',
    cost: 250,
    color: '#ff4fd8',
    accent: '#ffb84d',
    hearts: 2,
    paddleMul: 0.95,
    ballSpeedMul: 1.12,
    scoreMul: 1.1,
    startBalls: 1,
    pierce: 0,
    startOverdrive: 0,
    stat: { power: 4, speed: 4, control: 2 },
  },
  {
    id: 'titan',
    name: 'TITAN',
    role: 'IMMOVABLE BULWARK',
    desc: 'Four hearts and a 30% wider core. The ball moves 10% slower. Score is 10% lower.',
    cost: 650,
    color: '#ffc857',
    accent: '#ff7a3d',
    hearts: 4,
    paddleMul: 1.3,
    ballSpeedMul: 0.9,
    scoreMul: 0.9,
    startBalls: 0,
    pierce: 0,
    startOverdrive: 0,
    stat: { power: 2, speed: 2, control: 5 },
  },
  {
    id: 'wraith',
    name: 'WRAITH',
    role: 'GLASS ASSASSIN',
    desc: 'Two hearts and a slightly smaller core. 30% of hits pierce straight through. +15% score.',
    cost: 1200,
    color: '#9bff5c',
    accent: '#22d3ee',
    hearts: 2,
    paddleMul: 0.9,
    ballSpeedMul: 1,
    scoreMul: 1.15,
    startBalls: 0,
    pierce: 0.3,
    startOverdrive: 0,
    stat: { power: 5, speed: 3, control: 1 },
  },
]);

export function getCore(id) {
  return CORES.find((c) => c.id === id) || CORES[0];
}

// ---------------------------------------------------------------------------
// Mutations (in-run upgrades)
// ---------------------------------------------------------------------------
export const UPGRADES = Object.freeze({
  twin: {
    id: 'twin', name: 'TWIN FLARE', rarity: 'epic', max: 2, icon: 'twin',
    desc: '+1 orb on every serve.', tag: 'MULTIBALL',
  },
  heavy: {
    id: 'heavy', name: 'HEAVY CORE', rarity: 'rare', max: 2, icon: 'heavy',
    desc: '+1 damage on every hit.', tag: 'DAMAGE',
  },
  wide: {
    id: 'wide', name: 'WIDE CORE', rarity: 'common', max: 3, icon: 'wide',
    desc: '+16 width to your core.', tag: 'CONTROL',
  },
  shatter: {
    id: 'shatter', name: 'SHATTER', rarity: 'rare', max: 2, icon: 'shatter',
    desc: '+25% chance to pierce a brick instead of bouncing.', tag: 'PIERCE',
  },
  volt: {
    id: 'volt', name: 'VOLT CORE', rarity: 'common', max: 2, icon: 'volt',
    desc: '+18% core movement speed. +8% score.', tag: 'TEMPO',
  },
  scav: {
    id: 'scav', name: 'SCAVENGER', rarity: 'common', max: 2, icon: 'gem',
    desc: '+40% shards. 1 in 5 hits on any brick can shake loose a shard.', tag: 'SHARDS',
  },
  heart: {
    id: 'heart', name: 'EXTRA HEART', rarity: 'epic', max: 2, icon: 'heart',
    desc: '+1 maximum heart. Heal 1 heart now.', tag: 'SURVIVAL',
  },
  magnet: {
    id: 'magnet', name: 'MAGNET CORE', rarity: 'common', max: 2, icon: 'magnet',
    desc: 'Pull shards in from much farther away.', tag: 'SHARDS',
  },
  crit: {
    id: 'crit', name: 'CRITICAL MASS', rarity: 'rare', max: 3, icon: 'crit',
    desc: '+12% chance to deal double damage.', tag: 'DAMAGE',
  },
  aegis: {
    id: 'aegis', name: 'AEGIS', rarity: 'epic', max: 2, icon: 'shield',
    desc: 'Start each sector with 1 shield. It blocks 1 drain.', tag: 'SURVIVAL',
  },
  overclk: {
    id: 'overclk', name: 'OVERCLOCK', rarity: 'rare', max: 2, icon: 'clock',
    desc: 'Overdrive lasts 2.5s longer and charges 25% faster.', tag: 'OVERDRIVE',
  },
  tesla: {
    id: 'tesla', name: 'TESLA LINK', rarity: 'rare', max: 2, icon: 'tesla',
    desc: 'Every 8-combo zaps a random brick for 1 damage.', tag: 'CHAIN',
  },
  fission: {
    id: 'fission', name: 'FISSION', rarity: 'rare', max: 2, icon: 'bomb',
    desc: 'Bricks have a 14% chance to explode when destroyed.', tag: 'CHAOS',
  },
  surge: {
    id: 'surge', name: 'SURGE', rarity: 'common', max: 99, icon: 'surge',
    desc: '+12% score and +25 shards. Repeatable.', tag: 'BOOST',
  },
});

export const UPGRADE_ORDER = Object.freeze([
  'twin', 'heavy', 'wide', 'shatter', 'volt', 'scav', 'heart', 'magnet',
  'crit', 'aegis', 'overclk', 'tesla', 'fission', 'surge',
]);

// ---------------------------------------------------------------------------
// Lab (permanent upgrades bought with shards)
// ---------------------------------------------------------------------------
export const PERKS = Object.freeze([
  {
    id: 'hull', name: 'REINFORCED HULL', icon: 'heart', max: 1,
    desc: '+1 starting heart on every run.', costs: [350],
  },
  {
    id: 'kinetic', name: 'KINETIC TUNING', icon: 'crit', max: 3,
    desc: '+10% score per level.', costs: [250, 500, 900],
  },
  {
    id: 'fortune', name: 'SHARD LENS', icon: 'gem', max: 3,
    desc: '+20% shards per level.', costs: [200, 450, 800],
  },
  {
    id: 'charge', name: 'PRIME CHARGE', icon: 'volt', max: 2,
    desc: 'Begin each run with 25% Overdrive.', costs: [300, 600],
  },
  {
    id: 'revive', name: 'SECOND WIND', icon: 'shield', max: 1,
    desc: 'Revive once per run with 1 heart.', costs: [900],
  },
]);

export function getPerk(id) {
  return PERKS.find((p) => p.id === id);
}

// ---------------------------------------------------------------------------
// Sector layouts. Characters:
//   # normal   A armored   C crystal (drops shards)   B bomb (area blast)
// Boss sectors use BOSS_LAYOUT; the empty middle lane lets the boss patrol.
// ---------------------------------------------------------------------------
export const NORMAL_LAYOUTS = Object.freeze([
  {
    id: 'first_light', name: 'FIRST LIGHT', rows: [
      '#######',
      '#C###C#',
      '#######',
      '###B###',
    ],
  },
  {
    id: 'twin_gate', name: 'TWIN GATE', rows: [
      'AA...AA',
      '##.#.##',
      '##.#.##',
      '#C.#.C#',
      '##.#.##',
    ],
  },
  {
    id: 'chevron', name: 'CHEVRON', rows: [
      'AA###AA',
      '.##C##.',
      '..###..',
      '...#...',
      '..BCB..',
    ],
  },
  {
    id: 'diamond', name: 'DEEP DIAMOND', rows: [
      '...#...',
      '..#C#..',
      '.##B##.',
      '###C###',
      '.A###A.',
      '..#C#..',
      '...#...',
    ],
  },
  {
    id: 'fortress', name: 'FORTRESS', rows: [
      '#######',
      '#A###A#',
      '#C#B#C#',
      '#A###A#',
      '.#####.',
    ],
  },
  {
    id: 'pulse', name: 'PULSE WAVE', rows: [
      '##.#.##',
      '.##.##.',
      '#C#B#C#',
      '.##A##.',
      '##.#.##',
    ],
  },
  {
    id: 'crown', name: 'BROKEN CROWN', rows: [
      '#..#..#',
      '##.#.##',
      '#C###C#',
      '##ABA##',
      '.#####.',
    ],
  },
  {
    id: 'prism', name: 'PRISM ENGINE', rows: [
      '#C###C#',
      '##A#A##',
      '#.###.#',
      '##ABA##',
      '.#C#C#.',
    ],
  },
  {
    id: 'vortex', name: 'VORTEX', rows: [
      '###.###',
      '#A#.#A#',
      '##CBC##',
      '#A#.#A#',
      '###.###',
    ],
  },
]);

export const BOSS_LAYOUT = Object.freeze([
  'AA...AA',
  '##...##',
  '##...##',
  '.#CBC#.',
]);

export const BOSS_NAMES = Object.freeze([
  'THE WARDEN', 'THE ARCHON', 'THE NULL KING', 'OMEGA SENTINEL', 'THE DEVOURER',
]);

export const HEART_BASE = 3;

/** Returns a deterministic sector blueprint for a 1-based level. */
export function getSectorBlueprint(level) {
  const lv = Math.max(1, Math.floor(level));
  const isBoss = lv % 5 === 0;
  if (isBoss) {
    const tier = Math.floor(lv / 5);
    const name = BOSS_NAMES[(tier - 1) % BOSS_NAMES.length];
    return {
      level: lv,
      isBoss: true,
      id: 'boss',
      name,
      rows: BOSS_LAYOUT,
      bossHp: 18 + tier * 28,
      bossTier: tier,
    };
  }
  const index = (lv - 1 - Math.floor(lv / 5)) % NORMAL_LAYOUTS.length;
  const layout = NORMAL_LAYOUTS[index];
  return {
    level: lv,
    isBoss: false,
    id: layout.id,
    name: layout.name,
    rows: layout.rows,
    bossHp: 0,
    bossTier: 0,
  };
}

// ---------------------------------------------------------------------------
// SVG icons (inline, stroke based)
// ---------------------------------------------------------------------------
const svg = (body) =>
  `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = Object.freeze({
  twin: svg('<circle cx="15" cy="26" r="6.5"/><circle cx="33" cy="22" r="6.5"/><path d="M15 12v7.5M15 32.5V40M33 8v7.5M33 28.5V40M6 18l4 3M42 34l-4-3"/>'),
  heavy: svg('<path d="M9 12l15 12 15-12M9 23l15 12 15-12M9 34l15 6 15-6"/>'),
  wide: svg('<path d="M7 24h34M7 24l8-8M7 24l8 8M41 24l-8-8M41 24l-8 8"/><circle cx="24" cy="24" r="3.4" fill="currentColor" stroke="none"/>'),
  shatter: svg('<path d="M24 5l2 12 10-7-6 11 13 3-13 3 6 11-10-7-2 12-2-12-10 7 6-11L5 24l13-3-6-11 10 7z"/>'),
  volt: svg('<path d="M28 4L9 27h12l-2 17 20-26H27z" fill="currentColor" fill-opacity=".14"/>'),
  gem: svg('<path d="M24 5l9 8 9-2-7 28H13L6 11l9 2z"/><path d="M6 11h36M15 11l9 28 9-28M24 5l-9 6M24 5l9 6"/>'),
  heart: svg('<path d="M24 41S6 30.5 6 17.5A9.5 9.5 0 0 1 24 11a9.5 9.5 0 0 1 18 6.5C42 30.5 24 41 24 41z" fill="currentColor" fill-opacity=".13"/>'),
  magnet: svg('<path d="M12 8v16a12 12 0 0 0 24 0V8h-8v16a4 4 0 0 1-8 0V8zM12 16h8M28 16h8"/>'),
  crit: svg('<circle cx="24" cy="24" r="13"/><path d="M24 4v9M24 35v9M4 24h9M35 24h9"/><circle cx="24" cy="24" r="3.2" fill="currentColor" stroke="none"/>'),
  shield: svg('<path d="M24 5l15 6v11c0 10-7 17-15 21-8-4-15-11-15-21V11z" fill="currentColor" fill-opacity=".1"/><path d="M16.5 24l5.2 5.2 9.8-11"/>'),
  clock: svg('<circle cx="24" cy="24" r="17"/><path d="M24 13v11l8 5M24 4v3M24 41v3M4 24h3M41 24h3"/>'),
  tesla: svg('<circle cx="8" cy="11" r="3.2" fill="currentColor" stroke="none"/><circle cx="40" cy="37" r="3.2" fill="currentColor" stroke="none"/><path d="M11 12l11 2-7 8 13 1-5 9 14 5"/>'),
  bomb: svg('<circle cx="21" cy="29" r="12" fill="currentColor" fill-opacity=".1"/><path d="M29 20l6-6M35 14l4 1-1-4M38 8l4 4M9 28l4 4M16 17l-4-4"/>'),
  surge: svg('<path d="M9 25l15-12 15 12M9 36l15-12 15 12"/><path d="M24 27V6"/>'),
  pause: svg('<rect x="14" y="10" width="6" height="28" rx="2" fill="currentColor" stroke="none"/><rect x="28" y="10" width="6" height="28" rx="2" fill="currentColor" stroke="none"/>'),
  soundOn: svg('<path d="M8 19v10h8l10 8V11L16 19z" fill="currentColor" fill-opacity=".14"/><path d="M32 17a10 10 0 0 1 0 14M37 11a18 18 0 0 1 0 26"/>'),
  soundOff: svg('<path d="M8 19v10h8l10 8V11L16 19z" fill="currentColor" fill-opacity=".14"/><path d="M33 18l10 12M43 18L33 30"/>'),
  lock: svg('<rect x="10" y="21" width="28" height="20" rx="5"/><path d="M16 21v-6a8 8 0 0 1 16 0v6"/><circle cx="24" cy="31" r="2.4" fill="currentColor" stroke="none"/>'),
  arrowLeft: svg('<path d="M39 24H9M9 24l10-10M9 24l10 10"/>'),
  play: svg('<path d="M14 8l26 16-26 16z" fill="currentColor" stroke="none"/>'),
  close: svg('<path d="M10 10l28 28M38 10L10 38"/>'),
  info: svg('<circle cx="24" cy="24" r="18"/><path d="M24 22v12"/><circle cx="24" cy="15" r="1.8" fill="currentColor" stroke="none"/>'),
  spark: svg('<path d="M24 4l5 15 15 5-15 5-5 15-5-15-15-5 15-5z" fill="currentColor" fill-opacity=".15"/>'),
});

// ---------------------------------------------------------------------------
// Visual constants shared by render and UI
// ---------------------------------------------------------------------------
export const BRICK_COLORS = Object.freeze([
  '#35e7ff', '#7b6cff', '#ff4fd8', '#ffb44a', '#92ff5b', '#40b8ff', '#ff7382',
]);

export const TYPE_SCORE = Object.freeze({
  normal: 25,
  armored: 45,
  crystal: 40,
  bomb: 55,
  boss: 500,
});

export const PENTATONIC = Object.freeze([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31]);
