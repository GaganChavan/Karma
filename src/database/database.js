// ─── KARMA APP — DATABASE (PHASE F-1) ────────────────────────────────
// Phase F-1 adds:
// - category column on habits (spiritual/intellectual/physical/conscious)
// - journey_milestones table (overall achievement badges)
// - New settings keys: sip_migration_done, xp_v2_done, notification_configs
// - XP v2 recalculation guard (done in gamificationService)

import { STATUS_XP, milestoneXP } from '../constants/xpConfig';
import * as SQLite from 'expo-sqlite';

let _db = null;

// ── Local-date helper (IST-safe — no toISOString) ────────────────────
const _localDateStr = (d = new Date()) => {
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

// ── 7-slot notification schedule (canonical copy — see notificationService.js) ──
// deepLink values are resolved in App.js. {name} → alter ego, {streak} → Sadhana streak.
export const NEW_NOTIF_CONFIGS = [
  { id: 'morning_identity',  name: 'Morning Identity',    enabled: true, time: '06:00', deepLink: 'DailyIntent',     days: [1,2,3,4,5,6,7],
    message: 'A new day, {name}. One vote for who you are becoming. Set today’s intent.' },
  { id: 'morning_habits',    name: 'Morning Habits',      enabled: true, time: '08:00', deepLink: 'Home',            days: [1,2,3,4,5,6,7],
    message: 'Morning window. Your habits are waiting — small acts, repeated.' },
  { id: 'midday_log',        name: 'Midday Log',          enabled: true, time: '12:00', deepLink: 'QuickLog',        days: [1,2,3,4,5,6,7],
    message: 'Midday check. Log what is done so far — 20 seconds.' },
  { id: 'afternoon_habits',  name: 'Afternoon Habits',    enabled: true, time: '16:00', deepLink: 'Home',            days: [1,2,3,4,5,6,7],
    message: 'Afternoon. Do not let the day drift. Open your board.' },
  // DISABLED 2026-12-08: Evening Danger Zone (opened SOS) removed
  // { id: 'danger_zone',       name: 'Evening Danger Zone', enabled: true, time: '18:00', deepLink: 'SOS',             days: [1,2,3,4,5,6,7],
  //     message: 'Evening. This is where discipline breaks for most. Stay present, {name}.' },
  { id: 'evening_log',       name: 'Evening Log',         enabled: true, time: '20:00', deepLink: 'QuickLog',        days: [1,2,3,4,5,6,7],
    message: 'Log your day now. Honesty tonight builds tomorrow. Sadhana streak: {streak}.' },
  { id: 'streak_protection', name: 'Sadhana Streak',      enabled: true, time: '21:00', deepLink: 'QuickLog',        days: [1,2,3,4,5,6,7],
    message: 'Sadhana streak: {streak} days. Do not break the chain. One tap.' },
  { id: 'sunday_reflection', name: 'Sunday Reflection',   enabled: true, time: '19:30', deepLink: 'WeeklyReflection',days: [1],
    message: 'Sunday. Close the week — what did it teach you?' },
];

// One connection for the whole app. The open + setup runs ONCE and every
// caller awaits the same promise. (Before: two screens calling at startup
// could each open a connection; one was dropped and garbage-collected, and
// queries on it failed with "Cannot use shared object that was already
// released". _db was also handed out before migrations had finished.)
let _dbPromise = null;
export const getDatabase = async () => {
  if (_db) return _db;
  if (!_dbPromise) {
    _dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('karma.db');
      await _initializeTables(db);
      await _runMigrations(db);
      await _seedDefaultSettings(db);
      await _backfillXPv2(db);
      await _seasonResetGuarded(db);
      await _migrateNotifConfigsV2(db);
      console.log('✅ Karma DB ready — Phase F-1');
      _db = db;
      return db;
    })().catch((error) => {
      _dbPromise = null;   // allow a retry
      throw new Error(`Database failed: ${error.message}`);
    });
  }
  return _dbPromise;
};

const _initializeTables = async (db) => {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS habits (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      name                 TEXT NOT NULL CHECK(length(trim(name)) >= 3),
      icon                 TEXT NOT NULL DEFAULT '⭐',
      color                TEXT NOT NULL DEFAULT '#F5A623',
      type                 TEXT NOT NULL DEFAULT 'build',
      frequency            TEXT NOT NULL DEFAULT 'daily',
      days                 TEXT NOT NULL DEFAULT '1,2,3,4,5,6,7',
      time_of_day          TEXT NOT NULL DEFAULT 'anytime',
      is_quantifiable      INTEGER NOT NULL DEFAULT 0,
      daily_target         REAL NOT NULL DEFAULT 1,
      unit                 TEXT NOT NULL DEFAULT '',
      frequency_type       TEXT NOT NULL DEFAULT 'daily',
      weekly_target        INTEGER NOT NULL DEFAULT 7,
      is_wfo_skip          INTEGER NOT NULL DEFAULT 0,
      reminder_time        TEXT,
      reminder_type        TEXT NOT NULL DEFAULT 'none',
      goal_days            INTEGER NOT NULL DEFAULT 0,
      punishment_sensitivity TEXT NOT NULL DEFAULT 'balanced',
      streak_freeze_count  INTEGER NOT NULL DEFAULT 0,
      is_active            INTEGER NOT NULL DEFAULT 1,
      is_paused            INTEGER NOT NULL DEFAULT 0,
      category             TEXT DEFAULT NULL,
      sort_order           INTEGER NOT NULL DEFAULT 0,
      created_at           TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at           TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS checkins (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      habit_id   INTEGER NOT NULL,
      date       TEXT NOT NULL,
      status     TEXT NOT NULL CHECK(status IN ('done','missed','slip','resisted','skipped','auto_skipped')),
      note       TEXT,
      slip_count INTEGER NOT NULL DEFAULT 0,
      value      REAL DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE,
      UNIQUE(habit_id, date)
    );

    CREATE TABLE IF NOT EXISTS milestones (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      habit_id       INTEGER NOT NULL,
      milestone_days INTEGER NOT NULL,
      achieved_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE,
      UNIQUE(habit_id, milestone_days)
    );

    CREATE TABLE IF NOT EXISTS journey_milestones (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      badge_id    TEXT NOT NULL UNIQUE,
      achieved_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS xp_log (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      habit_id INTEGER,
      xp       INTEGER NOT NULL DEFAULT 0,
      reason   TEXT,
      date     TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS mood_logs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      date        TEXT NOT NULL,
      time_of_day TEXT NOT NULL,
      mood        INTEGER NOT NULL CHECK(mood BETWEEN 1 AND 5),
      energy      INTEGER NOT NULL CHECK(energy BETWEEN 1 AND 5),
      note        TEXT,
      created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      UNIQUE(date, time_of_day)
    );

    CREATE TABLE IF NOT EXISTS slip_triggers (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      habit_id   INTEGER NOT NULL,
      date       TEXT NOT NULL,
      trigger    TEXT NOT NULL,
      note       TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS weekly_reflections (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      week_start TEXT NOT NULL UNIQUE,
      went_well  TEXT,
      struggled  TEXT,
      commitment TEXT,
      mood_avg   REAL DEFAULT 0,
      energy_avg REAL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS streak_recovery (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      habit_id     INTEGER NOT NULL,
      lost_streak  INTEGER NOT NULL,
      target_days  INTEGER NOT NULL DEFAULT 2,
      done_days    INTEGER NOT NULL DEFAULT 0,
      started_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      completed_at TEXT,
      status       TEXT NOT NULL DEFAULT 'active',
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS miss_logs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      habit_id   INTEGER NOT NULL,
      date       TEXT NOT NULL,
      status     TEXT NOT NULL CHECK(status IN ('missed','skipped')),
      reason     TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS todos (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      date         TEXT NOT NULL,
      hour         INTEGER NOT NULL CHECK(hour BETWEEN 0 AND 23),
      title        TEXT NOT NULL CHECK(length(trim(title)) > 0),
      is_done      INTEGER NOT NULL DEFAULT 0 CHECK(is_done IN (0,1)),
      sort_order   INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_checkins_habit_date ON checkins(habit_id, date);
    CREATE INDEX IF NOT EXISTS idx_checkins_date       ON checkins(date);
    CREATE INDEX IF NOT EXISTS idx_slip_triggers_habit ON slip_triggers(habit_id);
    CREATE INDEX IF NOT EXISTS idx_mood_logs_date      ON mood_logs(date);
    CREATE INDEX IF NOT EXISTS idx_checkins_status     ON checkins(status);
    CREATE INDEX IF NOT EXISTS idx_miss_logs_habit     ON miss_logs(habit_id);
    CREATE INDEX IF NOT EXISTS idx_todos_date          ON todos(date);
    CREATE INDEX IF NOT EXISTS idx_todos_date_hour     ON todos(date, hour);
  `);
};

const _runMigrations = async (db) => {
  try {
    const cols = (await db.getAllAsync("PRAGMA table_info(habits)")).map(c => c.name);

    const addHabitCol = async (col, def) => {
      if (!cols.includes(col)) {
        await db.execAsync(`ALTER TABLE habits ADD COLUMN ${col} ${def}`);
        console.log(`✅ Migration: habits.${col}`);
      }
    };

    // XP ledger: event_key ties every XP row to the event that caused it
    // (checkin:<habit>:<date>, perfect_day:<date>, showed_up:<date>, milestone:<habit>:<days>).
    // XP for an event is "settled" to a target value, so replays never double-award.
    try {
      const xpCols = (await db.getAllAsync('PRAGMA table_info(xp_log)')).map(c => c.name);
      if (!xpCols.includes('event_key')) {
        await db.execAsync('ALTER TABLE xp_log ADD COLUMN event_key TEXT');
        console.log('✅ Migration: xp_log.event_key');
      }
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_xp_log_event ON xp_log(event_key);');
      // One row per XP event = the XP currently credited for it. PRIMARY KEY is the
      // unique event identifier — the same event can never be credited twice.
      await db.execAsync(`CREATE TABLE IF NOT EXISTS xp_events (
        event_key  TEXT PRIMARY KEY,
        xp         INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      );`);
    } catch (e) { console.warn('xp_log.event_key migration:', e.message); }

    // Phase B/C/D
    await addHabitCol('time_of_day',   "TEXT NOT NULL DEFAULT 'anytime'");
    await addHabitCol('is_quantifiable',"INTEGER NOT NULL DEFAULT 0");
    await addHabitCol('daily_target',  "REAL NOT NULL DEFAULT 1");
    await addHabitCol('unit',          "TEXT NOT NULL DEFAULT ''");
    await addHabitCol('frequency_type',"TEXT NOT NULL DEFAULT 'daily'");
    await addHabitCol('weekly_target', "INTEGER NOT NULL DEFAULT 7");
    await addHabitCol('is_wfo_skip',   "INTEGER NOT NULL DEFAULT 0");

    // Phase E
    await addHabitCol('is_paused',     "INTEGER NOT NULL DEFAULT 0");

    // Phase F-1: SIP category
    await addHabitCol('category',      "TEXT DEFAULT NULL");

    // Day Planner: estimated duration per habit (minutes)
    await addHabitCol('duration',      "INTEGER NOT NULL DEFAULT 15");

    // Checkins value column
    const cCols = (await db.getAllAsync("PRAGMA table_info(checkins)")).map(c => c.name);
    if (!cCols.includes('value')) {
      await db.execAsync('ALTER TABLE checkins ADD COLUMN value REAL DEFAULT NULL');
      console.log('✅ Migration: checkins.value');
    }

    // Phase E: Rebuild checkins for auto_skipped
    try {
      const tableInfo = await db.getFirstAsync(
        `SELECT sql FROM sqlite_master WHERE type='table' AND name='checkins'`
      );
      if (tableInfo?.sql && !tableInfo.sql.includes('auto_skipped')) {
        console.log('🔧 Rebuilding checkins for auto_skipped...');
        await db.execAsync('PRAGMA foreign_keys = OFF;');
        await db.execAsync(`
          CREATE TABLE checkins_new (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            habit_id   INTEGER NOT NULL,
            date       TEXT NOT NULL,
            status     TEXT NOT NULL CHECK(status IN ('done','missed','slip','resisted','skipped','auto_skipped')),
            note       TEXT,
            slip_count INTEGER NOT NULL DEFAULT 0,
            value      REAL DEFAULT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE,
            UNIQUE(habit_id, date)
          );
          INSERT INTO checkins_new SELECT id, habit_id, date, status, note, slip_count,
            CASE WHEN typeof(value)='real' OR typeof(value)='integer' THEN value ELSE NULL END,
            created_at FROM checkins;
          DROP TABLE checkins;
          ALTER TABLE checkins_new RENAME TO checkins;
          CREATE INDEX IF NOT EXISTS idx_checkins_habit_date ON checkins(habit_id, date);
          CREATE INDEX IF NOT EXISTS idx_checkins_date ON checkins(date);
          CREATE INDEX IF NOT EXISTS idx_checkins_status ON checkins(status);
        `);
        await db.execAsync('PRAGMA foreign_keys = ON;');
        console.log('✅ checkins rebuilt');
      }
    } catch (e) {
      try { await db.execAsync('PRAGMA foreign_keys = ON;'); } catch {}
      console.warn('checkins rebuild:', e.message);
    }

    // Phase F-1: journey_milestones table (CREATE IF NOT EXISTS in _initializeTables handles this)
    // Additional index for xp_log queries
    try {
      await db.execAsync(
        'CREATE INDEX IF NOT EXISTS idx_xp_log_habit ON xp_log(habit_id);'
      );
    } catch {}

    // Phase G-1: deep slip log columns
    const stCols = (await db.getAllAsync('PRAGMA table_info(slip_triggers)')).map(c => c.name);
    const addSTCol = async (col, def) => {
      if (!stCols.includes(col)) {
        await db.execAsync(`ALTER TABLE slip_triggers ADD COLUMN ${col} ${def}`);
        console.log(`✅ Migration: slip_triggers.${col}`);
      }
    };
    await addSTCol('time_of_day',  'TEXT DEFAULT NULL');
    await addSTCol('hours_slept',  'TEXT DEFAULT NULL');
    await addSTCol('missed_alarm', 'INTEGER DEFAULT NULL');
    await addSTCol('mood_before',  'TEXT DEFAULT NULL');

    // ── Pre-birth data cleanup (runs once) ───────────────────────────
    // Detects checkins dated before APP_BIRTH ('2026-06-01') — these are
    // leaked data from Android Auto Backup restoring an old database.
    // Purges stale rows and forces XP recalculation so the user starts clean.
    // Guard key prevents re-running on subsequent launches.
    try {
      const cleanupGuard = await db.getFirstAsync(
        "SELECT value FROM settings WHERE key='pre_birth_cleanup_done'"
      );
      if (cleanupGuard?.value !== 'true') {
        const staleRow = await db.getFirstAsync(
          "SELECT id FROM checkins WHERE date < '2026-06-01' LIMIT 1"
        );
        if (staleRow) {
          // Remove all pre-birth performance data
          await db.runAsync("DELETE FROM checkins         WHERE date        < '2026-06-01'");
          await db.runAsync("DELETE FROM milestones       WHERE achieved_at < '2026-06-01'");
          await db.runAsync("DELETE FROM journey_milestones WHERE achieved_at < '2026-06-01'");
          // Reset XP recalculation guard so _backfillXPv2 rebuilds from clean data
          await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('xp_v2_done', 'false')");
          console.log('✅ Pre-birth cleanup: stale data removed, XP will recalculate');
        }
        await db.runAsync(
          "INSERT OR REPLACE INTO settings (key, value) VALUES ('pre_birth_cleanup_done', 'true')"
        );
      }
    } catch (cleanupErr) {
      console.warn('Pre-birth cleanup:', cleanupErr.message);
    }

    // ── Karma badge time-gate reset (runs once) ──────────────────────
    // Removes journey badges that were awarded before their minimum-day
    // threshold existed. They'll be re-earned naturally over time.
    // substr(achieved_at, 1, 10) handles both 'YYYY-MM-DD' and datetime formats.
    try {
      const badgeResetGuard = await db.getFirstAsync(
        "SELECT value FROM settings WHERE key='karma_badge_reset_done'"
      );
      if (badgeResetGuard?.value !== 'true') {
        const timedBadges = [
          { id: 'karma_200', minDays:  7 },
          { id: 'karma_400', minDays: 14 },
          { id: 'karma_600', minDays: 21 },
          { id: 'karma_800', minDays: 30 },
          { id: 'legend',    minDays: 90 },
        ];
        for (const rule of timedBadges) {
          const cutoff = new Date('2026-06-01T00:00:00');
          cutoff.setDate(cutoff.getDate() + rule.minDays);
          const y = cutoff.getFullYear();
          const m = String(cutoff.getMonth() + 1).padStart(2, '0');
          const d = String(cutoff.getDate()).padStart(2, '0');
          await db.runAsync(
            "DELETE FROM journey_milestones WHERE badge_id = ? AND substr(achieved_at, 1, 10) < ?",
            [rule.id, `${y}-${m}-${d}`]
          );
        }
        await db.runAsync(
          "INSERT OR REPLACE INTO settings (key, value) VALUES ('karma_badge_reset_done', 'true')"
        );
        console.log('✅ Karma badge time-gate reset: premature badges cleared');
      }
    } catch (badgeErr) {
      console.warn('Karma badge reset:', badgeErr.message);
    }

    // Opportunity records: counts=1 → this check-in is a real opportunity
    // (habit due, active, existed). Karma, streaks, perfect day and the
    // dashboard count these rows — never the habit's current settings.
    try {
      const ckCols = (await db.getAllAsync('PRAGMA table_info(checkins)')).map(c => c.name);
      if (!ckCols.includes('counts')) {
        await db.execAsync('ALTER TABLE checkins ADD COLUMN counts INTEGER NOT NULL DEFAULT 1');
        console.log('✅ Migration: checkins.counts');
      }
    } catch (e) { console.warn('checkins.counts migration:', e.message); }

  } catch (err) {
    console.warn('Migration warning:', err.message);
  }
};

// ── XP v2 Recalculation ──────────────────────────────────────────────
// Rebuilds habit XP from check-ins + milestones using the SHARED XP config
// (constants/xpConfig.js) — same numbers as live check-ins and edits.
// Non-habit entries (perfect day, showed-up — habit_id IS NULL) can't be
// re-derived from check-ins, so they are kept and counted in the total.
// XP can go negative — no floor
const _backfillXPv2 = async (db) => {
  try {
    // Check guard
    const guard = await db.getFirstAsync("SELECT value FROM settings WHERE key='xp_v2_done'");
    if (guard?.value === 'true') return;

    // Also migrate Neel → Gagan if needed
    try {
      const ego = await db.getFirstAsync("SELECT value FROM settings WHERE key='alter_ego'");
      if (ego?.value === 'Neel') {
        await db.runAsync("UPDATE settings SET value='Gagan' WHERE key='alter_ego'");
        await db.runAsync("UPDATE settings SET value='I am Gagan. My mind holds the reins. The horses do not rule me.' WHERE key='identity_statement'");
        console.log('✅ Migrated: Neel → Gagan');
      }
    } catch {}

    console.log('⚡ XP v2 recalculation starting...');

    // Wrap in transaction for safety
    await db.execAsync('BEGIN TRANSACTION;');
    try {
      // Clear habit XP rows only — keep perfect-day / showed-up rows (habit_id NULL)
      await db.execAsync('DELETE FROM xp_log WHERE habit_id IS NOT NULL;');
      await db.execAsync("DELETE FROM xp_events WHERE event_key LIKE 'checkin:%' OR event_key LIKE 'milestone:%';");
      const kept = await db.getFirstAsync('SELECT COALESCE(SUM(xp), 0) AS s FROM xp_log');

      // Recalculate from all checkins
      const checkins = await db.getAllAsync(`
        SELECT c.habit_id, c.date, c.status, c.note, h.name as habit_name
        FROM checkins c
        LEFT JOIN habits h ON h.id = c.habit_id
        ORDER BY c.date ASC
      `);

      let totalXP = kept?.s || 0;

      for (const c of checkins) {
        let xp = 0;
        if (c.status === 'skipped') {
          // WFO-managed skips = 0 XP, user-intentional skips = 0 XP
          xp = (c.note && c.note.includes('WFO')) ? 0 : STATUS_XP.skipped;
        } else {
          // 'history:' rows = past days recorded by the one-time opportunity backfill (no XP)
          xp = (c.note && c.note.startsWith('history:')) ? 0 : (STATUS_XP[c.status] || 0);
        }

        if (xp !== 0) {
          await db.runAsync(
            'INSERT INTO xp_log (habit_id, xp, reason, date, event_key) VALUES (?, ?, ?, ?, ?)',
            [c.habit_id, xp, `v2: ${c.habit_name || 'habit'} — ${c.status}`, c.date, `checkin:${c.habit_id}:${c.date}`]
          );
          await db.runAsync('INSERT OR REPLACE INTO xp_events (event_key, xp) VALUES (?, ?)', [`checkin:${c.habit_id}:${c.date}`, xp]);
          totalXP += xp;
        }
      }

      // Recalculate milestone XP
      const milestones = await db.getAllAsync(
        'SELECT * FROM milestones ORDER BY achieved_at ASC'
      );
      for (const m of milestones) {
        const xp = milestoneXP(m.milestone_days);
        if (xp > 0) {
          await db.runAsync(
            'INSERT INTO xp_log (habit_id, xp, reason, date, event_key) VALUES (?, ?, ?, ?, ?)',
            [m.habit_id, xp, `Milestone: ${m.milestone_days}d`, m.achieved_at, `milestone:${m.habit_id}:${m.milestone_days}`]
          );
          await db.runAsync('INSERT OR REPLACE INTO xp_events (event_key, xp) VALUES (?, ?)', [`milestone:${m.habit_id}:${m.milestone_days}`, xp]);
          totalXP += xp;
        }
      }

      // Save new total_xp
      await db.runAsync(
        "INSERT OR REPLACE INTO settings (key, value) VALUES ('total_xp', ?)",
        [String(totalXP)]
      );
      await db.runAsync("DELETE FROM settings WHERE key = 'level_held'");  // recomputed from new total

      await db.execAsync('COMMIT;');

      // Mark done
      await db.runAsync(
        "INSERT OR REPLACE INTO settings (key, value) VALUES ('xp_v2_done', 'true')"
      );

      console.log(`✅ XP v2 done: ${totalXP} XP total`);

    } catch (txErr) {
      await db.execAsync('ROLLBACK;');
      console.warn('XP v2 rollback:', txErr.message);
    }

  } catch (err) {
    console.warn('XP v2 warning:', err.message);
  }
};

const _seedDefaultSettings = async (db) => {
  const defaults = [
    ['alter_ego',            'Gagan'],
    ['week_starts',          'monday'],
    ['total_xp',             '0'],
    ['notification_master',  'true'],
    ['app_theme',            'dark'],
    ['identity_statement',   'I am what I repeatedly do. I am not my intentions. I am my actions.'],
    ['identity_shown_date',  ''],
    ['wa_daily',             'true'],
    ['wa_weekly',            'true'],
    ['last_perfect_day',     ''],
    ['last_freeze_award',    ''],
    ['streak_freeze_count',  '0'],
    ['splash_image_uri',     ''],
    ['splash_image_type',    'default'],
    ['wfo_mode',             'false'],
    ['wfo_city',             'Bangalore'],
    ['home_city',            'Hassan'],
    ['wfo_non_negotiables',  ''],
    ['wfo_start_date',       ''],
    ['wfo_end_date',         ''],
    ['recovery_mode_shown',  ''],
    // Phase F-1 guards
    ['xp_backfill_done',     'true'],  // skip old backfill — v2 handles it
    ['xp_v2_done',           'false'],  // will recalculate on first launch
    ['sip_migration_done',   'true'],
    // Season system — reset point for all visible metrics
    ['season_start',         '2026-06-01'],
    ['season_number',        '1'],
    // Phase F-4 / 7-slot: notification configs (JSON array — canonical in NEW_NOTIF_CONFIGS)
    ['notification_configs', JSON.stringify(NEW_NOTIF_CONFIGS)],
    ['morning_brief',            ''],
    ['goal_name',                'Jitendriya'],
    ['transformation_sentence',  'Gagan is the open sky. Jitendriya is the sky that he chose.'],
  ];

  for (const [key, value] of defaults) {
    await db.runAsync(
      'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
      [key, value]
    );
  }
};

// ── SEASON RESET ─────────────────────────────────────────────────────
// Moves every performance row into *_archive tables (tagged with the
// season it belonged to), then clears the live tables so the app opens
// like a fresh install. Habits, todos and settings are preserved.
// Nothing is destroyed — archives stay in the DB and in Export Backup.
// Runs once via _seasonResetGuarded; also callable from Settings.
const SEASON_ARCHIVE_TABLES = [
  'checkins', 'xp_log', 'xp_events', 'milestones', 'journey_milestones',
  'slip_triggers', 'miss_logs', 'mood_logs', 'weekly_reflections',
  'streak_recovery',
];

export const runSeasonReset = async (db) => {
  await db.execAsync('BEGIN TRANSACTION;');
  try {
    const prevSeason = parseInt(
      (await db.getFirstAsync("SELECT value FROM settings WHERE key='season_number'"))?.value || '1',
      10
    );

    for (const t of SEASON_ARCHIVE_TABLES) {
      // Archive table mirrors the live schema (+ archived_season marker)
      await db.execAsync(`CREATE TABLE IF NOT EXISTS ${t}_archive AS SELECT * FROM ${t} WHERE 0;`);
      let acols = (await db.getAllAsync(`PRAGMA table_info(${t}_archive)`)).map(c => c.name);
      if (!acols.includes('archived_season')) {
        await db.execAsync(`ALTER TABLE ${t}_archive ADD COLUMN archived_season INTEGER DEFAULT 1;`);
      }
      // Columns added to the live table after the archive was created (e.g. xp_log.event_key)
      const lcols = (await db.getAllAsync(`PRAGMA table_info(${t})`)).map(c => c.name);
      acols = (await db.getAllAsync(`PRAGMA table_info(${t}_archive)`)).map(c => c.name);
      for (const c of lcols) {
        if (!acols.includes(c)) await db.execAsync(`ALTER TABLE ${t}_archive ADD COLUMN ${c};`);
      }
      // Copy by column NAME (was SELECT * by position — breaks once columns are added)
      const colList = lcols.join(', ');
      await db.execAsync(`INSERT INTO ${t}_archive (${colList}, archived_season) SELECT ${colList}, ${prevSeason} FROM ${t};`);
      await db.execAsync(`DELETE FROM ${t};`);
    }

    const now = _localDateStr();
    const resets = [
      ['total_xp',            '0'],
      ['level_held',          '1'],
      ['last_perfect_day',    ''],
      ['last_freeze_award',   ''],
      ['streak_freeze_count', '0'],
      ['recovery_mode_shown', ''],
      ['last_intent_date',    ''],
      ['morning_brief',       ''],
      ['sadhana_best',        '0'],
      ['last_showed_up_date', ''],
      ['win_t0_date',         ''],
      ['win_t1_date',         ''],
      ['season_start',        now],
      ['season_number',       String(prevSeason + 1)],
    ];
    for (const [k, v] of resets) {
      await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, v]);
    }

    await db.execAsync('COMMIT;');
    console.log(`✅ Season reset: season ${prevSeason} archived · season ${prevSeason + 1} begins ${now}`);
    return true;
  } catch (e) {
    try { await db.execAsync('ROLLBACK;'); } catch {}
    console.warn('runSeasonReset failed:', e.message);
    return false;
  }
};

const _seasonResetGuarded = async (db) => {
  try {
    const guard = await db.getFirstAsync("SELECT value FROM settings WHERE key='season_reset_v1_done'");
    if (guard?.value === 'true') return;

    // Fresh install (no history) — just anchor the season to today
    const hasData = await db.getFirstAsync('SELECT 1 FROM checkins LIMIT 1');
    if (!hasData) {
      await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('season_start', ?)", [_localDateStr()]);
    } else {
      await runSeasonReset(db);
    }
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('season_reset_v1_done', 'true')");
  } catch (e) {
    console.warn('season reset guard:', e.message);
  }
};

// ── Notification configs → 7-slot schedule (one-time overwrite) ───────
const _migrateNotifConfigsV2 = async (db) => {
  try {
    const guard = await db.getFirstAsync("SELECT value FROM settings WHERE key='notif_configs_v2_done'");
    if (guard?.value === 'true') return;
    await db.runAsync(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('notification_configs', ?)",
      [JSON.stringify(NEW_NOTIF_CONFIGS)]
    );
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('notif_configs_v2_done', 'true')");
    console.log('✅ Notification configs upgraded to 7-slot schedule');
  } catch (e) {
    console.warn('notif configs v2:', e.message);
  }
};

export const closeDatabase = async () => {
  if (_db) {
    try { await _db.closeAsync(); } catch {}
  }
  _db = null;
  _dbPromise = null;
};