// ─── KARMA APP — AUTO-SKIP SERVICE ───────────────────────────────────
// Runs on every app start (App.js). See runAutoSkip() for the rules.

import { getSetting, setSetting, getHabitsForAutoSkip, recordAutoSkip, recordUnloggedHistory } from '../database/habitService';
import { APP_BIRTH }     from '../constants/appConfig';
import { isScheduledOn } from '../utils/schedule';

const _getYesterdayStr = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const yyyy = d.getFullYear();
  const mm   = String(d.getMonth() + 1).padStart(2, '0');
  const dd   = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};


const _wasScheduledOn = (habit, dateStr) => isScheduledOn(habit, dateStr);

// Auto-skip: every DUE day with no log gets an 'auto_skipped' record (−2 XP).
// These records are the history Karma is counted from, so no day may be lost:
// • Fills every missing day since the last run (setting 'auto_skip_through'),
//   capped at AUTO_SKIP_MAX_DAYS — not just yesterday. Not opening the app
//   no longer hides missed days.
// • First run after this update processes only yesterday (no retroactive penalty).
// • Travel-mode-exempt habits are skipped ONLY on travel-mode days.
const AUTO_SKIP_MAX_DAYS = 30;
const _addDays = (ds, n) => {
  const d = new Date(ds + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Was travel (WFO) mode on for this date? Uses the current trip, or the last
// finished trip's start/end dates.
const _makeTravelDayCheck = async () => {
  const on    = (await getSetting('wfo_mode')) === 'true';
  const start = (await getSetting('wfo_start_date')) || '';
  const end   = (await getSetting('wfo_end_date'))   || '';
  return (ds) => {
    if (!start || ds < start) return false;
    if (on) return true;                    // trip still running
    return !!end && end >= start && ds <= end;  // last finished trip
  };
};

// One-time: give every past due day with no record an 'auto_skipped' row
// (no XP). Runs before the first new-style auto-skip; covers season start →
// the day before auto-skip takes over, so penalties are never applied twice
// and never applied retroactively.
const _backfillHistoryOnce = async (yesterday, isTravel) => {
  if ((await getSetting('opportunity_backfill_v1_done')) === 'true') return;
  const through = await getSetting('auto_skip_through');
  const end     = through && /^\d{4}-\d{2}-\d{2}$/.test(through) ? through : _addDays(yesterday, -1);
  const season  = (await getSetting('season_start')) || APP_BIRTH;
  const floor   = season > APP_BIRTH ? season : APP_BIRTH;
  const habits  = await getHabitsForAutoSkip();
  const pairs   = [];
  for (const h of habits) {
    const born  = (h.created_at || APP_BIRTH).substring(0, 10);
    let ds      = born > floor ? born : floor;
    for (; ds <= end; ds = _addDays(ds, 1)) {
      if (!_wasScheduledOn(h, ds)) continue;
      if (h.is_wfo_skip === 1 && isTravel(ds)) continue;
      pairs.push({ habitId: h.id, date: ds });
    }
  }
  const n = await recordUnloggedHistory(pairs);   // INSERT OR IGNORE — logged days untouched
  await setSetting('opportunity_backfill_v1_done', 'true');
  if (n) console.log(`✅ History backfill: ${n} unlogged past days recorded (no XP)`);
};

export const runAutoSkip = async () => {
  const empty = { skippedCount: 0, skippedNames: [], days: 0 };
  try {
    const yesterday = _getYesterdayStr();
    if (yesterday < APP_BIRTH) return empty;  // never penalise before the app existed

    try { await _backfillHistoryOnce(yesterday, await _makeTravelDayCheck()); }
    catch (e) { console.warn('history backfill:', e.message); }

    const through = await getSetting('auto_skip_through');
    let from = through && /^\d{4}-\d{2}-\d{2}$/.test(through) ? _addDays(through, 1) : yesterday;
    const cap = _addDays(yesterday, -(AUTO_SKIP_MAX_DAYS - 1));
    if (from < cap)       from = cap;
    if (from < APP_BIRTH) from = APP_BIRTH;
    if (from > yesterday) return empty;       // already processed

    const habits    = await getHabitsForAutoSkip();
    const isTravel  = await _makeTravelDayCheck();
    let skippedCount = 0;
    const names = new Set();
    const days  = new Set();

    for (let ds = from; ds <= yesterday; ds = _addDays(ds, 1)) {
      for (const habit of habits) {
        if (!_wasScheduledOn(habit, ds)) continue;
        if (habit.is_wfo_skip === 1 && isTravel(ds)) continue;   // exempt only while travelling
        const habitBorn = (habit.created_at || APP_BIRTH).substring(0, 10);
        if (ds < habitBorn) continue;         // never penalise before the habit existed
        // Row + XP penalty in one transaction; false if the day was already logged
        const applied = await recordAutoSkip(habit.id, ds, habit.name);
        if (!applied) continue;
        skippedCount++;
        names.add(habit.name);
        days.add(ds);
      }
    }

    await setSetting('auto_skip_through', yesterday);
    return { skippedCount, skippedNames: [...names], days: days.size };
  } catch (e) {
    console.warn('runAutoSkip:', e.message);
    return empty;
  }
};

