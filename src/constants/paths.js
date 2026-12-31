// ─── KARMA APP — THE FOUR PATHS ──────────────────────────────────────
// A habit's category decides its path. Path XP = the XP that path's
// habits earned (same xp_log entries as total XP — no new calculation).
// XP not tied to one habit (showed up, perfect day) is "Whole-day".
//   Spiritual + Intellectual + Physical + Conscious + Whole-day = total XP
// "Bal buddhi vidya dehu mohi, harahu kalesa bikaar" — Hanuman Chalisa

export const PATHS = [
  { key: 'spiritual',    name: 'Bhakti', english: 'Spiritual',    icon: '🕉️', color: '#BF5AF2' },
  { key: 'intellectual', name: 'Vidya',  english: 'Intellectual', icon: '📚', color: '#0A84FF' },
  { key: 'physical',     name: 'Bala',   english: 'Physical',     icon: '💪', color: '#30D158' },
  { key: 'conscious',    name: 'Sanyam', english: 'Conscious',    icon: '🔥', color: '#FF453A' },
];
export const PATH_BY_KEY = Object.fromEntries(PATHS.map(p => [p.key, p]));
export const PATH_TARGET = 1000;   // Home bar fills to 1000 XP; beyond that it stays full
export const PATH_LINE   = 'Bal buddhi vidya dehu mohi, harahu kalesa bikaar';
