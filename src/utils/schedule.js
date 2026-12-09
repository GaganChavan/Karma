// ─── KARMA APP — HABIT SCHEDULE (single source of truth) ─────────────
// habit.frequency: 'daily' | 'specific_days'
// habit.days:      comma list in APP format — 1=Mon … 7=Sun
// Every "is this habit due on this date?" question goes through here.

export const WEEKDAYS = [
  { key: '1', short: 'M', label: 'Mon' },
  { key: '2', short: 'T', label: 'Tue' },
  { key: '3', short: 'W', label: 'Wed' },
  { key: '4', short: 'T', label: 'Thu' },
  { key: '5', short: 'F', label: 'Fri' },
  { key: '6', short: 'S', label: 'Sat' },
  { key: '7', short: 'S', label: 'Sun' },
];
export const ALL_DAYS = '1,2,3,4,5,6,7';

// JS Date / 'YYYY-MM-DD' → app weekday (1=Mon … 7=Sun)
export const appWeekday = (date) => {
  const d = typeof date === 'string' ? new Date(date.substring(0, 10) + 'T00:00:00') : date;
  const js = d.getDay();
  return js === 0 ? 7 : js;
};

export const parseDays = (days) =>
  (days || ALL_DAYS).split(',').map(s => parseInt(s.trim(), 10)).filter(n => n >= 1 && n <= 7);

export const isScheduledOn = (habit, date) => {
  if (!habit) return false;
  if (!habit.frequency || habit.frequency === 'daily') return true;
  if (habit.frequency === 'specific_days') return parseDays(habit.days).includes(appWeekday(date));
  return true; // unknown frequency → treat as daily (never silently drop a habit)
};

// Normalise what the form saves: all 7 days selected = daily.
export const normaliseSchedule = (frequency, days) => {
  const list = [...new Set(parseDays(days))].sort((a, b) => a - b);
  if (frequency !== 'specific_days' || list.length === 0 || list.length === 7) {
    return { frequency: 'daily', days: ALL_DAYS };
  }
  return { frequency: 'specific_days', days: list.join(',') };
};

// "Mon · Wed · Fri" (or "Every day")
export const scheduleLabel = (habit) => {
  if (!habit || !habit.frequency || habit.frequency === 'daily') return 'Every day';
  const set = new Set(parseDays(habit.days));
  if (set.size === 7) return 'Every day';
  if (set.size === 5 && [1, 2, 3, 4, 5].every(d => set.has(d))) return 'Weekdays';
  if (set.size === 2 && set.has(6) && set.has(7)) return 'Weekends';
  return WEEKDAYS.filter(w => set.has(parseInt(w.key, 10))).map(w => w.label).join(' · ');
};

// App weekdays (1=Mon…7=Sun) → Expo calendar weekdays (1=Sun…7=Sat)
export const toExpoWeekday = (appDay) => (appDay === 7 ? 1 : appDay + 1);
