// ─── KARMA APP — SYSTEM INTELLIGENCE ENGINE ──────────────────────────
// Powers the System Dashboard (Solo Leveling–style status window).
//
// One data load (habits, check-ins, moods, slips, misses for the last
// ~9 weeks of the current season) → eight engines computed in memory:
//
//   1. Karma Intelligence            — karma / momentum + trend, Hunter Rank
//   2. Behaviour Analysis Engine     — status mix, honesty, recovery, Hunter Class
//   3. Habit Consistency Intelligence— per-habit rate, streak, stability, trend
//   4. Context Intelligence          — weekday, time-of-day, category, energy
//   5. Behavioural Pattern Intel     — triggers, miss reasons, keystone, streak wall
//   6. Personal Progress Intelligence— 8-week curve, level, season totals
//   7. Recommendation Intelligence   — rule-based [SYSTEM] directives
//   8. Total Intelligence Engine     — weighted Power Score + grade + verdict
//
// Rules shared with the rest of the app:
// - opportunities = check-in RECORDS (counts = 1, not 'skipped'); today only
//   what's been logged — identical to getKarmaScore() / getStreak()
// - success = 'done' | 'resisted'; 'auto_skipped' = unlogged past day = fail
// - past days are never re-judged with today's schedule / pause / travel state

import { getDatabase }                  from '../database/database';
import { getSetting, getStreak }        from '../database/habitService';
import { getSeasonStart, getKarmaTitle, getKarmaScore, getCurrentLevel } from './gamificationService';
import { generateInsights }             from './insightsService';
import { TRIGGER_OPTIONS, MISS_REASONS } from '../database/moodService';
import { APP_BIRTH, GOAL_NAME, DEFAULT_NAME } from '../constants/appConfig';
import { isScheduledOn } from '../utils/schedule';

const HISTORY_DAYS = 63; // 9 weeks: two 30-day karma windows + slack

// ── Date helpers (local time — never toISOString) ─────────────────────
const _ld = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};
const _addDays = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return _ld(d); };
const _range = (from, to) => {
  const out = [];
  const d = new Date(from + 'T00:00:00');
  const end = new Date(to + 'T00:00:00');
  while (d <= end) { out.push(_ld(d)); d.setDate(d.getDate() + 1); }
  return out;
};
const _appDay = (ds) => { const j = new Date(ds + 'T00:00:00').getDay(); return j === 0 ? 7 : j; };
const _isScheduledOn = (habit, ds) => isScheduledOn(habit, ds);  // utils/schedule.js
const _pct = (k, n) => (n > 0 ? Math.round((k / n) * 100) : null);
const _rate = (cells) => {
  const n = cells.length;
  const k = cells.filter(c => c.ok).length;
  return { n, k, pct: _pct(k, n) };
};
const _groupBy = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); (m[k] = m[k] || []).push(x); return m; }, {});
const _median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

// ── Solo Leveling tables ──────────────────────────────────────────────
// Hunter Rank is earned from the 30-day Karma Score (same bands as Karma Titles).
export const HUNTER_RANKS = [
  { rank: 'E', min:   0, color: '#8E8E93', label: 'E-Rank Hunter' },
  { rank: 'D', min: 300, color: '#30D158', label: 'D-Rank Hunter' },
  { rank: 'C', min: 500, color: '#0A84FF', label: 'C-Rank Hunter' },
  { rank: 'B', min: 650, color: '#BF5AF2', label: 'B-Rank Hunter' },
  { rank: 'A', min: 800, color: '#FF9F0A', label: 'A-Rank Hunter' },
  { rank: 'S', min: 930, color: '#FFD60A', label: 'S-Rank Hunter' },
];
const _rankFor = (karma) => {
  let idx = 0;
  HUNTER_RANKS.forEach((r, i) => { if (karma >= r.min) idx = i; });
  const cur = HUNTER_RANKS[idx];
  const next = HUNTER_RANKS[idx + 1] || null;
  const progress = next ? Math.max(0, Math.min(1, (karma - cur.min) / (next.min - cur.min))) : 1;
  return { ...cur, next, progress, pointsToNext: next ? Math.max(0, next.min - karma) : 0 };
};

/* DISABLED 2026-12-10 — separate level curve; now uses Level 1–100 (rankConfig)
// Numeric player level from XP: level n starts at 10·(n−1)² XP.
const _levelFor = (xp) => {
  const x = Math.max(0, xp);
  const level = Math.floor(Math.sqrt(x / 10)) + 1;
  const curMin = 10 * (level - 1) ** 2;
  const nextMin = 10 * level ** 2;
  return { level, xp, curMin, nextMin, progress: (x - curMin) / (nextMin - curMin), debt: xp < 0 ? -xp : 0 };
};
*/

const _grade = (score) =>
  score >= 90 ? 'S' : score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : score >= 35 ? 'D' : 'E';

const STAT_DEFS = [
  { key: 'STR', label: 'Strength',     source: 'physical',     color: '#30D158', desc: 'Physical habits' },
  { key: 'INT', label: 'Intelligence', source: 'intellectual', color: '#0A84FF', desc: 'Mind & learning' },
  { key: 'SPI', label: 'Spirit',       source: 'spiritual',    color: '#BF5AF2', desc: 'Soul practices' },
  { key: 'WIL', label: 'Willpower',    source: 'conscious',    color: '#FF453A', desc: 'Habits overcome' },
  { key: 'VIT', label: 'Vitality',     source: 'recovery',     color: '#FF9F0A', desc: 'Bounce-back after a miss' },
];

const TIME_LABELS = { morning: '🌅 Morning', afternoon: '☀️ Afternoon', evening: '🌙 Evening', anytime: '☸ Anytime' };
const CATEGORY_LABELS = { spiritual: '🕉️ Spiritual', intellectual: '📚 Intellectual', physical: '💪 Physical', conscious: '🔥 Conscious' };
const DAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_LONG = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// ══════════════════════════════════════════════════════════════════════
export const getSystemDashboard = async () => {
  const db = await getDatabase();
  const today = _ld(new Date());
  const yesterday = _addDays(today, -1);
  const seasonStart = await getSeasonStart();
  const floor = seasonStart > APP_BIRTH ? seasonStart : APP_BIRTH;
  const lookback = _addDays(today, -(HISTORY_DAYS - 1));
  const from = lookback > floor ? lookback : floor;

  // ── Load ────────────────────────────────────────────────────────────
  const [habitsAll, checkins, moods, misses, seasonWinsRow, xpStr, alterEgo, wfoStr, goalName] = await Promise.all([
    // ALL habits (archived/paused too) so their past opportunities keep their names
    db.getAllAsync('SELECT * FROM habits ORDER BY sort_order ASC, created_at ASC'),
    db.getAllAsync('SELECT habit_id, date, status, counts FROM checkins WHERE date >= ? AND date <= ?', [from, today]),
    db.getAllAsync('SELECT date, time_of_day, mood, energy FROM mood_logs WHERE date >= ?', [from]),
    db.getAllAsync("SELECT habit_id, reason FROM miss_logs WHERE date >= ? AND status = 'missed'", [from]),
    db.getFirstAsync("SELECT COUNT(*) AS c FROM checkins WHERE date >= ? AND status IN ('done','resisted')", [floor]),
    getSetting('total_xp'),
    getSetting('alter_ego'),
    getSetting('wfo_mode'),
    getSetting('goal_name'),
  ]);
  let slips = [];
  try {
    slips = await db.getAllAsync(
      'SELECT habit_id, date, trigger, time_of_day, mood_before, hours_slept FROM slip_triggers WHERE date >= ?', [from]
    ) || [];
  } catch {
    slips = await db.getAllAsync('SELECT habit_id, date, trigger FROM slip_triggers WHERE date >= ?', [from]) || [];
  }

  const wfoMode = wfoStr === 'true';
  const habitById = {};
  (habitsAll || []).forEach(h => { habitById[h.id] = h; });
  // Active habits: today's quest + the consistency list
  const habits = (habitsAll || []).filter(h => h.is_active && !h.is_paused);
  const totalXP = parseInt(xpStr || '0', 10) || 0;

  // ── Cells = opportunity RECORDS (same rule as Karma / streaks) ──────
  // counts = 1, not an intentional skip; today only what's been logged.
  const statusMap = {};
  const cells = [];
  for (const c of (checkins || [])) {
    statusMap[`${c.habit_id}|${c.date}`] = c.status;
    const h = habitById[c.habit_id];
    if (!h || c.counts === 0 || c.status === 'skipped') continue;
    const isToday = c.date === today;
    if (isToday && c.status === 'auto_skipped') continue;
    cells.push({ h, hid: h.id, date: c.date, st: c.status, ok: c.status === 'done' || c.status === 'resisted', isToday });
  }
  cells.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const streakMap = {};
  await Promise.all(habits.map(async h => { streakMap[h.id] = (await getStreak(h.id)).current; }));
  const past = cells.filter(c => !c.isToday);
  const win = (list, a, b) => list.filter(c => c.date >= a && c.date <= b);
  const d30 = _addDays(today, -29);
  const past30 = win(past, _addDays(today, -30), yesterday);
  const distinctDays = (list) => new Set(list.map(c => c.date)).size;

  // ════ 1. KARMA INTELLIGENCE ═════════════════════════════════════════
  const kPrevCells = win(cells, _addDays(today, -59), _addDays(today, -30));
  const mPrevCells = win(cells, _addDays(today, -13), _addDays(today, -7));
  // Canonical scores (same function Home/Stats use) — no competing version
  const karma30 = await getKarmaScore(30);
  const karmaPrev = distinctDays(kPrevCells) >= 7 ? Math.round((_rate(kPrevCells).k / kPrevCells.length) * 1000) : null;
  const momentum = await getKarmaScore(7);
  const momentumPrev = distinctDays(mPrevCells) >= 4 ? Math.round((_rate(mPrevCells).k / mPrevCells.length) * 1000) : null;
  const rank = _rankFor(karma30);
  const karmaTitle = getKarmaTitle(karma30, goalName || GOAL_NAME);
  const karma = {
    score: karma30,
    delta: karmaPrev === null ? null : karma30 - karmaPrev,
    momentum,
    momentumDelta: momentumPrev === null ? null : momentum - momentumPrev,
    trend: momentumPrev === null ? 'new' : momentum - momentumPrev > 50 ? 'rising' : momentum - momentumPrev < -50 ? 'falling' : 'holding',
    rank,
    title: karmaTitle,
  };

  // ════ 2. BEHAVIOUR ANALYSIS ENGINE ══════════════════════════════════
  const mix = { done: 0, resisted: 0, missed: 0, slip: 0, unlogged: 0 };
  past30.forEach(c => {
    if (c.st === 'done') mix.done++;
    else if (c.st === 'resisted') mix.resisted++;
    else if (c.st === 'missed') mix.missed++;
    else if (c.st === 'slip') mix.slip++;
    else mix.unlogged++;
  });
  const honesty = _pct(past30.length - mix.unlogged, past30.length);

  // Recovery: after a failed day, how often is the NEXT scheduled day a win? ("never miss twice")
  let recTotal = 0, recWins = 0;
  const streakRuns = [];
  const byHabitPast = _groupBy(past, c => c.hid);
  Object.values(byHabitPast).forEach(list => {
    list.sort((a, b) => (a.date < b.date ? -1 : 1));
    let run = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i].ok) { run++; continue; }
      if (run >= 2) streakRuns.push(run);
      run = 0;
      if (i + 1 < list.length) { recTotal++; if (list[i + 1].ok) recWins++; }
    }
  });
  const recovery = _pct(recWins, recTotal);

  // Daily stability: spread of daily completion %
  const dailyPct = Object.values(_groupBy(past30, c => c.date)).map(l => (_rate(l).pct));
  const mean = dailyPct.length ? dailyPct.reduce((s, x) => s + x, 0) / dailyPct.length : 0;
  const std = dailyPct.length ? Math.sqrt(dailyPct.reduce((s, x) => s + (x - mean) ** 2, 0) / dailyPct.length) : 0;
  const stability = dailyPct.length >= 5 ? Math.max(0, Math.round(100 - std * 2)) : null;
  const rate30 = _rate(past30).pct;

  let hunterClass;
  if (past30.length < 10)                         hunterClass = { name: 'Unawakened',      icon: '🌑', desc: 'Not enough data yet. Log for a week and the System will read you.' };
  else if (honesty !== null && honesty < 60)      hunterClass = { name: 'Shadow Walker',   icon: '👤', desc: 'You vanish from the log. The System cannot level what it cannot see.' };
  else if ((rate30 || 0) >= 80 && (stability || 0) >= 60) hunterClass = { name: 'Monarch Path', icon: '👑', desc: 'High output, low variance. You show up the same on good days and bad.' };
  else if (recovery !== null && recovery >= 70)   hunterClass = { name: 'Comeback Hunter', icon: '🔁', desc: 'You fall, but you never stay down. Misses rarely become two.' };
  else if (stability !== null && stability < 45)  hunterClass = { name: 'Burst Fighter',   icon: '⚡', desc: 'Huge days and empty days. Power is there — rhythm is missing.' };
  else if ((rate30 || 0) >= 60)                   hunterClass = { name: 'Steady Hunter',   icon: '🛡️', desc: 'Reliable most days. The next rank needs fewer weak days.' };
  else                                            hunterClass = { name: 'Awakening Hunter', icon: '🔥', desc: 'The gate has opened. Consistency is the only stat that matters now.' };

  const behaviour = { mix, total: past30.length, honesty, recovery, stability, rate30, hunterClass };

  // ════ 3. HABIT CONSISTENCY INTELLIGENCE ═════════════════════════════
  const habitRows = habits.map(h => {
    const mine = cells.filter(c => c.hid === h.id);
    const mine30 = past30.filter(c => c.hid === h.id);
    const r = _rate(mine30);
    const recent = _rate(win(mine, _addDays(today, -14), yesterday));
    const prior = _rate(win(mine, _addDays(today, -28), _addDays(today, -15)));
    const streak = streakMap[h.id] || 0;   // same as Home (habitService.getStreak)
    const label = r.pct === null ? 'New' : r.pct >= 85 ? 'Mastered' : r.pct >= 65 ? 'Stable' : r.pct >= 40 ? 'Wobbling' : 'Fragile';
    const trend = recent.n >= 4 && prior.n >= 4 ? recent.pct - prior.pct : null;
    return { id: h.id, name: h.name, icon: h.icon, color: h.color, type: h.type, category: h.category, rate: r.pct, n: r.n, streak, label, trend };
  }).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
  const rated = habitRows.filter(h => h.rate !== null && h.n >= 5);
  const consistency = {
    habits: habitRows,
    strongest: rated[0] || null,
    weakest: rated.length > 1 ? rated[rated.length - 1] : null,
    mastered: habitRows.filter(h => h.label === 'Mastered').length,
    fragile: habitRows.filter(h => h.label === 'Fragile').length,
  };

  // ════ 4. CONTEXT INTELLIGENCE ═══════════════════════════════════════
  const byDow = _groupBy(past, c => _appDay(c.date));
  const weekday = [1, 2, 3, 4, 5, 6, 7].map(d => ({ day: d, short: DAY_SHORT[d], ...(_rate(byDow[d] || [])) }));
  const ratedDays = weekday.filter(d => d.n >= 3);
  const bestDay = ratedDays.length ? ratedDays.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const worstDay = ratedDays.length > 1 ? ratedDays.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
  const wkday = _rate(past.filter(c => _appDay(c.date) <= 5));
  const wkend = _rate(past.filter(c => _appDay(c.date) >= 6));
  const timeBuckets = Object.entries(_groupBy(past, c => c.h.time_of_day || 'anytime'))
    .map(([k, l]) => ({ key: k, label: TIME_LABELS[k] || k, name: (TIME_LABELS[k] || k).replace(/^\S+\s/, ''), ...(_rate(l)) }))
    .filter(b => b.n >= 5).sort((a, b) => b.pct - a.pct);
  const categories = Object.entries(_groupBy(past, c => c.h.category || 'none'))
    .map(([k, l]) => ({ key: k, label: CATEGORY_LABELS[k] || 'Uncategorised', ...(_rate(l)) }))
    .filter(b => b.n >= 5).sort((a, b) => b.pct - a.pct);

  // Energy context: morning energy vs that day's completion
  const dayRate = {};
  Object.entries(_groupBy(past, c => c.date)).forEach(([d, l]) => { dayRate[d] = _rate(l).pct; });
  const morning = (moods || []).filter(m => m.time_of_day === 'morning' && dayRate[m.date] !== undefined);
  const hi = morning.filter(m => m.energy >= 4).map(m => dayRate[m.date]);
  const lo = morning.filter(m => m.energy <= 2).map(m => dayRate[m.date]);
  const avg = (a) => Math.round(a.reduce((s, x) => s + x, 0) / a.length);
  const energy = hi.length >= 3 && lo.length >= 3 ? { high: avg(hi), low: avg(lo), samples: hi.length + lo.length } : null;

  const context = { weekday, bestDay, worstDay, weekdayPct: wkday.pct, weekendPct: wkend.pct, timeBuckets, categories, energy, wfoMode, moodLogs: (moods || []).length };

  // ════ 5. BEHAVIOURAL PATTERN INTELLIGENCE ═══════════════════════════
  const count = (arr, fn) => Object.entries(_groupBy(arr.filter(x => fn(x)), fn)).map(([k, l]) => ({ key: k, count: l.length })).sort((a, b) => b.count - a.count);
  const triggers = count(slips, s => s.trigger).slice(0, 3).map(t => {
    const opt = TRIGGER_OPTIONS.find(o => o.key === t.key);
    return { ...t, label: opt?.label || t.key, icon: opt?.icon || '•' };
  });
  const slipTime = count(slips, s => s.time_of_day)[0] || null;
  const slipMood = count(slips, s => s.mood_before)[0] || null;
  const missReasons = count(misses || [], m => m.reason).slice(0, 3).map(r => {
    const opt = MISS_REASONS.find(o => o.key === r.key);
    return { ...r, label: opt?.label || r.key, icon: opt?.icon || '•' };
  });

  // Keystone habit: the habit whose win lifts everything else that day
  let keystone = null;
  const pastByDate = _groupBy(past, c => c.date);
  for (const h of habits) {
    const mine = past.filter(c => c.hid === h.id);
    if (mine.length < 10) continue;
    const onWin = [], onLoss = [];
    mine.forEach(c => {
      const others = (pastByDate[c.date] || []).filter(o => o.hid !== h.id);
      if (!others.length) return;
      (c.ok ? onWin : onLoss).push(_rate(others).pct);
    });
    if (onWin.length < 4 || onLoss.length < 4) continue;
    const lift = avg(onWin) - avg(onLoss);
    if (lift >= 15 && (!keystone || lift > keystone.lift)) {
      keystone = { id: h.id, name: h.name, icon: h.icon, lift, withIt: avg(onWin), without: avg(onLoss) };
    }
  }
  const streakWall = streakRuns.length >= 3 ? _median(streakRuns) : null;

  let signals = [];
  try {
    signals = (await generateInsights())
      .filter(i => !['momentum', 'best_habit', 'clean', 'clean_streak'].includes(i.type))
      .slice(0, 3);
  } catch {}

  const patterns = { triggers, slipTime, slipMood, missReasons, keystone, streakWall, slipCount: slips.length, signals };

  // ════ 6. PERSONAL PROGRESS INTELLIGENCE ═════════════════════════════
  const progCells = past; // completed days only — a half-finished today would skew the week
  const now = new Date();
  const monday = _addDays(today, -((now.getDay() + 6) % 7));
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const ws = _addDays(monday, -7 * w);
    const we = _addDays(ws, 6);
    const r = _rate(win(progCells, ws, we));
    weeks.push({ start: ws, label: w === 0 ? 'Now' : `${w}w`, pct: r.n ? r.pct : null, n: r.n });
  }
  const filled = weeks.filter(w => w.pct !== null && w.n >= 7);
  const bestWeek = filled.length ? filled.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const thisWeek = weeks[7].pct;
  const lastWeek = weeks[6].pct;
  const lv = await getCurrentLevel(totalXP);
  const level = { ...lv, debt: totalXP < 0 ? -totalXP : 0 };
  const seasonDay = Math.max(1, Math.floor((new Date(today + 'T00:00:00') - new Date(floor + 'T00:00:00')) / 86400000) + 1);
  const progress = { weeks, bestWeek, thisWeek, lastWeek, level, seasonDay, seasonWins: seasonWinsRow?.c || 0, totalXP };

  // ── Daily Quest (today) ─────────────────────────────────────────────
  // Today's list = habits due today (current schedule), minus intentional/travel skips
  const todayCells = habits
    .filter(h => _isScheduledOn(h, today) && !(wfoMode && h.is_wfo_skip))
    .map(h => { const st = statusMap[`${h.id}|${today}`] || null; return { h, hid: h.id, st, ok: st === 'done' || st === 'resisted' }; })
    .filter(c => c.st !== 'skipped');
  const questDone = todayCells.filter(c => c.ok).length;
  const midnight = new Date(); midnight.setHours(24, 0, 0, 0);
  const quest = {
    items: todayCells.map(c => ({ id: c.hid, name: c.h.name, icon: c.h.icon, status: c.st, ok: c.ok })),
    done: questDone,
    total: todayCells.length,
    complete: todayCells.length > 0 && questDone === todayCells.length,
    minutesLeft: Math.max(0, Math.round((midnight - new Date()) / 60000)),
  };

  // ── Player stats (Status Window) ────────────────────────────────────
  const catRate = (key) => _rate(past30.filter(c => (key === 'conscious' ? (c.h.category === 'conscious' || c.h.type === 'break') : c.h.category === key))).pct;
  const stats = STAT_DEFS.map(s => ({ ...s, value: s.source === 'recovery' ? recovery : catRate(s.source) }));

  // ════ 7. RECOMMENDATION INTELLIGENCE ════════════════════════════════
  const recs = [];
  const push = (priority, icon, title, detail, engine) => recs.push({ priority, icon, title, detail, engine });
  if (honesty !== null && honesty < 75)
    push(10, '👁️', 'Log every day — even the misses', `Only ${honesty}% of your scheduled days were logged. An unlogged day costs −2 XP, an honest miss only −1. The System rewards truth.`, 'Behaviour');
  if (consistency.weakest && consistency.weakest.rate < 40)
    push(9, '🪶', `Shrink "${consistency.weakest.name}"`, `${consistency.weakest.rate}% in 30 days. For the next 7 days do a 2-minute version. Win the rep, not the volume.`, 'Consistency');
  if (recovery !== null && recovery < 50)
    push(9, '🔁', 'Never miss twice', `After a miss you win the next day only ${recovery}% of the time. One miss is an accident — two is a new habit. Treat the day after a miss as a boss fight.`, 'Behaviour');
  if (karma.trend === 'falling')
    push(8, '📉', 'Momentum is falling — shorten the quest', `7-day momentum dropped ${Math.abs(karma.momentumDelta)} points. Pick your 3 core habits today and win only those.`, 'Karma');
  if (worstDay && bestDay && bestDay.pct - worstDay.pct >= 20)
    push(8, '📅', `Prepare for ${DAY_LONG[worstDay.day]}s`, `${DAY_LONG[worstDay.day]} is ${worstDay.pct}% vs ${bestDay.pct}% on ${DAY_LONG[bestDay.day]}. Plan ${DAY_LONG[worstDay.day]} the night before in Planner.`, 'Context');
  if (keystone)
    push(8, '🗝️', `Protect "${keystone.name}" first`, `On days you do it, you complete ${keystone.withIt}% of everything else vs ${keystone.without}% without it. It's your keystone — do it before anything else.`, 'Pattern');
  if (triggers[0] && triggers[0].count >= 2)
    push(7, triggers[0].icon, `Pre-plan for "${triggers[0].label}"`, `${triggers[0].count} slips share this trigger. Decide now what you will do the next time it shows up.`, 'Pattern');
  if (streakWall)
    push(7, '🧱', `Your wall is day ${streakWall}`, `Your streaks usually break around day ${streakWall}. When a habit reaches day ${Math.max(1, streakWall - 1)}, double the defence.`, 'Pattern');
  if (timeBuckets.length >= 2 && timeBuckets[0].pct - timeBuckets[timeBuckets.length - 1].pct >= 25) {
    const lo2 = timeBuckets[timeBuckets.length - 1], hi2 = timeBuckets[0];
    push(6, '⏰', `${lo2.name} habits are leaking`, `${lo2.pct}% vs ${hi2.pct}% for ${hi2.name.toLowerCase()} habits. Move one ${lo2.name.toLowerCase()} habit into your strong window.`, 'Context');
  }
  if (energy && energy.high - energy.low >= 15)
    push(6, '⚡', 'Energy is a stat — train it', `High-energy mornings: ${energy.high}% completion. Low-energy: ${energy.low}%. Sleep is not rest, it's a buff.`, 'Context');
  if (context.moodLogs < 5)
    push(3, '📝', 'Unlock Context Intelligence', 'Log morning mood/energy a few times this week — the System needs it to read your energy patterns.', 'Context');
  if (karma.trend === 'rising' && (rate30 || 0) >= 70)
    push(5, '🚪', 'A Gate has appeared', 'Momentum is rising. This is the week to add one small challenge — you have the surplus.', 'Karma');
  if (consistency.strongest && consistency.strongest.rate >= 85)
    push(4, '🗡️', `"${consistency.strongest.name}" is mastered`, `${consistency.strongest.rate}% for 30 days. Stack a new habit right after it — it carries the weight.`, 'Consistency');
  const recommendations = recs.sort((a, b) => b.priority - a.priority).slice(0, 5);

  // ════ 8. TOTAL INTELLIGENCE ENGINE ══════════════════════════════════
  const components = [
    { key: 'karma',       label: 'Karma (30d)',  value: Math.round(karma30 / 10),   weight: 0.35 },
    { key: 'momentum',    label: 'Momentum (7d)', value: Math.round(momentum / 10), weight: 0.20 },
    { key: 'stability',   label: 'Stability',    value: stability ?? 0,             weight: 0.15 },
    { key: 'honesty',     label: 'Honesty',      value: honesty ?? 0,               weight: 0.15 },
    { key: 'recovery',    label: 'Recovery',     value: recovery ?? (past30.length ? 100 : 0), weight: 0.15 },
  ];
  const power = Math.round(components.reduce((s, c) => s + c.value * c.weight, 0));
  const sortedC = [...components].sort((a, b) => b.value - a.value);
  const total = {
    power,
    grade: _grade(power),
    components,
    strongest: sortedC[0],
    weakest: sortedC[sortedC.length - 1],
    verdict: past30.length < 10
      ? 'The System is still calibrating. Keep logging — a full reading unlocks after about a week.'
      : `Strongest stat: ${sortedC[0].label}. Weakest link: ${sortedC[sortedC.length - 1].label}. Raise the weakest link and the whole rank rises.`,
  };

  return {
    player: { name: alterEgo || DEFAULT_NAME, level, rank, hunterClass, title: karmaTitle, stats, totalXP },
    quest, karma, behaviour, consistency, context, patterns, progress, recommendations, total,
    hasData: habits.length > 0,
    generatedAt: new Date().toISOString(),
  };
};
