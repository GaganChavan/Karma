// ─── KARMA APP — DASHBOARD SERVICE ───────────────────────────────────
// Data for the main dashboard. Answers three questions:
//   1. Where am I now?          → getJourney()
//   2. How am I doing today?    → getTodayDharma()
//   3. What should I improve?   → getKarmaTrend(), getHabitConsistency(), getCounsel()
// plus getProgress() for the collapsed progress card
// and getPaths() for the Four Paths (XP per habit category).
//
// Small, independent functions. Karma comes from the canonical
// getKarmaScore(); every rate uses the shared opportunity rule
// (habitService.getOpportunities) — no competing calculations here.
// Deep analysis lives in intelligenceService.js (Full Analysis screen).

import { getDatabase } from '../database/database';
import {
  getSetting, getAllHabits, getTodayCheckins, getOpportunities, isWin, getStreak,
} from '../database/habitService';
import { getKarmaScore, getKarmaTitle, getSeasonStart, MILESTONE_INFO, getCurrentLevel } from './gamificationService';
import { isScheduledOn, appWeekday } from '../utils/schedule';
import { getShloka }     from '../constants/shlokas';
import { APP_BIRTH, GOAL_NAME, DEFAULT_NAME } from '../constants/appConfig';
import { PATHS, PATH_BY_KEY } from '../constants/paths';

const _ld = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const _today = () => _ld(new Date());
const _addDays = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return _ld(d); };
const _pct = (k, n) => (n > 0 ? Math.round((k / n) * 100) : null);
const _wins = (list) => list.filter(o => isWin(o.status)).length;
const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const _floor = async () => {
  const season = await getSeasonStart();
  return season > APP_BIRTH ? season : APP_BIRTH;
};
const _from = (floor, ds) => (ds > floor ? ds : floor);

// ── 1. Where am I now? ────────────────────────────────────────────────
export const getJourney = async () => {
  const [xpStr, karma, goalName, name] = await Promise.all([
    getSetting('total_xp'), getKarmaScore(30), getSetting('goal_name'), getSetting('alter_ego'),
  ]);
  const xp = parseInt(xpStr || '0', 10) || 0;
  return {
    name: name || DEFAULT_NAME,
    xp,
    level: await getCurrentLevel(xp),
    karma,
    title: getKarmaTitle(karma, goalName || GOAL_NAME),
  };
};

// ── 2. How am I doing today? ──────────────────────────────────────────
export const getTodayDharma = async () => {
  const today = _today();
  const [habits, checkins, wfo] = await Promise.all([getAllHabits(), getTodayCheckins(), getSetting('wfo_mode')]);
  const status = {};
  checkins.forEach(c => { status[c.habit_id] = c.status; });
  const due = habits
    .filter(h => isScheduledOn(h, today) && !(wfo === 'true' && h.is_wfo_skip))
    .map(h => ({ id: h.id, name: h.name, icon: h.icon, status: status[h.id] || null }))
    .filter(h => h.status !== 'skipped');
  const done = due.filter(h => isWin(h.status));
  const remaining = due.filter(h => !h.status);
  const missed = due.filter(h => h.status && !isWin(h.status));
  return {
    total: due.length,
    done: done.length,
    remaining,
    missed: missed.length,
    complete: due.length > 0 && done.length === due.length,
  };
};

// ── Four Paths: XP per category (lifetime · today · 7 days · prior 7) ──
// Same xp_log rows as total XP, grouped by the habit's category.
// habit_id NULL → whole-day XP (showed up, perfect day).
export const getPaths = async () => {
  const today = _today();
  const wk = _addDays(today, -6), pwk = _addDays(today, -13);
  const db = await getDatabase();
  const rows = await db.getAllAsync(
    `SELECT CASE WHEN x.habit_id IS NULL THEN '_day' ELSE COALESCE(h.category, '_uncat') END AS k,
            COALESCE(SUM(x.xp), 0) AS total,
            COALESCE(SUM(CASE WHEN substr(x.date, 1, 10) = ? THEN x.xp ELSE 0 END), 0) AS today,
            COALESCE(SUM(CASE WHEN substr(x.date, 1, 10) >= ? AND substr(x.date, 1, 10) <= ? THEN x.xp ELSE 0 END), 0) AS week,
            COALESCE(SUM(CASE WHEN substr(x.date, 1, 10) >= ? AND substr(x.date, 1, 10) < ? THEN x.xp ELSE 0 END), 0) AS prev
     FROM xp_log x LEFT JOIN habits h ON h.id = x.habit_id
     GROUP BY k`,
    [today, wk, today, pwk, wk]
  ) || [];
  const zero = () => ({ total: 0, today: 0, week: 0, prev: 0 });
  const acc = { _day: zero(), _uncat: zero() };
  PATHS.forEach(p => { acc[p.key] = zero(); });
  rows.forEach(r => {
    const k = acc[r.k] && (r.k === '_day' || PATH_BY_KEY[r.k]) ? r.k : '_uncat';
    ['total', 'today', 'week', 'prev'].forEach(f => { acc[k][f] += r[f] || 0; });
  });
  const paths = PATHS.map(p => ({ ...p, ...acc[p.key], trend: acc[p.key].week - acc[p.key].prev }));
  const maxTotal = Math.max(1, ...paths.map(p => p.total));
  paths.forEach(p => { p.share = Math.max(0, p.total) / maxTotal; });
  return {
    paths,
    wholeDay: acc._day,
    uncategorised: acc._uncat.total || acc._uncat.week ? acc._uncat : null,
  };
};

// ── 3a. Karma trend: this 30 days vs the 30 before ────────────────────
export const getKarmaTrend = async () => {
  const today = _today();
  const floor = await _floor();
  const current = await getKarmaScore(30);
  const prevOpps = await getOpportunities(_from(floor, _addDays(today, -59)), _addDays(today, -30));
  const prevDays = new Set(prevOpps.map(o => o.date)).size;
  const previous = prevDays >= 7 && prevOpps.length ? Math.round((_wins(prevOpps) / prevOpps.length) * 1000) : null;
  const delta = previous === null ? null : current - previous;
  let direction, message;
  if (delta === null)      { direction = 'new';       message = 'Still building your first comparison window.'; }
  else if (delta >= 30)    { direction = 'improving'; message = `Improving — up ${delta} on the previous 30 days.`; }
  else if (delta <= -30)   { direction = 'declining'; message = `Slipping — down ${Math.abs(delta)} on the previous 30 days.`; }
  else                     { direction = 'steady';    message = 'Holding steady against the previous 30 days.'; }
  return { current, previous, delta, direction, message };
};

// ── 3b. Habit consistency (30 days) ───────────────────────────────────
export const getHabitConsistency = async () => {
  const today = _today();
  const floor = await _floor();
  const habits = await getAllHabits();
  const opps = await getOpportunities(_from(floor, _addDays(today, -29)), today);
  const byHabit = {};
  opps.forEach(o => { (byHabit[o.habit_id] = byHabit[o.habit_id] || []).push(o); });

  const rows = await Promise.all(habits.map(async h => {
    const mine = byHabit[h.id] || [];
    const recent = mine.filter(o => o.date >= _addDays(today, -13));
    const prior = mine.filter(o => o.date < _addDays(today, -13));
    const rate = _pct(_wins(mine), mine.length);
    const trend = recent.length >= 4 && prior.length >= 4 ? _pct(_wins(recent), recent.length) - _pct(_wins(prior), prior.length) : null;
    const streak = (await getStreak(h.id)).current;
    const status = mine.length < 5 ? 'new' : rate >= 70 ? 'steady' : rate >= 40 ? 'building' : 'attention';
    return { id: h.id, name: h.name, icon: h.icon, color: h.color, rate, n: mine.length, trend, streak, status };
  }));
  rows.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
  return {
    habits: rows,
    steady: rows.filter(r => r.status === 'steady').length,
    building: rows.filter(r => r.status === 'building').length,
    attention: rows.filter(r => r.status === 'attention').length,
  };
};

// ── 3c. Krishna's Counsel: ONE insight + ONE action ───────────────────
// Picks the single most important thing from recent behaviour.
export const getCounsel = async ({ consistency, trend, paths } = {}) => {
  const today = _today();
  const floor = await _floor();
  const opps = await getOpportunities(_from(floor, _addDays(today, -59)), _addDays(today, -1));
  const last30 = opps.filter(o => o.date >= _addDays(today, -30));

  // honesty: share of due days actually logged
  const unlogged = last30.filter(o => o.status === 'auto_skipped').length;
  const honesty = _pct(last30.length - unlogged, last30.length);

  // recovery: after a miss, is the next due day a win?
  const byHabit = {};
  last30.forEach(o => { (byHabit[o.habit_id] = byHabit[o.habit_id] || []).push(o); });
  let recN = 0, recW = 0;
  Object.values(byHabit).forEach(list => {
    for (let i = 0; i < list.length - 1; i++) {
      if (!isWin(list[i].status)) { recN++; if (isWin(list[i + 1].status)) recW++; }
    }
  });
  const recovery = recN >= 4 ? _pct(recW, recN) : null;

  // weakest weekday (60 days)
  const dow = {};
  opps.forEach(o => { const d = appWeekday(o.date); (dow[d] = dow[d] || []).push(o); });
  const days = Object.entries(dow).filter(([, l]) => l.length >= 5).map(([d, l]) => ({ day: +d, pct: _pct(_wins(l), l.length) }));
  const worst = days.length > 1 ? days.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
  const best = days.length > 1 ? days.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;

  const weakest = (consistency?.habits || []).filter(h => h.status === 'attention').slice(-1)[0] || null;
  const strongest = (consistency?.habits || []).find(h => h.status === 'steady') || null;

  const pick = (insight, action, ctx) => ({ insight, action, shloka: getShloka(ctx) });

  if (last30.length < 10)
    return pick('Your journey has only just begun.', 'Log every habit, every day, for one week — then the patterns will speak.', 'morning');
  if (honesty !== null && honesty < 75)
    return pick(`Only ${honesty}% of your due days were logged this month.`, 'Log every day — even the misses. An honest miss teaches; a silent one hides.', 'missed');
  if (trend?.direction === 'declining')
    return pick(trend.message, 'Shorten today: choose your three core habits and win only those.', 'punish1');
  // a path whose XP went backwards over the last 7 days
  const slipping = (paths?.paths || []).filter(p => p.week < 0).sort((a, b) => a.week - b.week)[0] || null;
  if (slipping) {
    const where = slipping.total < 0 ? 'has fallen below zero' : 'is slipping';
    const lost  = `−${Math.abs(slipping.week)} XP this week`;
    return slipping.key === 'conscious'
      ? pick(`${slipping.name} ${where} — ${lost}.`, 'Never slip twice. Guard the hour you are weakest, tonight.', 'slipped')
      : pick(`${slipping.name} (${slipping.english}) ${where} — ${lost}.`, `Win one ${slipping.english.toLowerCase()} habit first thing tomorrow. Take the path back.`, 'missed');
  }
  if (weakest)
    return pick(`"${weakest.name}" is at ${weakest.rate}% this month.`, `For the next 7 days, do a 2-minute version of "${weakest.name}". Win the action, not the volume.`, 'missed');
  if (recovery !== null && recovery < 50)
    return pick(`After a miss, you return the next day only ${recovery}% of the time.`, 'Never miss twice. Treat the day after a miss as the day that matters most.', 'slipped');
  if (worst && best && best.pct - worst.pct >= 20)
    return pick(`${DAY_NAMES[worst.day]} is your weakest day (${worst.pct}% vs ${best.pct}% on ${DAY_NAMES[best.day]}).`, `Plan ${DAY_NAMES[worst.day]} the night before, in Planner.`, 'evening');
  if (strongest)
    return pick(`"${strongest.name}" is steady at ${strongest.rate}%.`, `Anchor a new habit right after "${strongest.name}" — let it carry the weight.`, 'allDone');
  return pick('Your practice is balanced this month.', 'Keep the rhythm. Consistency, not intensity, builds the self.', 'allDone');
};

// ── Progress (collapsed card) ─────────────────────────────────────────
export const getProgress = async () => {
  const today = _today();
  const floor = await _floor();
  const now = new Date();
  const monday = _addDays(today, -((now.getDay() + 6) % 7));
  const opps = await getOpportunities(_from(floor, _addDays(monday, -49)), _addDays(today, -1));
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const ws = _addDays(monday, -7 * w);
    const we = _addDays(ws, 6);
    const l = opps.filter(o => o.date >= ws && o.date <= we);
    weeks.push({ start: ws, label: w === 0 ? 'Now' : `${w}w`, pct: l.length ? _pct(_wins(l), l.length) : null });
  }
  const db = await getDatabase();
  const ms = await db.getAllAsync(
    `SELECT m.milestone_days AS days, m.achieved_at, h.name, h.icon
     FROM milestones m LEFT JOIN habits h ON h.id = m.habit_id
     ORDER BY m.achieved_at DESC LIMIT 3`
  ) || [];
  const milestones = ms.map(m => ({ ...m, badge: MILESTONE_INFO[m.days]?.badge || '🏅', title: MILESTONE_INFO[m.days]?.title || `${m.days} days` }));
  return { weeks, milestones };
};

// ── Everything for the dashboard ──────────────────────────────────────
export const getDashboard = async () => {
  const [journey, today, trend, consistency, progress, paths] = await Promise.all([
    getJourney(), getTodayDharma(), getKarmaTrend(), getHabitConsistency(), getProgress(), getPaths(),
  ]);
  const counsel = await getCounsel({ consistency, trend, paths });
  return { journey, today, trend, consistency, counsel, progress, paths };
};
