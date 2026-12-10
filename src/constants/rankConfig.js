// ─── KARMA APP — LEVEL & RANK CONFIG ─────────────────────────────────
// Level  = 1 … 100, from lifetime XP. Level 100 is the end — no stars.
// Rank   = the badge (Solo Leveling style): E, D, C, B, A, S, then
//          "Shadow King" (SS) and "Shadow Monarch" (SSS) shown by name.
// Title  = Bhagavad Gita title, changes every 10 levels (Level 100 has its own).
//
// XP to reach level n:  round(6 · (n − 1) ^ 1.6)
//   ^1.6 → each level costs a little more than the one before
//   × 6  → overall pace (Level 2 ≈ day one, Level 100 = 9,358 XP)
// PROVISIONAL: 6 and 1.6 are tuned in the pace discussion.
//
// Level protection (hysteresis): you drop a level only when XP falls
// below the START of the level beneath you. So the level shown is never
// more than one above what XP alone gives. Climbing works as normal.
// The held level is stored in settings.level_held (see habitService).

export const MAX_LEVEL = 100;
export const levelThreshold = (n) => (n <= 1 ? 0 : Math.round(6 * Math.pow(n - 1, 1.6)));

// Rank badge — `name` set → badge shows the name only (no "RANK" label)
export const RANKS = [
  { cls: 'E',   from:  1, to:  10, color: '#8E8E93' },
  { cls: 'D',   from: 11, to:  20, color: '#AC8E68' },
  { cls: 'C',   from: 21, to:  35, color: '#30D158' },
  { cls: 'B',   from: 36, to:  50, color: '#0A84FF' },
  { cls: 'A',   from: 51, to:  65, color: '#BF5AF2' },
  { cls: 'S',   from: 66, to:  80, color: '#FF9F0A' },
  { cls: 'SS',  from: 81, to:  95, color: '#F5A623', name: 'Shadow King' },
  { cls: 'SSS', from: 96, to: 100, color: '#FFD60A', name: 'Shadow Monarch' },
];

// Gita title — every 10 levels; Level 100 alone is Jitendriya
export const LEVEL_TITLES = [
  { from:   1, to:  10, title: 'Jijnasu',      meaning: 'One who seeks to know' },
  { from:  11, to:  20, title: 'Shraddhavan',  meaning: 'One with faith' },
  { from:  21, to:  30, title: 'Abhyasi',      meaning: 'One who practises' },
  { from:  31, to:  40, title: 'Sadhaka',      meaning: 'Disciplined practitioner' },
  { from:  41, to:  50, title: 'Vairagi',      meaning: 'One with detachment' },
  { from:  51, to:  60, title: 'Tapasvi',      meaning: 'One who endures the heat' },
  { from:  61, to:  70, title: 'Yukta',        meaning: 'The integrated one' },
  { from:  71, to:  80, title: 'Karma Yogi',   meaning: 'Acts without clinging to results' },
  { from:  81, to:  90, title: 'Sthitaprajna', meaning: 'Of steady wisdom' },
  { from:  91, to:  99, title: 'Samadarshi',   meaning: 'One who sees all with an equal eye' },
  { from: 100, to: 100, title: 'Jitendriya',   meaning: 'Master of the senses' },
];

/* DISABLED 2026-12-10 — replaced by RANKS + LEVEL_TITLES (titles every 10 levels, no stars)
export const RANK_CLASSES = [
  { cls: 'E',   from:  1, to:  10, title: 'Jijnasu',      meaning: 'One who seeks to know',            color: '#8E8E93' },
  { cls: 'D',   from: 11, to:  20, title: 'Shraddhavan',  meaning: 'One with faith',                   color: '#AC8E68' },
  { cls: 'C',   from: 21, to:  35, title: 'Abhyasi',      meaning: 'One who practises',                color: '#30D158' },
  { cls: 'B',   from: 36, to:  50, title: 'Sadhaka',      meaning: 'Disciplined practitioner',         color: '#0A84FF' },
  { cls: 'A',   from: 51, to:  65, title: 'Tapasvi',      meaning: 'One who endures the heat',         color: '#BF5AF2' },
  { cls: 'S',   from: 66, to:  80, title: 'Karma Yogi',   meaning: 'Acts without clinging to results', color: '#FF9F0A' },
  { cls: 'SS',  from: 81, to:  95, title: 'Sthitaprajna', meaning: 'Of steady wisdom',                 color: '#F5A623' },
  { cls: 'SSS', from: 96, to: 100, title: 'Jitendriya',   meaning: 'Master of the senses',             color: '#FFD60A' },
];
export const STAR_XP = 1000;   // XP per ★ beyond rank 100
*/

export const rankFor  = (level) => RANKS.find(r => level >= r.from && level <= r.to) || RANKS[0];
export const titleFor = (level) => LEVEL_TITLES.find(t => level >= t.from && level <= t.to) || LEVEL_TITLES[0];

// Level from XP alone
export const levelFromXP = (xp) => {
  const x = Math.max(0, xp || 0);
  let n = 1;
  while (n < MAX_LEVEL && x >= levelThreshold(n + 1)) n++;
  return n;
};

// Level after protection: never more than one above the XP level.
export const heldLevel = (xp, prevHeld) => {
  const lv = levelFromXP(xp);
  const prev = parseInt(prevHeld, 10);
  if (!prev || prev <= lv) return lv;
  return Math.min(prev, lv + 1, MAX_LEVEL);
};

export const getLevelInfo = (xp, prevHeld = null) => {
  const x       = Math.max(0, xp || 0);
  const level   = heldLevel(x, prevHeld);
  const earned  = levelFromXP(x);
  const holding = level > earned;                 // inside the protection cushion
  const max     = level === MAX_LEVEL && !holding;
  const rank    = rankFor(level);
  const t       = titleFor(level);

  const curMin   = levelThreshold(level);
  const nextMin  = level < MAX_LEVEL ? levelThreshold(level + 1) : curMin;
  const dropBelow = level > 1 ? levelThreshold(level - 1) : 0;   // XP under this → lose a level

  const nextRank  = RANKS[RANKS.indexOf(rank) + 1] || null;
  const nextTitle = LEVEL_TITLES[LEVEL_TITLES.indexOf(t) + 1] || null;

  let progress, label;
  if (holding) {
    // bar = how much of the cushion is left
    progress = (x - dropBelow) / Math.max(1, curMin - dropBelow);
    label    = `Holding Level ${level} · ${curMin - x} XP to secure it`;
  } else if (max) {
    progress = 1;
    label    = 'Highest level reached';
  } else {
    progress = (x - curMin) / (nextMin - curMin);
    label    = `Level ${level + 1} in ${nextMin - x} XP`;
  }

  return {
    level, earned, holding, max,
    rank: rank.cls,
    badge: rank.name || rank.cls,       // what the badge shows
    badgeIsName: !!rank.name,           // name badges have no "RANK" label
    color: rank.color,
    title: t.title,
    meaning: t.meaning,
    xp: xp || 0,
    curMin, nextMin, dropBelow,
    xpToNext: max ? 0 : nextMin - x,
    progress: Math.min(1, Math.max(0, progress)),
    label,
    nextRank:  nextRank  ? { cls: nextRank.cls,  badge: nextRank.name || nextRank.cls, atLevel: nextRank.from,  xpNeeded: Math.max(0, levelThreshold(nextRank.from) - x) } : null,
    nextTitle: nextTitle ? { title: nextTitle.title, atLevel: nextTitle.from, xpNeeded: Math.max(0, levelThreshold(nextTitle.from) - x) } : null,
    provisional: true,
  };
};
