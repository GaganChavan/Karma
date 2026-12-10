// ─── KARMA APP — HABIT SERVICE (PHASE F — COMPLETE) ──────────────────
// Includes Phase E + F-1 + timezone fix
// TIMEZONE FIX: all toISOString() replaced with local-date helpers (IST safe)
// XP FIX: Math.max(0,...) removed — XP can go negative as intended
// Phase E: is_paused filter, auto_skipped status, pause/resume functions
// Phase F-1: category column, setHabitCategory, getHabitsWithoutCategory

import { getDatabase }        from './database';
import { statusXP, XP_VALUES } from '../constants/xpConfig';
import { isScheduledOn, normaliseSchedule } from '../utils/schedule';
import { heldLevel } from '../constants/rankConfig';

// ── Timezone-safe date helpers ────────────────────────────────────────
// toISOString() returns UTC — in IST (UTC+5:30) this gives YESTERDAY before 5:30 AM
// Fix: use getFullYear/getMonth/getDate which use LOCAL time
const _localDate = (d) => {
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

const getTodayDate  = () => _localDate(new Date());

// IST-safe datetime string: 'YYYY-MM-DD HH:MM:SS' — matches SQLite datetime('now','localtime').
// new Date().toISOString() returns UTC, which is wrong in IST before 05:30.
const _localDatetime = () => {
  const d  = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${_localDate(d)} ${hh}:${mm}:${ss}`;
};

const getDateString = (date) => {
  if (typeof date === 'string') return date.substring(0, 10);
  return _localDate(date);
};

// ── Validation ────────────────────────────────────────────────────────
const validateHabitInput = (habit) => {
  if (!habit) throw new Error('Habit data is required');
  const name = habit.name?.trim() || '';
  if (name.length === 0) throw new Error("Habit name can't be empty");
  if (name.length < 3)   throw new Error('Habit name must be at least 3 characters');
  if (name.length > 50)  throw new Error('Habit name must be under 50 characters');
  if (!['build','break'].includes(habit.type)) throw new Error('Habit type must be build or break');
};

// ── HABITS CRUD ───────────────────────────────────────────────────────

// Phase E: AND is_paused = 0 — paused habits excluded from daily flow
export const getAllHabits = async () => {
  try {
    const db = await getDatabase();
    return await db.getAllAsync(
      `SELECT * FROM habits WHERE is_active = 1 AND is_paused = 0 ORDER BY sort_order ASC, created_at ASC`
    ) || [];
  } catch (error) {
    console.error('getAllHabits:', error.message);
    throw new Error(`Couldn't load your habits: ${error.message}`);
  }
};

export const getHabitById = async (id) => {
  if (!id) throw new Error('Habit ID is required');
  try {
    const db    = await getDatabase();
    const habit = await db.getFirstAsync('SELECT * FROM habits WHERE id = ? AND is_active = 1', [id]);
    if (!habit) throw new Error('Habit not found');
    return habit;
  } catch (error) {
    throw new Error(`Couldn't find habit: ${error.message}`);
  }
};

// Phase F-1: createHabit stores category
export const createHabit = async (habit) => {
  validateHabitInput(habit);
  try {
    const db       = await getDatabase();
    const existing = await db.getFirstAsync(
      'SELECT id FROM habits WHERE lower(trim(name)) = lower(?) AND is_active = 1',
      [habit.name.trim()]
    );
    if (existing) throw new Error(`A habit named "${habit.name.trim()}" already exists`);

    const count  = await db.getFirstAsync('SELECT COUNT(*) as count FROM habits WHERE is_active = 1');
    const now    = _localDatetime();

    const result = await db.runAsync(
      `INSERT INTO habits (
        name, icon, color, type, frequency, days,
        time_of_day,
        is_quantifiable, daily_target, unit,
        frequency_type, weekly_target,
        is_wfo_skip,
        reminder_time, reminder_type,
        goal_days, punishment_sensitivity,
        category, duration,
        sort_order, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        habit.name.trim(),
        habit.icon   || '⭐',
        habit.color  || '#1E7FFF',
        habit.type,
        normaliseSchedule(habit.frequency, habit.days).frequency,
        normaliseSchedule(habit.frequency, habit.days).days,
        habit.time_of_day    || 'anytime',
        habit.is_quantifiable ? 1 : 0,
        parseFloat(habit.daily_target)  || 1,
        habit.unit           || '',
        habit.frequency_type || 'daily',
        parseInt(habit.weekly_target)   || 7,
        habit.is_wfo_skip    ? 1 : 0,
        habit.reminder_time  || null,
        habit.reminder_type  || 'none',
        habit.goal_days      || 0,
        habit.punishment_sensitivity || 'balanced',
        habit.category       || null,
        parseInt(habit.duration)     || 15,
        count?.count         || 0,
        now, now,
      ]
    );
    return result.lastInsertRowId;
  } catch (error) {
    if (
      error.message.includes("can't be empty") ||
      error.message.includes('already exists') ||
      error.message.includes('must be') ||
      error.message.includes('at least') ||
      error.message.includes('under')
    ) { throw error; }
    throw new Error(`Couldn't create habit: ${error.message}`);
  }
};

export const updateHabit = async (id, updates) => {
  if (!id) throw new Error('Habit ID required to update');
  if (updates.name !== undefined) {
    const name = updates.name?.trim() || '';
    if (name.length === 0) throw new Error("Habit name can't be empty");
    if (name.length < 3)   throw new Error('Habit name must be at least 3 characters');
    if (name.length > 50)  throw new Error('Habit name must be under 50 characters');
  }
  // Schedule is only touched when the caller sends it (normalised: 7 days = daily)
  const sched = (updates.frequency !== undefined || updates.days !== undefined)
    ? normaliseSchedule(updates.frequency, updates.days)
    : null;
  try {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE habits SET
        name               = COALESCE(?, name),
        icon               = COALESCE(?, icon),
        color              = COALESCE(?, color),
        time_of_day        = COALESCE(?, time_of_day),
        is_quantifiable    = COALESCE(?, is_quantifiable),
        daily_target       = COALESCE(?, daily_target),
        unit               = COALESCE(?, unit),
        frequency          = COALESCE(?, frequency),
        days               = COALESCE(?, days),
        frequency_type     = COALESCE(?, frequency_type),
        weekly_target      = COALESCE(?, weekly_target),
        reminder_time      = ?,
        reminder_type      = COALESCE(?, reminder_type),
        goal_days          = COALESCE(?, goal_days),
        punishment_sensitivity = COALESCE(?, punishment_sensitivity),
        duration           = COALESCE(?, duration),
        updated_at         = datetime('now','localtime')
      WHERE id = ? AND is_active = 1`,
      [
        updates.name?.trim()      || null,
        updates.icon              || null,
        updates.color             || null,
        updates.time_of_day       || null,
        updates.is_quantifiable != null ? (updates.is_quantifiable ? 1 : 0) : null,
        updates.daily_target      ?? null,
        updates.unit              || null,
        sched?.frequency          ?? null,
        sched?.days               ?? null,
        updates.frequency_type    || null,
        updates.weekly_target     ?? null,
        updates.reminder_time     ?? null,
        updates.reminder_type     || null,
        updates.goal_days         ?? null,
        updates.punishment_sensitivity || null,
        updates.duration          ?? null,
        id,
      ]
    );
  } catch (error) {
    if (error.message.includes("can't be empty") || error.message.includes('must be')) throw error;
    throw new Error(`Couldn't update habit: ${error.message}`);
  }
};

export const archiveHabit = async (id) => {
  if (!id) throw new Error('Habit ID required to archive');
  try {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE habits SET is_active = 0, updated_at = datetime('now','localtime') WHERE id = ?`, [id]
    );
  } catch (error) { throw new Error(`Couldn't archive habit: ${error.message}`); }
};

export const reorderHabits = async (orderedIds) => {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) return;
  try {
    const db = await getDatabase();
    for (let i = 0; i < orderedIds.length; i++) {
      await db.runAsync('UPDATE habits SET sort_order = ? WHERE id = ?', [i, orderedIds[i]]);
    }
  } catch (error) { throw new Error(`Couldn't reorder habits: ${error.message}`); }
};

// ── CATEGORY (Phase F-1) ──────────────────────────────────────────────
export const setHabitCategory = async (habitId, category) => {
  if (!habitId) throw new Error('Habit ID required');
  const valid = ['spiritual','intellectual','physical','conscious'];
  if (!valid.includes(category)) throw new Error(`Invalid category`);
  try {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE habits SET category = ?, updated_at = datetime('now','localtime') WHERE id = ?`,
      [category, habitId]
    );
  } catch (e) { throw new Error(`Couldn't set category: ${e.message}`); }
};

export const getHabitsWithoutCategory = async () => {
  try {
    const db = await getDatabase();
    return await db.getAllAsync(
      "SELECT id FROM habits WHERE is_active = 1 AND category IS NULL"
    ) || [];
  } catch { return []; }
};

// ── PAUSE / RESUME (Phase E) ──────────────────────────────────────────
export const getPausedHabits = async () => {
  try {
    const db = await getDatabase();
    return await db.getAllAsync(
      `SELECT * FROM habits WHERE is_active = 1 AND is_paused = 1 ORDER BY name`
    ) || [];
  } catch (e) { return []; }
};

export const pauseHabit = async (habitId) => {
  try {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE habits SET is_paused = 1, updated_at = datetime('now','localtime') WHERE id = ?`, [habitId]
    );
  } catch (e) { throw new Error(`Couldn't pause: ${e.message}`); }
};

export const resumeHabit = async (habitId) => {
  try {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE habits SET is_paused = 0, updated_at = datetime('now','localtime') WHERE id = ?`, [habitId]
    );
  } catch (e) { throw new Error(`Couldn't resume: ${e.message}`); }
};

// ── AUTO-SKIP (Phase E) ───────────────────────────────────────────────
export const getHabitsForAutoSkip = async () => {
  try {
    const db = await getDatabase();
    return await db.getAllAsync(`SELECT * FROM habits WHERE is_active = 1 AND is_paused = 0`) || [];
  } catch { return []; }
};

export const getCheckinForDate = async (habitId, date) => {
  try {
    const db = await getDatabase();
    return await db.getFirstAsync(
      `SELECT * FROM checkins WHERE habit_id = ? AND date = ?`, [habitId, date]
    ) || null;
  } catch { return null; }
};

// DEPRECATED 2026-12-09: not atomic with its XP penalty — use recordAutoSkip(). Kept for reference, no callers.
export const insertAutoSkipCheckin = async (habitId, date) => {
  try {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT OR IGNORE INTO checkins (habit_id, date, status, created_at)
       VALUES (?, ?, 'auto_skipped', datetime('now','localtime'))`,
      [habitId, date]
    );
  } catch (e) { console.error('insertAutoSkipCheckin:', e.message); }
};

// ── CHECKINS ──────────────────────────────────────────────────────────
export const getTodayCheckins = async () => {
  try {
    const db = await getDatabase();
    return await db.getAllAsync('SELECT * FROM checkins WHERE date = ?', [getTodayDate()]) || [];
  } catch (error) { throw new Error(`Couldn't load today's check-ins: ${error.message}`); }
};

export const getCheckinsForHabit = async (habitId, limit = 90) => {
  if (!habitId) throw new Error('Habit ID required');
  try {
    const db = await getDatabase();
    return await db.getAllAsync(
      `SELECT * FROM checkins WHERE habit_id = ? ORDER BY date DESC LIMIT ?`, [habitId, limit]
    ) || [];
  } catch (error) { throw new Error(`Couldn't load habit history: ${error.message}`); }
};

// ══ XP LEDGER ═════════════════════════════════════════════════════════
// Rules (all enforced here, nowhere else):
//  1. xp_log is the source of truth: total_xp must equal SUM(xp_log.xp).
//     total_xp is a cached copy, always updated in the SAME transaction as
//     the xp_log row; reconcileXP() repairs any drift on app start.
//  2. Every XP-earning action is an EVENT with a unique key:
//       checkin:<habitId>:<date>      → XP of the day's status (0 if not eligible)
//       showed_up:<date>              → +1 first real log of the day
//       perfect_day:<date>            → +5 while the day is perfect, 0 otherwise
//       milestone:<habitId>:<days>    → milestone XP, once ever
//     xp_events (PRIMARY KEY event_key) stores what is currently credited per
//     event. XP is SETTLED to a target: delta = target − credited. Re-tapping,
//     re-opening the app or re-running a check gives delta 0 → nothing is
//     ever awarded twice; corrections apply exactly the difference.
//  3. Check-in XP only for a valid opportunity: active, not paused, habit
//     existed on that date, scheduled that day, not in the future.
//  4. All XP transactions run one at a time (expo-sqlite allows one open
//     transaction per connection).

let _txChain = Promise.resolve();
export const runXPTransaction = (fn) => {
  const run = _txChain.then(async () => {
    const db = await getDatabase();
    let result;
    await db.withTransactionAsync(async () => { result = await fn(db); });
    return result;
  });
  _txChain = run.catch(() => {});
  return run;
};

// Ledger write: xp_log row + total_xp in the caller's transaction.
// total_xp is updated in SQL (no read-modify-write).
export const _applyXPInTx = async (db, habitId, amount, reason, logDate = null, eventKey = null) => {
  if (!amount) return;
  await db.runAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('total_xp', '0')");
  await db.runAsync(
    "UPDATE settings SET value = CAST(CAST(value AS INTEGER) + ? AS TEXT) WHERE key = 'total_xp'",
    [amount]
  );
  await db.runAsync(
    logDate
      ? 'INSERT INTO xp_log (habit_id, xp, reason, date, event_key) VALUES (?, ?, ?, ?, ?)'
      : "INSERT INTO xp_log (habit_id, xp, reason, date, event_key) VALUES (?, ?, ?, datetime('now','localtime'), ?)",
    logDate ? [habitId, amount, reason || 'XP', logDate, eventKey] : [habitId, amount, reason || 'XP', eventKey]
  );
  await _syncLevelInTx(db);
};

// Level protection: settings.level_held follows total_xp but only drops
// once XP falls below the start of the level beneath it (rankConfig.heldLevel).
// Runs inside every XP transaction, so the level sees each XP change.
export const _syncLevelInTx = async (db) => {
  const xp   = parseInt((await db.getFirstAsync("SELECT value FROM settings WHERE key = 'total_xp'"))?.value || '0', 10) || 0;
  const prev = (await db.getFirstAsync("SELECT value FROM settings WHERE key = 'level_held'"))?.value || null;
  const held = heldLevel(xp, prev);
  if (String(held) !== prev) {
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('level_held', ?)", [String(held)]);
  }
  return held;
};

// Settle one event to `target` XP. `legacyCurrent` = XP already credited for
// this event before event tracking existed (used only if xp_events has no row).
// Returns the delta applied.
const _settleEventInTx = async (db, { eventKey, target, legacyCurrent = 0, habitId = null, reason, logDate = null }) => {
  const ev = await db.getFirstAsync('SELECT xp FROM xp_events WHERE event_key = ?', [eventKey]);
  const credited = ev ? ev.xp : legacyCurrent;
  const delta = target - credited;
  if (delta !== 0) {
    await _applyXPInTx(db, habitId, delta, reason(delta, credited), logDate, eventKey);
  }
  if (!ev || ev.xp !== target) {
    await db.runAsync(
      "INSERT OR REPLACE INTO xp_events (event_key, xp, updated_at) VALUES (?, ?, datetime('now','localtime'))",
      [eventKey, target]
    );
  }
  return delta;
};

// XP credited by the old code (no event_key) for a habit-less event on a date
const _legacyUnkeyedSum = async (db, reasonLike, date) => {
  const r = await db.getFirstAsync(
    `SELECT COALESCE(SUM(xp), 0) AS s FROM xp_log
     WHERE event_key IS NULL AND habit_id IS NULL AND reason LIKE ? AND date(date) = ?`,
    [reasonLike, date]
  );
  return r?.s || 0;
};

// Standalone XP (no event semantics) in its own transaction. Returns new total.
export const applyXP = async (habitId, amount, reason, logDate = null) => {
  if (!amount) return null;
  return runXPTransaction(async (db) => {
    await _applyXPInTx(db, habitId, amount, reason, logDate);
    const row = await db.getFirstAsync("SELECT value FROM settings WHERE key = 'total_xp'");
    return parseInt(row?.value || '0', 10);
  });
};

// Is (habit, date) a real XP opportunity?
const _isXPEligible = (habit, date) => {
  if (!habit || !habit.is_active || habit.is_paused) return false;
  if (date > getTodayDate()) return false;
  if ((habit.created_at || '').substring(0, 10) > date) return false;
  return _isScheduledOn(habit, date);
};

// Write a check-in row and settle its XP event — one transaction.
const _saveCheckinWithXP = async ({ habitId, date, status, writeRow, reason, logDate = null }) =>
  runXPTransaction(async (db) => {
    const existing = await db.getFirstAsync(
      'SELECT status FROM checkins WHERE habit_id = ? AND date = ?', [habitId, date]
    );
    const previousStatus = existing?.status || null;
    const habit = await db.getFirstAsync(
      'SELECT name, is_active, is_paused, frequency, days, created_at FROM habits WHERE id = ?', [habitId]
    );
    await writeRow(db);
    const eligible = _isXPEligible(habit, date);
    // Same eligibility decides whether the row is a Karma/streak opportunity
    await db.runAsync('UPDATE checkins SET counts = ? WHERE habit_id = ? AND date = ?', [eligible ? 1 : 0, habitId, date]);
    const name = habit?.name || `Habit #${habitId}`;
    const xpDelta = await _settleEventInTx(db, {
      eventKey: `checkin:${habitId}:${date}`,
      target: eligible ? statusXP(status) : 0,
      legacyCurrent: statusXP(previousStatus),
      habitId, logDate,
      reason: () => reason(name, previousStatus) + (eligible ? '' : ' (not an XP opportunity)'),
    });
    return { previousStatus, xpDelta, eligible };
  });

// Phase E: auto_skipped added. Phase F: XP not capped at 0
export const checkIn = async (habitId, status, note = null, slipCount = 0) => {
  if (!habitId) throw new Error('Habit ID required for check-in');
  const validStatuses = ['done','missed','slip','resisted','skipped','auto_skipped'];
  if (!validStatuses.includes(status)) throw new Error(`Invalid status "${status}"`);
  if (note && note.length > 300)       throw new Error('Note must be under 300 characters');
  try {
    const today = getTodayDate();  // TIMEZONE FIX: uses local date
    const res = await _saveCheckinWithXP({
      habitId, date: today, status,
      writeRow: (db) => db.runAsync(
        `INSERT INTO checkins (habit_id, date, status, note, slip_count)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(habit_id, date) DO UPDATE SET
           status     = excluded.status,
           note       = excluded.note,
           slip_count = excluded.slip_count`,
        [habitId, today, status, note, slipCount]
      ),
      reason: (name, prev) => (prev ? `${name} — ${prev} → ${status}` : `${name} — ${status}`),
    });

    // "Showed up" — first real, eligible log of the day
    if (status !== 'auto_skipped' && res.eligible) {
      await _settleShowedUp(today);
    }
  } catch (error) {
    if (
      error.message.includes('Invalid status') ||
      error.message.includes('required') ||
      error.message.includes('under 300')
    ) { throw error; }
    throw new Error(`Check-in failed: ${error.message}`);
  }
};

// Check-in from the Habit Detail screen (supports a quantity value).
// Same event/eligibility rules as checkIn(); keeps the note untouched.
export const checkInWithValue = async (habitId, status, slipCount = 0, value = null) => {
  if (!habitId) throw new Error('Habit ID required for check-in');
  const today = getTodayDate();
  const res = await _saveCheckinWithXP({
    habitId, date: today, status,
    writeRow: (db) => db.runAsync(
      `INSERT INTO checkins (habit_id, date, status, slip_count, value)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(habit_id, date) DO UPDATE SET
         status     = excluded.status,
         slip_count = excluded.slip_count,
         value      = excluded.value,
         created_at = datetime('now','localtime')`,
      [habitId, today, status, slipCount, value]
    ),
    reason: (name, prev) => (prev ? `${name} — ${prev} → ${status}` : `${name} — ${status}`),
  });
  if (status !== 'auto_skipped' && res.eligible) await _settleShowedUp(today);
  // Home/QuickLog settle this via runPostCheckin; the Detail screen doesn't call it
  try { await settlePerfectDay(today); } catch (e) { console.warn('settlePerfectDay:', e.message); }
  return res;
};

// +1 once per date — event showed_up:<date>
const _settleShowedUp = async (date) => {
  try {
    await runXPTransaction(async (db) => {
      await _settleEventInTx(db, {
        eventKey: `showed_up:${date}`,
        target: XP_VALUES.showed_up,
        legacyCurrent: await _legacyUnkeyedSum(db, 'Showed up%', date),
        reason: () => 'Showed up — logged the day',
      });
      await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('last_showed_up_date', ?)", [date]);
    });
  } catch (e) {
    console.warn('_settleShowedUp:', e.message);
  }
};

// Auto-skip yesterday's unlogged habit: auto_skipped row + its XP event in
// ONE transaction. Only when no row existed (INSERT OR IGNORE changed 1 row).
export const recordAutoSkip = async (habitId, date, habitName = null) =>
  runXPTransaction(async (db) => {
    const res = await db.runAsync(
      `INSERT OR IGNORE INTO checkins (habit_id, date, status, created_at)
       VALUES (?, ?, 'auto_skipped', datetime('now','localtime'))`,
      [habitId, date]
    );
    if (res?.changes !== 1) return false;
    const habit = await db.getFirstAsync(
      'SELECT is_active, is_paused, frequency, days, created_at FROM habits WHERE id = ?', [habitId]
    );
    await _settleEventInTx(db, {
      eventKey: `checkin:${habitId}:${date}`,
      target: _isXPEligible(habit, date) ? XP_VALUES.auto_skipped : 0,
      legacyCurrent: 0,
      habitId, logDate: date,
      reason: () => `Auto-skipped: ${habitName || `Habit #${habitId}`}`,
    });
    return true;
  });

// One-time history fill: past due days that never got ANY record (old
// auto-skip only covered yesterday). Written as auto_skipped opportunity rows
// WITHOUT XP — the XP event is recorded as 0 so later edits apply exact deltas.
// Keeps Karma/streaks identical to what the old schedule-based maths showed.
export const recordUnloggedHistory = async (pairs) => {
  if (!pairs.length) return 0;
  return runXPTransaction(async (db) => {
    let n = 0;
    for (const { habitId, date } of pairs) {
      const res = await db.runAsync(
        `INSERT OR IGNORE INTO checkins (habit_id, date, status, note, created_at, counts)
         VALUES (?, ?, 'auto_skipped', 'history: not logged (no XP)', datetime('now','localtime'), 1)`,
        [habitId, date]
      );
      if (res?.changes === 1) {
        await db.runAsync(
          "INSERT OR REPLACE INTO xp_events (event_key, xp, updated_at) VALUES (?, 0, datetime('now','localtime'))",
          [`checkin:${habitId}:${date}`]
        );
        n++;
      }
    }
    return n;
  });
};

// ── PERFECT DAY ───────────────────────────────────────────────────────
// A date is perfect when, over every ELIGIBLE habit for that date
// (active, not paused, existed that day, scheduled that day; WFO-exempt
// habits excluded today while travel mode is on):
//   • each one is done / resisted / skipped (intentional skip ≠ failure)
//   • at least one is done or resisted (an all-skip day is not perfect)
const _PERFECT_OK = new Set(['done', 'resisted', 'skipped']);
export const evaluatePerfectDay = async (db, date) => {
  const today = getTodayDate();
  const wfo = (await db.getFirstAsync("SELECT value FROM settings WHERE key = 'wfo_mode'"))?.value === 'true';
  const habits = await db.getAllAsync(
    'SELECT id, is_active, is_paused, frequency, days, created_at, is_wfo_skip FROM habits WHERE is_active = 1 AND is_paused = 0'
  ) || [];
  const eligible = habits.filter(h =>
    _isXPEligible(h, date) && !(date === today && wfo && h.is_wfo_skip)
  );
  // Past dates: judge the day by its recorded opportunities (not today's settings)
  if (date < today) {
    const past = await db.getAllAsync('SELECT status FROM checkins WHERE date = ? AND counts = 1', [date]) || [];
    if (past.length === 0) return false;
    let w = 0;
    for (const r of past) {
      if (!_PERFECT_OK.has(r.status)) return false;
      if (r.status !== 'skipped') w++;
    }
    return w > 0;
  }
  if (eligible.length === 0) return false;
  const rows = await db.getAllAsync('SELECT habit_id, status FROM checkins WHERE date = ?', [date]) || [];
  const st = new Map(rows.map(r => [r.habit_id, r.status]));
  let wins = 0;
  for (const h of eligible) {
    const s = st.get(h.id);
    if (!_PERFECT_OK.has(s)) return false;
    if (s !== 'skipped') wins++;
  }
  return wins > 0;
};

// Settle perfect_day:<date> to +5 or 0. Awarded at most once per date, and
// taken back if a correction makes the day no longer perfect.
export const settlePerfectDay = async (date = getTodayDate()) =>
  runXPTransaction(async (db) => {
    const perfect = await evaluatePerfectDay(db, date);
    const delta = await _settleEventInTx(db, {
      eventKey: `perfect_day:${date}`,
      target: perfect ? XP_VALUES.perfect_day : 0,
      legacyCurrent: await _legacyUnkeyedSum(db, 'Perfect day%', date),
      logDate: date === getTodayDate() ? null : date,
      reason: (d) => (d > 0 ? 'Perfect day — all habits complete!' : 'Perfect day withdrawn — a habit was changed'),
    });
    if (perfect && delta > 0) {
      const last = (await db.getFirstAsync("SELECT value FROM settings WHERE key = 'last_perfect_day'"))?.value || '';
      if (date > last) {
        await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('last_perfect_day', ?)", [date]);
      }
    }
    return { perfect, delta };
  });

// ── MILESTONES ────────────────────────────────────────────────────────
// milestones row (UNIQUE habit_id+days) and its XP event in one transaction.
// Awarded once ever per habit+milestone — recalculating a streak can't repeat it.
export const recordMilestone = async (habitId, days, xp) =>
  runXPTransaction(async (db) => {
    const res = await db.runAsync(
      'INSERT OR IGNORE INTO milestones (habit_id, milestone_days) VALUES (?, ?)', [habitId, days]
    );
    if (res?.changes !== 1) return false;
    await _settleEventInTx(db, {
      eventKey: `milestone:${habitId}:${days}`,
      target: xp,
      habitId,
      reason: () => `${days}-day milestone`,
    });
    return true;
  });

// ── RECONCILIATION ────────────────────────────────────────────────────
// total_xp must equal SUM(xp_log). If not, the ledger wins; the drift is
// recorded in settings.xp_reconcile_last for inspection.
export const reconcileXP = async () =>
  runXPTransaction(async (db) => {
    const ledger  = (await db.getFirstAsync('SELECT COALESCE(SUM(xp), 0) AS s FROM xp_log'))?.s || 0;
    const balance = parseInt((await db.getFirstAsync("SELECT value FROM settings WHERE key = 'total_xp'"))?.value || '0', 10);
    if (ledger === balance) { await _syncLevelInTx(db); return { ok: true, total: ledger }; }
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('total_xp', ?)", [String(ledger)]);
    await _syncLevelInTx(db);
    await db.runAsync(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('xp_reconcile_last', ?)",
      [JSON.stringify({ at: _localDatetime(), balance, ledger, diff: ledger - balance })]
    );
    console.warn(`XP reconcile: total_xp ${balance} → ${ledger} (ledger)`);
    return { ok: false, before: balance, total: ledger };
  });

// ── EDIT PAST CHECKIN ─────────────────────────────────────────────────
// Same event/eligibility rules as live check-ins; also re-settles that
// date's perfect-day bonus (it may become, or stop being, perfect).
export const editPastCheckin = async (habitId, date, newStatus, note = null) => {
  if (!habitId) throw new Error('Habit ID required');
  if (!date)    throw new Error('Date required');
  const target   = new Date(date + 'T00:00:00');
  const today    = new Date();
  const diffDays = Math.floor((today - target) / 86400000);
  if (diffDays > 3) throw new Error("Can't edit check-ins older than 3 days");
  if (diffDays < 0) throw new Error("Can't edit future dates");
  try {
    const dateStr = getDateString(date);
    await _saveCheckinWithXP({
      habitId, date: dateStr, status: newStatus, logDate: dateStr,
      writeRow: (db) => db.runAsync(
        `INSERT INTO checkins (habit_id, date, status, note, slip_count)
         VALUES (?, ?, ?, ?, 0)
         ON CONFLICT(habit_id, date) DO UPDATE SET status = excluded.status, note = excluded.note`,
        [habitId, dateStr, newStatus, note]
      ),
      reason: (name, prev) => `Edit: ${name} ${prev || 'none'} → ${newStatus}`,
    });
    await settlePerfectDay(dateStr);
  } catch (error) {
    if (error.message.includes("Can't edit")) throw error;
    throw new Error(`Couldn't edit: ${error.message}`);
  }
};

// ── STREAKS ───────────────────────────────────────────────────────────
// Returns true if the habit was scheduled on the given dateStr (YYYY-MM-DD)
const _isScheduledOn = (habit, dateStr) => isScheduledOn(habit, dateStr);  // utils/schedule.js

// ── OPPORTUNITIES (single rule for Karma, streaks, perfect day, dashboard) ──
// An opportunity is a check-in ROW with counts = 1, excluding intentional
// skips. Past days: every row (auto-skip records unlogged due days).
// Today: only what has actually been logged — the day isn't over, so
// unlogged habits don't count against you until auto-skip records them.
// Because rows are written with the schedule / pause / travel state of THAT
// day, changing a habit later never rewrites the past.
export const isWin = (status) => status === 'done' || status === 'resisted';

export const getOpportunities = async (from, to, habitId = null) => {
  const db = await getDatabase();
  return await db.getAllAsync(
    `SELECT habit_id, date, status FROM checkins
     WHERE date >= ? AND date <= ? AND counts = 1 AND status != 'skipped'
       AND (date < ? OR status != 'auto_skipped')
       ${habitId ? 'AND habit_id = ?' : ''}
     ORDER BY date ASC`,
    habitId ? [from, to, getTodayDate(), habitId] : [from, to, getTodayDate()]
  ) || [];
};

// Streak from the habit's opportunity rows, newest first:
//   done/resisted → +1 · missed/slip/auto_skipped → breaks · skipped → neutral
//   no row (rest day, paused, today not yet logged) → neutral
export const getStreak = async (habitId) => {
  if (!habitId) return { current: 0, longest: 0 };
  try {
    const db   = await getDatabase();
    const rows = await db.getAllAsync(
      `SELECT date, status FROM checkins
       WHERE habit_id = ? AND counts = 1 AND status != 'skipped'
       ORDER BY date DESC LIMIT 1000`, [habitId]
    ) || [];
    let current = 0, longest = 0, run = 0, inCurrent = true;
    for (const r of rows) {
      if (isWin(r.status)) {
        run++;
        if (inCurrent) current++;
      } else {
        inCurrent = false;
        if (run > longest) longest = run;
        run = 0;
      }
    }
    if (run > longest) longest = run;
    return { current, longest };
  } catch (error) {
    console.warn('getStreak error:', error.message);
    return { current: 0, longest: 0 };
  }
};

export const getWeeklyCompletionRate = async (habitId) => {
  if (!habitId) return { done: 0, daysElapsed: 0, rate: 0 };
  try {
    const db          = await getDatabase();
    const today       = new Date();
    const dayOfWeek   = today.getDay();
    const daysFromMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday      = new Date(today);
    monday.setDate(today.getDate() - daysFromMon);

    const fromDate    = _localDate(monday);  // TIMEZONE FIX
    const todayDate   = _localDate(today);   // TIMEZONE FIX

    // Opportunity rule: this week's records for the habit (today = logged only)
    const opps      = await getOpportunities(fromDate, todayDate, habitId);
    const doneCount = opps.filter(o => isWin(o.status)).length;
    const daysElapsed = opps.length;   // due days so far this week (rest days excluded)
    const rate      = daysElapsed > 0 ? Math.round((doneCount / daysElapsed) * 100) : 0;
    return { done: doneCount, daysElapsed, rate };
  } catch { return { done: 0, daysElapsed: 0, rate: 0 }; }
};

// ── PUNISHMENT ────────────────────────────────────────────────────────
export const getPunishmentLevel = async (habitId) => {
  if (!habitId) return 0;
  try {
    const db          = await getDatabase();
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const fromDate    = _localDate(sevenDaysAgo);  // TIMEZONE FIX
    const slips       = await db.getFirstAsync(
      `SELECT COUNT(*) as count FROM checkins WHERE habit_id = ? AND status = 'slip' AND counts = 1 AND date >= ?`,
      [habitId, fromDate]
    );
    const count = slips?.count || 0;
    if (count === 0) return 0;
    if (count <= 2)  return 1;
    if (count <= 4)  return 2;
    if (count <= 7)  return 3;
    return 4;
  } catch { return 0; }
};

// ── SETTINGS ──────────────────────────────────────────────────────────
export const getSetting = async (key) => {
  if (!key) throw new Error('Setting key required');
  try {
    const db  = await getDatabase();
    const row = await db.getFirstAsync('SELECT value FROM settings WHERE key = ?', [key]);
    return row?.value ?? null;
  } catch (error) { throw new Error(`Couldn't read "${key}": ${error.message}`); }
};

export const setSetting = async (key, value) => {
  if (!key) throw new Error('Setting key required');
  if (value === undefined || value === null) throw new Error(`Value for "${key}" cannot be null`);
  try {
    const db = await getDatabase();
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, String(value)]);
  } catch (error) { throw new Error(`Couldn't save "${key}": ${error.message}`); }
};

export const getAllSettings = async () => {
  try {
    const db   = await getDatabase();
    const rows = await db.getAllAsync('SELECT key, value FROM settings');
    return Object.fromEntries((rows || []).map(r => [r.key, r.value]));
  } catch (error) { throw new Error(`Couldn't load settings: ${error.message}`); }
};

// ── STATS ─────────────────────────────────────────────────────────────
export const getTotalXP = async () => {
  try { return parseInt((await getSetting('total_xp')) || '0'); }
  catch { return 0; }
};

export const getOverallStats = async () => {
  try {
    const db    = await getDatabase();
    const today = getTodayDate();
    const [totalHabits, todayDone, totalXPVal] = await Promise.all([
      db.getFirstAsync("SELECT COUNT(*) as count FROM habits WHERE is_active = 1 AND is_paused = 0"),
      db.getFirstAsync("SELECT COUNT(*) as count FROM checkins WHERE date = ? AND status IN ('done','resisted')", [today]),
      getTotalXP(),
    ]);
    return {
      totalHabits: totalHabits?.count || 0,
      todayDone:   todayDone?.count   || 0,
      totalXP:     totalXPVal,
    };
  } catch { return { totalHabits: 0, todayDone: 0, totalXP: 0 }; }
};

// ── EXPORT ────────────────────────────────────────────────────────────
export const exportAllData = async () => {
  try {
    const db = await getDatabase();
    const [habits, checkins, settings, milestones, xpLog, journeyMilestones] = await Promise.all([
      db.getAllAsync('SELECT * FROM habits'),
      db.getAllAsync('SELECT * FROM checkins'),
      db.getAllAsync('SELECT * FROM settings'),
      db.getAllAsync('SELECT * FROM milestones'),
      db.getAllAsync('SELECT * FROM xp_log'),
      db.getAllAsync('SELECT * FROM journey_milestones'),
    ]);

    // Archived past-season history (present only after a season reset)
    const archives = {};
    for (const t of [
      'checkins', 'xp_log', 'milestones', 'journey_milestones',
      'slip_triggers', 'miss_logs', 'mood_logs', 'weekly_reflections', 'streak_recovery',
    ]) {
      try { archives[t] = await db.getAllAsync(`SELECT * FROM ${t}_archive`) || []; }
      catch { archives[t] = []; }
    }

    return {
      version: 4, exported_at: _localDatetime(),
      habits, checkins, settings, milestones, xpLog, journeyMilestones,
      archives,
    };
  } catch (error) { throw new Error(`Export failed: ${error.message}`); }
};