// ─── KARMA APP — XP CONFIG (single source of truth) ──────────────────
// Every XP operation reads from here: live check-ins, past-day edits,
// the History edit hint, milestones, perfect day, auto-skip penalty and
// the XP database recalculation. Change a value here → it changes everywhere.
//
// Pure module (no imports) so database.js can use it without a circular import.

export const XP_VALUES = {
  habit_done:        1,
  habit_resisted:    2,
  showed_up:         1,   // first real log of the day — rewards showing up
  habit_undo_done:  -1,
  habit_undo_resist:-2,
  skipped:           0,
  auto_skipped:     -2,
  missed:           -1,
  slip:             -5,
  wfo_skipped:       0,
  perfect_day:       5,
  milestone_3:       3,
  milestone_7:       5,
  milestone_14:      8,
  milestone_21:     10,
  milestone_30:     15,
  milestone_48:     10,
  milestone_60:     20,
  milestone_75:     15,
  milestone_90:     30,
  milestone_180:    50,
  milestone_365:   100,
};

// XP a check-in status is worth on its own.
export const STATUS_XP = {
  done:         XP_VALUES.habit_done,
  resisted:     XP_VALUES.habit_resisted,
  missed:       XP_VALUES.missed,
  slip:         XP_VALUES.slip,
  skipped:      XP_VALUES.skipped,
  auto_skipped: XP_VALUES.auto_skipped,
};

export const statusXP = (status) => (status ? (STATUS_XP[status] ?? 0) : 0);

// Exact XP change when a day's status goes from previousStatus → newStatus
// (null previousStatus = nothing logged yet). Summing these deltas over any
// sequence of corrections always equals statusXP(final status).
export const checkinXPDelta = (previousStatus, newStatus) =>
  previousStatus === newStatus ? 0 : statusXP(newStatus) - statusXP(previousStatus);

export const milestoneXP = (days) => XP_VALUES[`milestone_${days}`] ?? 0;
