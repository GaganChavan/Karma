// ─── KARMA APP — NOTIFICATION SERVICE (PHASE F-4) ────────────────────
// Phase F-4 changes:
// - Configurable smart notifications system
// - 4 default notification types stored in settings as JSON:
//   morning_intention, evening_log, streak_protection, sunday_reflection
// - Each config: { id, name, enabled, time, message, days[] }
// - Days use Expo weekday format: 1=Sun, 2=Mon, 3=Tue, 4=Wed, 5=Thu, 6=Fri, 7=Sat
// - scheduleConfigurableNotifications() schedules all active configs
// - All existing habit reminder functionality preserved unchanged

import * as Notifications from 'expo-notifications';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform, Alert }  from 'react-native';
import { getAllHabits, getSetting } from '../database/habitService';
import { getSadhanaStreak }         from './gamificationService';
import { parseDays, toExpoWeekday }  from '../utils/schedule';

// ── Notification Handler Config ───────────────────────────────────────
export const configureNotifications = () => {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge:  false,
    }),
  });
};

// ── Permission Request ────────────────────────────────────────────────
export const requestNotificationPermission = async () => {
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    if (existingStatus === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    });
    if (status !== 'granted') {
      console.warn('⚠️ Notification permission denied');
      return false;
    }
    return true;
  } catch (error) {
    console.error('requestNotificationPermission error:', error);
    return false;
  }
};

// ── Default Configurable Notification Configs ─────────────────────────
// These are the defaults. User edits them in NotificationSettingsScreen.
// Stored as JSON in settings key 'notification_configs'.
// Days: Expo weekday format — 1=Sun, 2=Mon, 3=Tue, 4=Wed, 5=Thu, 6=Fri, 7=Sat
// 7 daily slots + Sunday reflection. Each has a distinct job and a deepLink
// (resolved in App.js). Messages support {name} → alter ego, {streak} → Sadhana streak.
export const DEFAULT_NOTIFICATION_CONFIGS = [
  { id: 'morning_identity',  name: 'Morning Identity',    enabled: true, time: '06:00', deepLink: 'DailyIntent',      days: [1,2,3,4,5,6,7],
    message: 'A new day, {name}. One vote for who you are becoming. Set today’s intent.' },
  { id: 'morning_habits',    name: 'Morning Habits',      enabled: true, time: '08:00', deepLink: 'Home',             days: [1,2,3,4,5,6,7],
    message: 'Morning window. Your habits are waiting — small acts, repeated.' },
  { id: 'midday_log',        name: 'Midday Log',          enabled: true, time: '12:00', deepLink: 'QuickLog',         days: [1,2,3,4,5,6,7],
    message: 'Midday check. Log what is done so far — 20 seconds.' },
  { id: 'afternoon_habits',  name: 'Afternoon Habits',    enabled: true, time: '16:00', deepLink: 'Home',             days: [1,2,3,4,5,6,7],
    message: 'Afternoon. Do not let the day drift. Open your board.' },
  // DISABLED 2026-12-08: Evening Danger Zone (opened SOS) removed
  // { id: 'danger_zone',       name: 'Evening Danger Zone', enabled: true, time: '18:00', deepLink: 'SOS',              days: [1,2,3,4,5,6,7],
  //     message: 'Evening. This is where discipline breaks for most. Stay present, {name}.' },
  { id: 'evening_log',       name: 'Evening Log',         enabled: true, time: '20:00', deepLink: 'QuickLog',         days: [1,2,3,4,5,6,7],
    message: 'Log your day now. Honesty tonight builds tomorrow. Sadhana streak: {streak}.' },
  { id: 'streak_protection', name: 'Sadhana Streak',      enabled: true, time: '21:00', deepLink: 'QuickLog',         days: [1,2,3,4,5,6,7],
    message: 'Sadhana streak: {streak} days. Do not break the chain. One tap.' },
  { id: 'sunday_reflection', name: 'Sunday Reflection',   enabled: true, time: '19:30', deepLink: 'WeeklyReflection', days: [1],
    message: 'Sunday. Close the week — what did it teach you?' },
];

// ── Load notification configs from settings ───────────────────────────
export const getNotificationConfigs = async () => {
  try {
    const raw = await getSetting('notification_configs');
    if (!raw) return DEFAULT_NOTIFICATION_CONFIGS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_NOTIFICATION_CONFIGS;
    // DISABLED 2026-12-08: Danger Zone / SOS slot is off — filter it out of saved configs too
    return parsed.filter(c => c?.id !== 'danger_zone' && c?.deepLink !== 'SOS');
  } catch {
    return DEFAULT_NOTIFICATION_CONFIGS;
  }
};

// ── Schedule all configurable notifications ───────────────────────────
// Called on app startup and after user saves changes in NotificationSettingsScreen.
// Each day in config.days gets its own weekly scheduled notification.
// Identifier format: `karma_config_{id}_{dayNumber}` — easy to cancel by pattern.
export const scheduleConfigurableNotifications = async () => {
  try {
    const masterEnabled = await getSetting('notification_master');
    if (masterEnabled === 'false') {
      console.log('Notifications disabled globally');
      return;
    }

    const permitted = await requestNotificationPermission();
    if (!permitted) return;

    const configs   = await getNotificationConfigs();
    const alterEgo  = (await getSetting('alter_ego')) || 'Gagan';
    let   sadhana   = 0;
    try { sadhana = (await getSadhanaStreak())?.current || 0; } catch {}

    // Cancel all existing configurable notifications first
    await cancelConfigurableNotifications();

    let scheduledCount = 0;

    for (const config of configs) {
      if (!config.enabled) continue;
      if (!config.time || !config.days || config.days.length === 0) continue;

      const [hourStr, minuteStr] = config.time.split(':');
      const hour   = parseInt(hourStr, 10);
      const minute = parseInt(minuteStr, 10);
      if (isNaN(hour) || isNaN(minute)) continue;

      // Fill placeholders: {name} → alter ego, {streak} → Sadhana streak
      const message = (config.message || '')
        .replace(/\{name\}/g,   alterEgo)
        .replace(/\{streak\}/g, String(sadhana))
        .replace('Gagan', alterEgo);

      // Schedule one notification per selected day
      for (const weekday of config.days) {
        const identifier = `karma_config_${config.id}_${weekday}`;

        // Cancel existing before rescheduling
        try {
          await Notifications.cancelScheduledNotificationAsync(identifier);
        } catch {}

        await Notifications.scheduleNotificationAsync({
          identifier,
          content: {
            title:  '☸ Karma',
            body:   message,
            data:   { type: 'configurable', configId: config.id, deepLink: config.deepLink || null },
            sound:  true,
          },
          trigger: {
            type:    Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday, // 1=Sun, 2=Mon...7=Sat (Expo format)
            hour,
            minute,
            repeats: true,
          },
        });
        scheduledCount++;
      }
    }

    console.log(`✅ Scheduled ${scheduledCount} configurable notifications`);
  } catch (error) {
    console.error('scheduleConfigurableNotifications error:', error);
  }
};

// Cancel all karma configurable notifications (by identifier prefix pattern)
export const cancelConfigurableNotifications = async () => {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const toCancel  = scheduled.filter(n => n.identifier?.startsWith('karma_config_'));
    for (const n of toCancel) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    if (toCancel.length > 0) {
      console.log(`Cancelled ${toCancel.length} configurable notifications`);
    }
  } catch (error) {
    console.error('cancelConfigurableNotifications error:', error);
  }
};

// ── Danger Zone Alert (Day 3-4 streak warning) ───────────────────────
// Call this after every break-habit check-in.
// If streak just hit 2 or 3, schedules a one-time 8 AM alert for tomorrow.
export const scheduleDangerZoneAlert = async (streakDay, habitName) => {
  try {
    const masterEnabled = await getSetting('notification_master');
    if (masterEnabled === 'false') return;

    const permitted = await requestNotificationPermission();
    if (!permitted) return;

    const alterEgo = (await getSetting('alter_ego')) || 'Gagan';

    // Cancel any previous danger zone notification
    try {
      await Notifications.cancelScheduledNotificationAsync('karma_danger_zone');
    } catch {}

    if (streakDay !== 2 && streakDay !== 3) return;

    const messages = {
      2: `${alterEgo}, day 3 begins today — this is where you have broken before. The urge will be loudest. Stay present. Open Karma if it gets hard.`,
      3: `${alterEgo}, day 4. You are past the hardest point. One more day and the wall begins to fall. Hold the line today.`,
    };

    // Schedule for 8 AM tomorrow
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(8, 0, 0, 0);

    await Notifications.scheduleNotificationAsync({
      identifier: 'karma_danger_zone',
      content: {
        title: '⚔️ Danger Zone',
        body:  messages[streakDay],
        data:  { type: 'danger_zone', streak: streakDay },
        sound: true,
      },
      trigger: { date: tomorrow },
    });

    console.log(`✅ Danger zone alert scheduled for day ${streakDay + 1}`);
  } catch (error) {
    console.error('scheduleDangerZoneAlert error:', error);
  }
};

// ── Schedule All Notifications (habit + configurable) ─────────────────
// Called on app startup in App.js after splash
export const scheduleAllHabitNotifications = async () => {
  try {
    const masterEnabled = await getSetting('notification_master');
    if (masterEnabled === 'false') {
      console.log('Notifications disabled globally — skipping');
      return;
    }

    const permitted = await requestNotificationPermission();
    if (!permitted) {
      console.warn('No notification permission');
      return;
    }

    // Schedule per-habit reminders
    const habits = await getAllHabits();
    let scheduled = 0;
    for (const habit of habits) {
      if (habit.reminder_type !== 'none' && habit.reminder_time) {
        const result = await scheduleHabitNotification(habit);
        if (result) scheduled++;
      }
    }

    // Schedule configurable smart notifications
    await scheduleConfigurableNotifications();

    console.log(`✅ Scheduled ${scheduled} habit + configurable notifications`);
  } catch (error) {
    console.error('scheduleAllHabitNotifications error:', error);
  }
};

// ── Schedule a Single Habit Notification ─────────────────────────────
export const scheduleHabitNotification = async (habit) => {
  if (!habit?.reminder_time || habit.reminder_type === 'none') return null;
  if (!habit.is_active) return null;
  try {
    const [hourStr, minuteStr] = habit.reminder_time.split(':');
    const hour   = parseInt(hourStr, 10);
    const minute = parseInt(minuteStr, 10);
    if (isNaN(hour) || isNaN(minute)) {
      console.warn(`Invalid reminder time for habit "${habit.name}": ${habit.reminder_time}`);
      return null;
    }

    await cancelHabitNotification(habit.id);

    if (habit.reminder_type === 'hard') {
      await _scheduleHardAlarm(habit, hour, minute);
      return 'hard_alarm';
    }

    const content = {
      title: `☸ Karma — ${habit.name}`,
      body:  _getNotificationBody(habit),
      data:  { habitId: habit.id, type: 'habit_reminder' },
      sound: true,
    };

    // Specific-days habit → one weekly reminder per scheduled day (no reminders on rest days)
    if (habit.frequency === 'specific_days') {
      let firstId = null;
      for (const appDay of parseDays(habit.days)) {
        const id = await Notifications.scheduleNotificationAsync({
          content,
          trigger: {
            type:    Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: toExpoWeekday(appDay),   // Expo: 1=Sun … 7=Sat
            hour,
            minute,
          },
        });
        firstId = firstId || id;
      }
      console.log(`✅ Weekly reminders scheduled for "${habit.name}" (${habit.days}) at ${habit.reminder_time}`);
      return firstId;
    }

    const notifId = await Notifications.scheduleNotificationAsync({
      content,
      trigger: {
        type:    Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        repeats: true,
      },
    });
    console.log(`✅ Notification scheduled for "${habit.name}" at ${habit.reminder_time}`);
    return notifId;
  } catch (error) {
    console.error(`scheduleHabitNotification error for "${habit.name}":`, error);
    return null;
  }
};

// ── Hard Alarm via Android Intent ────────────────────────────────────
const _scheduleHardAlarm = async (habit, hour, minute) => {
  if (Platform.OS !== 'android') {
    console.warn('Hard alarms only supported on Android');
    return;
  }

  const _tryIntent = async (withDays) => {
    const extra = {
      'android.intent.extra.alarm.HOUR':    hour,
      'android.intent.extra.alarm.MINUTES': minute,
      'android.intent.extra.alarm.MESSAGE': `Karma — ${habit.name}`,
      'android.intent.extra.alarm.SKIP_UI': false,
      'android.intent.extra.alarm.VIBRATE': true,
    };
    if (withDays) extra['android.intent.extra.alarm.DAYS'] = _getDaysArray(habit.days);
    await IntentLauncher.startActivityAsync('android.intent.action.SET_ALARM', { extra });
  };

  // Level 1: try with repeat days
  try {
    await _tryIntent(true);
    Alert.alert(
      '⏰ Alarm Created',
      `System alarm set for "${habit.name}" at ${habit.reminder_time}. It will ring even on silent.`,
      [{ text: 'Got It' }]
    );
    return;
  } catch {}

  // Level 2: some clock apps reject the DAYS extra — try without it
  try {
    await _tryIntent(false);
    Alert.alert(
      '⏰ Alarm Created',
      `System alarm set for "${habit.name}" at ${habit.reminder_time}.\n\nNote: repeat days couldn't be pre-set — please confirm days in your Clock app.`,
      [{ text: 'Got It' }]
    );
    return;
  } catch (error) {
    console.error('_scheduleHardAlarm error:', error);
  }

  // Level 3: full fallback to notification
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `⏰ Karma — ${habit.name}`,
      body:  _getNotificationBody(habit),
      data:  { habitId: habit.id, type: 'habit_reminder' },
      sound: true,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, repeats: true },
  });
  Alert.alert(
    '⚠️ Alarm Fallback',
    `Your phone's Clock app couldn't be reached.\nA notification reminder has been set for ${habit.reminder_time} instead.`,
    [{ text: 'OK' }]
  );
};

// ── Cancel a Habit's Notification ────────────────────────────────────
export const cancelHabitNotification = async (habitId) => {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const toCancel  = scheduled.filter(n => n.content?.data?.habitId === habitId);
    for (const notif of toCancel) {
      await Notifications.cancelScheduledNotificationAsync(notif.identifier);
    }
  } catch (error) {
    console.error('cancelHabitNotification error:', error);
  }
};

// ── Cancel All Notifications ──────────────────────────────────────────
export const cancelAllNotifications = async () => {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    console.log('✅ All notifications cancelled');
  } catch (error) {
    console.error('cancelAllNotifications error:', error);
  }
};

// ── Special Notifications (existing — unchanged) ──────────────────────

export const scheduleStreakWarning = async (habitName, streakDays) => {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `🔥 Streak at Risk — ${streakDays} days!`,
        body:  `Don't break your ${streakDays}-day streak on "${habitName}". You have until midnight.`,
        data:  { type: 'streak_warning' },
        sound: true,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 22, minute: 0, repeats: false },
    });
  } catch (error) {
    console.error('scheduleStreakWarning error:', error);
  }
};

export const showMilestoneNotification = async (habitName, days) => {
  const messages = {
    3:   `3 days of "${habitName}". The seed is planted! 🌱`,
    7:   `7 days! One week of karma earned on "${habitName}". 🔥`,
    14:  `14 days! Dhruv's path — you are the Pole Star. ⭐`,
    21:  `21 days! Your brain is rewiring. You're becoming it. 🧠`,
    30:  `30 days! One month of pure karma. ☸`,
    48:  `48 days! You are now in the top 5%. Most quit before this. ⚡`,
    60:  `60 days! Quiet, persistent, unstoppable. 🌊`,
    90:  `90 days! This is no longer a habit. This is who you are. 🔱`,
    180: `180 days! Half a year of karma. Extraordinary. 🏆`,
    365: `365 days! A full year. The sky was always yours. 🌌`,
  };
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `🏆 ${days}-Day Milestone Reached!`,
        body:  messages[days] || `${days} days strong! Keep building karma.`,
        data:  { type: 'milestone' },
        sound: true,
      },
      trigger: null,
    });
  } catch (error) {
    console.error('showMilestoneNotification error:', error);
  }
};

export const schedulePunishmentNotification = async (habitName, level, alterEgo = 'Gagan') => {
  const messages = {
    2: `⚠️ ${alterEgo}, "${habitName}" — you've slipped 3-4 times this week. Pattern forming.`,
    3: `🔴 HARSH: ${alterEgo}, "${habitName}" — 5+ slips. Working against yourself.`,
    4: `⛔ MAXIMUM: ${alterEgo} — "${habitName}" requires full attention. This is serious.`,
  };
  if (!messages[level]) return;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `☸ Karma — Accountability Check`,
        body:  messages[level],
        data:  { type: 'punishment' },
        sound: true,
      },
      trigger: null,
    });
  } catch (error) {
    console.error('schedulePunishmentNotification error:', error);
  }
};

// ── Utility Helpers ───────────────────────────────────────────────────
const _getNotificationBody = (habit) => {
  const bodies = {
    build: [
      `Time for "${habit.name}". Your karma awaits.`,
      `Don't break the chain — "${habit.name}" is waiting.`,
      `☸ "${habit.name}" — every day counts.`,
      `Your streak depends on this moment. "${habit.name}".`,
    ],
    break: [
      `Stay strong. Resist "${habit.name}" today.`,
      `Your discipline is being tested. Hold the line on "${habit.name}".`,
      `Every day you resist "${habit.name}" is karma earned.`,
    ],
  };
  const pool = bodies[habit.type] || bodies.build;
  return pool[Math.floor(Math.random() * pool.length)];
};

const _getDaysArray = (daysString) => {
  const dayMap = { '1': 2, '2': 3, '3': 4, '4': 5, '5': 6, '6': 7, '7': 1 };
  if (!daysString) return [2,3,4,5,6,7,1];
  return daysString.split(',').map(d => dayMap[d]).filter(Boolean);
};

export const getScheduledNotifications    = async () => {
  try { return await Notifications.getAllScheduledNotificationsAsync(); }
  catch { return []; }
};

export const getNotificationPermissionStatus = async () => {
  try { const { status } = await Notifications.getPermissionsAsync(); return status; }
  catch { return 'unknown'; }
};