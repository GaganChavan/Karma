// ─── KARMA APP — RANK CONFIG ─────────────────────────────────────────
// Rank = long-term achievement from lifetime XP.
//   • Class rank (E … SSS) is the main badge — Solo Leveling style
//   • Each class carries a Bhagavad Gita title
//   • Ranks 1–100; beyond 100 you keep growing with stars (★1, ★2 …)
// PROVISIONAL: the XP pace (thresholds, STAR_XP) is not final yet.
// Threshold for rank n: round(6 · (n−1)^1.6) XP  (rank 1 = 0 XP).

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

export const MAX_RANK = 100;
export const STAR_XP  = 1000;   // XP per ★ beyond rank 100 (provisional)
export const rankThreshold = (n) => (n <= 1 ? 0 : Math.round(6 * Math.pow(n - 1, 1.6)));

export const getRankInfo = (xp) => {
  const x = Math.max(0, xp || 0);
  let rank = 1;
  while (rank < MAX_RANK && x >= rankThreshold(rank + 1)) rank++;
  const klass = RANK_CLASSES.find(c => rank >= c.from && rank <= c.to) || RANK_CLASSES[0];
  const next  = RANK_CLASSES[RANK_CLASSES.indexOf(klass) + 1] || null;

  // Beyond rank 100: stars
  const maxXP  = rankThreshold(MAX_RANK);
  const stars  = rank === MAX_RANK ? Math.floor((x - maxXP) / STAR_XP) : 0;

  let curMin, nextMin;
  if (rank < MAX_RANK) { curMin = rankThreshold(rank); nextMin = rankThreshold(rank + 1); }
  else                 { curMin = maxXP + stars * STAR_XP; nextMin = curMin + STAR_XP; }

  return {
    rank,
    cls: klass.cls,
    title: klass.title,
    meaning: klass.meaning,
    color: klass.color,
    stars,
    nextClass: next ? { cls: next.cls, title: next.title, atRank: next.from, xpNeeded: Math.max(0, rankThreshold(next.from) - x) } : null,
    xp: xp || 0,
    curMin,
    nextMin,
    xpToNext: nextMin - x,
    nextLabel: rank < MAX_RANK ? `Rank ${rank + 1}` : `★${stars + 1}`,
    progress: (x - curMin) / (nextMin - curMin),
    provisional: true,
  };
};
