// ─── KARMA APP — HABITS SCREEN (PHASE F-2) ───────────────────────────
// Phase F-2: category tag shown on each habit row
// Everything else identical to Phase E (pause/resume, 7-day dots, etc.)

import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  StatusBar, Alert, ActivityIndicator,
} from 'react-native';
import { SafeAreaView }    from 'react-native-safe-area-context';
import { useFocusEffect }  from '@react-navigation/native';
import { useTheme, Typography, Spacing, Radius } from '../constants/colors';
import { DateUtils }       from '../utils/dateUtils';
import { getDatabase }     from '../database/database';
import {
  archiveHabit, getSetting,
  getPausedHabits, pauseHabit, resumeHabit,
} from '../database/habitService';
import { cancelHabitNotification } from '../services/notificationService';
import { scheduleLabel } from '../utils/schedule';

// Phase F-2: Category config for tags
const CATEGORY_TAG = {
  spiritual:    { icon: '🕉️', label: 'Spiritual',    color: '#BF5AF2' },
  intellectual: { icon: '📚', label: 'Intellectual', color: '#0A84FF' },
  physical:     { icon: '💪', label: 'Physical',     color: '#30D158' },
  conscious:    { icon: '🔥', label: 'Conscious',    color: '#FF453A' },
};

const CATEGORY_ORDER = [
  { key: 'spiritual',    label: 'SPIRITUAL',     icon: '🕉️', color: '#BF5AF2' },
  { key: 'intellectual', label: 'INTELLECTUAL',  icon: '📚', color: '#0A84FF' },
  { key: 'physical',     label: 'PHYSICAL',      icon: '💪', color: '#30D158' },
  { key: 'conscious',    label: 'CONSCIOUS',     icon: '🔥', color: '#FF453A' },
  { key: 'uncategorised',label: 'UNCATEGORISED', icon: '☸',  color: '#8E8E93' },
];

// Returns Mon→Sun dates of current week
const getCurrentWeekDates = () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dow         = today.getDay();
  const daysFromMon = dow === 0 ? 6 : dow - 1;
  const dates       = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - daysFromMon + i);
    dates.push({
      dateStr: DateUtils.toDateString(d),
      label:   ['M','T','W','T','F','S','S'][i],
      isToday: i === daysFromMon,
      isFuture:i > daysFromMon,
    });
  }
  return dates;
};

// Semantic dot style resolver
// Solid = streak impacted (or won). Hollow ring = streak protected.
// Gold=win · Amber=missed · Red=slip · Grey ring=skipped · Orange ring=auto_skipped
const _dotProps = (status, isFuture, isToday, colors) => {
  if (isFuture) return { bg: 'transparent', border: 'transparent', bw: 0, op: 0 };
  if (!status) {
    return isToday
      ? { bg: 'transparent', border: colors.gold, bw: 1.5, op: 0.5 }  // today, not yet logged
      : { bg: colors.textDim, border: 'transparent', bw: 0,   op: 0.12 }; // past, no log
  }
  const tb  = isToday ? colors.gold : 'transparent';
  const tbw = isToday ? 1.5 : 0;
  switch (status) {
    case 'done':
    case 'resisted':     return { bg: '#FFD60A',           border: tb,                                   bw: tbw, op: 1 };
    case 'missed':       return { bg: '#FF9F0A',           border: tb,                                   bw: tbw, op: 1 };
    case 'slip':         return { bg: '#FF453A',           border: tb,                                   bw: tbw, op: 1 };
    case 'skipped':      return { bg: 'transparent',       border: isToday ? colors.gold : '#8E8E93',    bw: 1.5, op: 1 };
    case 'auto_skipped': return { bg: 'transparent',       border: isToday ? colors.gold : '#FF9F0A',   bw: 1.5, op: 1 };
    default:             return { bg: colors.backgroundCard, border: 'transparent',                      bw: 0,   op: 0.3 };
  }
};

// 7-dot strip component
const WeekDots = ({ habitId, weekDates, checkinMap, colors }) => (
  <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
    {weekDates.map((d, i) => {
      const status            = checkinMap[habitId]?.[d.dateStr];
      const { bg, border, bw, op } = _dotProps(status, d.isFuture, d.isToday, colors);
      return (
        <View key={i} style={{ alignItems: 'center', gap: 2 }}>
          <View style={{
            width: 9, height: 9, borderRadius: 5,
            backgroundColor: bg,
            borderWidth: bw,
            borderColor:  border,
            opacity:      op,
          }} />
          <Text style={{ fontSize: 7, color: d.isToday ? colors.gold : colors.textDim }}>
            {d.label}
          </Text>
        </View>
      );
    })}
  </View>
);

const HabitsScreen = ({ navigation }) => {
  const { colors }   = useTheme();
  const [habits,     setHabits]     = useState([]);
  const [paused,     setPaused]     = useState([]);
  const [archived,   setArchived]   = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [checkinMap, setCheckinMap] = useState({});
  const [loading,    setLoading]    = useState(true);
  const [alterEgo,   setAlterEgo]   = useState('Gagan');
  const [error,      setError]      = useState(null);

  const weekDates = getCurrentWeekDates();

  useFocusEffect(useCallback(() => { _loadData(); }, []));

  const _loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const db  = await getDatabase();
      const ego = await getSetting('alter_ego');

      const [active, pausedList, archivedList] = await Promise.all([
        db.getAllAsync('SELECT * FROM habits WHERE is_active=1 AND is_paused=0 ORDER BY sort_order ASC, created_at ASC'),
        getPausedHabits(),
        db.getAllAsync('SELECT * FROM habits WHERE is_active=0 ORDER BY updated_at DESC'),
      ]);

      const fromDate = weekDates[0].dateStr;
      const toDate   = weekDates[6].dateStr;
      const weekCheckins = await db.getAllAsync(
        `SELECT habit_id, date, status FROM checkins WHERE date >= ? AND date <= ?`,
        [fromDate, toDate]
      ) || [];

      const cMap = {};
      weekCheckins.forEach(c => {
        if (!cMap[c.habit_id]) cMap[c.habit_id] = {};
        cMap[c.habit_id][c.date] = c.status;
      });

      setHabits(active     || []);
      setPaused(pausedList  || []);
      setArchived(archivedList || []);
      setCheckinMap(cMap);
      setAlterEgo(ego || 'Gagan');
    } catch (err) {
      setError(err.message || 'Failed to load habits');
    } finally {
      setLoading(false);
    }
  };

  const _archive = (habit) => {
    Alert.alert(
      'Archive Habit',
      `Archive "${habit.name}"?\n\nYour history and streaks are preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Archive', style: 'destructive', onPress: async () => {
          try {
            await archiveHabit(habit.id);
            await cancelHabitNotification(habit.id);
            await _loadData();
          } catch (err) { Alert.alert('Error', err.message); }
        }},
      ]
    );
  };

  const _restore = async (habit) => {
    try {
      const db = await getDatabase();
      await db.runAsync(
        `UPDATE habits SET is_active=1, updated_at=datetime('now','localtime') WHERE id=?`,
        [habit.id]
      );
      await _loadData();
      Alert.alert('✅ Restored', `"${habit.name}" is active again.`);
    } catch (err) { Alert.alert('Error', err.message); }
  };

  const _pause = (habit) => {
    Alert.alert(
      '⏸ Pause Habit',
      `Pause "${habit.name}"?\n\nAll your logs and streaks are preserved. No XP will be affected while paused. Resume anytime.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Pause', onPress: async () => {
          try {
            await pauseHabit(habit.id);
            await cancelHabitNotification(habit.id);
            await _loadData();
          } catch (err) { Alert.alert('Error', err.message); }
        }},
      ]
    );
  };

  const _resume = async (habit) => {
    try {
      await resumeHabit(habit.id);
      await _loadData();
      Alert.alert('▶ Resumed', `"${habit.name}" is back in your daily flow.`);
    } catch (err) { Alert.alert('Error', err.message); }
  };

  const _renderHabit = (habit, isArchived = false) => {
    const accent      = habit.color || colors.gold;
    const todayStr    = DateUtils.today();
    const todayStatus = checkinMap[habit.id]?.[todayStr];
    const doneToday   = todayStatus === 'done' || todayStatus === 'resisted';

    // Phase F-2: category tag
    const catTag = CATEGORY_TAG[habit.category];

    return (
      <TouchableOpacity
        key={habit.id}
        style={[styles.habitRow, {
          borderLeftWidth:  doneToday ? 3 : 0,
          borderLeftColor:  accent,
          opacity:          isArchived ? 0.6 : 1,
        }]}
        onPress={() => { if (!isArchived) navigation.navigate('HabitDetail', { habitId: habit.id }); }}
        activeOpacity={isArchived ? 1 : 0.75}
      >
        {/* Icon */}
        <View style={[styles.habitIcon, { backgroundColor: accent + '20' }]}>
          <Text style={{ fontSize: 22 }}>{habit.icon}</Text>
        </View>

        {/* Info + dots */}
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ ...Typography.callout, color: colors.textPrimary, fontWeight: '600' }}>
            {habit.name}
          </Text>

          {/* Type + frequency + Phase F-2: category tag */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <Text style={{ ...Typography.caption1, fontWeight: '700', color: habit.type === 'build' ? colors.green : colors.red }}>
              {habit.type === 'build' ? '🟢 Build' : '🔴 Break'}
            </Text>
            <Text style={{ ...Typography.caption1, color: colors.textDim }}>·</Text>
            <Text style={{ ...Typography.caption1, color: colors.textDim }}>
              {habit.frequency_type === 'weekly' ? `${habit.weekly_target}×/week` : scheduleLabel(habit)}
            </Text>
            {habit.is_quantifiable ? (
              <>
                <Text style={{ ...Typography.caption1, color: colors.textDim }}>·</Text>
                <Text style={{ ...Typography.caption1, color: colors.textDim }}>
                  {habit.daily_target} {habit.unit}
                </Text>
              </>
            ) : null}
            {/* Phase F-2: category pill */}
            {catTag && (
              <>
                <Text style={{ ...Typography.caption1, color: colors.textDim }}>·</Text>
                <View style={{
                  flexDirection: 'row', alignItems: 'center', gap: 2,
                  backgroundColor: catTag.color + '18',
                  borderRadius: Radius.full,
                  paddingHorizontal: 6, paddingVertical: 1,
                }}>
                  <Text style={{ fontSize: 9 }}>{catTag.icon}</Text>
                  <Text style={{ fontSize: 9, color: catTag.color, fontWeight: '600' }}>{catTag.label}</Text>
                </View>
              </>
            )}
          </View>

          {/* 7-day dots — active habits only */}
          {!isArchived && (
            <WeekDots
              habitId={habit.id}
              weekDates={weekDates}
              checkinMap={checkinMap}
              colors={colors}
            />
          )}
        </View>

        {/* Actions */}
        {isArchived ? (
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.green + '55' }]}
            onPress={() => _restore(habit)}
          >
            <Text style={{ ...Typography.caption1, color: colors.green, fontWeight: '600' }}>Restore</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ gap: 5 }}>
            <TouchableOpacity
              style={[styles.actionBtn, { borderColor: colors.gold + '55' }]}
              onPress={() => navigation.navigate('AddHabit', { habitId: habit.id })}
            >
              <Text style={{ ...Typography.caption1, color: colors.gold, fontWeight: '600' }}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, { borderColor: colors.blue + '55' }]}
              onPress={() => _pause(habit)}
            >
              <Text style={{ ...Typography.caption1, color: colors.blue, fontWeight: '600' }}>⏸ Pause</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, { borderColor: colors.separator }]}
              onPress={() => _archive(habit)}
            >
              <Text style={{ ...Typography.caption1, color: colors.textMuted }}>Archive</Text>
            </TouchableOpacity>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  if (loading) return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      <StatusBar barStyle="light-content" />
      <ActivityIndicator size="large" color={colors.gold} />
      <Text style={{ ...Typography.body, color: colors.textMuted }}>Loading habits...</Text>
    </View>
  );

  if (error) return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      <Text style={{ ...Typography.body, color: colors.red, textAlign: 'center' }}>{error}</Text>
      <TouchableOpacity style={{ backgroundColor: colors.gold, paddingHorizontal: 24, paddingVertical: 12, borderRadius: Radius.lg }} onPress={_loadData}>
        <Text style={{ ...Typography.headline, color: '#000' }}>Retry</Text>
      </TouchableOpacity>
    </View>
  );

  const habitsByCategory = CATEGORY_ORDER
    .map(cat => ({ ...cat, items: habits.filter(h => (h.category || 'uncategorised') === cat.key) }))
    .filter(g => g.items.length > 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.separator }]}>
        <Text style={{ ...Typography.title2, color: colors.textPrimary }}>Habits</Text>
        <TouchableOpacity
          style={{ backgroundColor: colors.gold, paddingHorizontal: 16, paddingVertical: 8, borderRadius: Radius.full }}
          onPress={() => navigation.navigate('AddHabit')}
        >
          <Text style={{ ...Typography.footnote, color: '#000', fontWeight: '700' }}>+ New</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: Spacing.xl }} showsVerticalScrollIndicator={false}>

        {/* Summary */}
        <View style={{ flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.xl }}>
          {[
            { num: habits.filter(h => h.type === 'build').length, label: 'Building', color: colors.green },
            { num: habits.filter(h => h.type === 'break').length, label: 'Breaking', color: colors.red },
            { num: paused.length,      label: 'Paused',   color: colors.blue },
            { num: archived.length,    label: 'Archived', color: colors.textMuted },
          ].map((s, i) => (
            <View key={i} style={{ flex: 1, backgroundColor: colors.backgroundCard, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.separator, padding: Spacing.sm, alignItems: 'center', gap: 3 }}>
              <Text style={{ fontSize: 22, fontWeight: '700', color: s.color }}>{s.num}</Text>
              <Text style={{ ...Typography.caption2, color: colors.textDim }}>{s.label}</Text>
            </View>
          ))}
        </View>

        {/* Week legend */}
        {habits.length > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: Spacing.md, paddingHorizontal: Spacing.xs }}>
            <Text style={{ ...Typography.caption2, color: colors.textDim }}>This week:</Text>
            {[
              { bg: '#FFD60A',     border: 'transparent', bw: 0,   label: 'Done' },
              { bg: '#FF9F0A',     border: 'transparent', bw: 0,   label: 'Missed' },
              { bg: '#FF453A',     border: 'transparent', bw: 0,   label: 'Slip' },
              { bg: 'transparent', border: '#8E8E93',     bw: 1.5, label: 'Skipped' },
              { bg: 'transparent', border: '#FF9F0A',     bw: 1.5, label: 'Auto' },
            ].map((l, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: l.bg, borderWidth: l.bw, borderColor: l.border }} />
                <Text style={{ fontSize: 9, color: colors.textDim }}>{l.label}</Text>
              </View>
            ))}
          </View>
        )}

        {/* SIP category groups */}
        {habitsByCategory.map(group => (
          <React.Fragment key={group.key}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: Spacing.lg, marginBottom: Spacing.xs }}>
              <Text style={{ fontSize: 11 }}>{group.icon}</Text>
              <Text style={[styles.groupLabel, { color: group.color, marginTop: 0, marginBottom: 0 }]}>{group.label}</Text>
              <Text style={{ ...Typography.caption2, color: colors.textDim, marginLeft: 2 }}>— {group.items.length}</Text>
            </View>
            <View style={{ backgroundColor: colors.backgroundCard, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.separator, marginBottom: Spacing.xs }}>
              {group.items.map((h, i) => (
                <View key={h.id}>
                  {i > 0 && <View style={{ height: 1, backgroundColor: colors.separator, marginHorizontal: Spacing.lg }} />}
                  {_renderHabit(h)}
                </View>
              ))}
            </View>
          </React.Fragment>
        ))}

        {/* Empty state */}
        {habits.length === 0 && paused.length === 0 && (
          <View style={{ alignItems: 'center', paddingVertical: 60, gap: 14 }}>
            <Text style={{ fontSize: 56 }}>☸</Text>
            <Text style={{ ...Typography.title3, color: colors.textSecondary, textAlign: 'center' }}>No habits yet, {alterEgo}</Text>
            <Text style={{ ...Typography.body, color: colors.textDim, textAlign: 'center', lineHeight: 24 }}>
              Tap New above to add your first habit.
            </Text>
          </View>
        )}

        {/* Paused section — Phase E */}
        {paused.length > 0 && (
          <View style={{ marginTop: Spacing.xl }}>
            <Text style={[styles.groupLabel, { color: colors.textDim }]}>⏸ PAUSED — {paused.length}</Text>
            <View style={{ backgroundColor: colors.backgroundCard, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.separator }}>
              {paused.map((habit, i) => {
                const catTag = CATEGORY_TAG[habit.category];
                return (
                  <View key={habit.id}>
                    {i > 0 && <View style={{ height: 1, backgroundColor: colors.separator, marginHorizontal: Spacing.lg }} />}
                    <View style={{ flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, gap: Spacing.md, opacity: 0.65, borderLeftWidth: 3, borderLeftColor: colors.textMuted }}>
                      <View style={[styles.habitIcon, { backgroundColor: (habit.color || colors.gold) + '15' }]}>
                        <Text style={{ fontSize: 22 }}>{habit.icon}</Text>
                      </View>
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={{ ...Typography.callout, color: colors.textPrimary, fontWeight: '600' }}>
                          {habit.name}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Text style={{ ...Typography.caption1, color: colors.textMuted }}>
                            Paused · Logs preserved
                          </Text>
                          {catTag && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: catTag.color + '18', borderRadius: Radius.full, paddingHorizontal: 6, paddingVertical: 1 }}>
                              <Text style={{ fontSize: 9 }}>{catTag.icon}</Text>
                              <Text style={{ fontSize: 9, color: catTag.color, fontWeight: '600' }}>{catTag.label}</Text>
                            </View>
                          )}
                        </View>
                      </View>
                      <TouchableOpacity
                        style={[styles.actionBtn, { borderColor: colors.gold + '55', backgroundColor: colors.gold + '15' }]}
                        onPress={() => _resume(habit)}
                      >
                        <Text style={{ ...Typography.caption1, color: colors.gold, fontWeight: '700' }}>▶ Resume</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
            <Text style={{ ...Typography.caption2, color: colors.textDim, textAlign: 'center', marginTop: Spacing.sm }}>
              Paused habits don't affect your Karma Score or XP
            </Text>
          </View>
        )}

        {/* Archived */}
        {archived.length > 0 && (
          <>
            <TouchableOpacity
              style={{ paddingVertical: Spacing.lg, marginTop: Spacing.lg }}
              onPress={() => setShowArchived(!showArchived)}
            >
              <Text style={{ ...Typography.callout, color: colors.textMuted }}>
                {showArchived ? '▼' : '▶'} {archived.length} Archived Habit{archived.length > 1 ? 's' : ''}
              </Text>
            </TouchableOpacity>
            {showArchived && (
              <View style={{ backgroundColor: colors.backgroundCard, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.separator }}>
                {archived.map((h, i) => (
                  <View key={h.id}>
                    {i > 0 && <View style={{ height: 1, backgroundColor: colors.separator, marginHorizontal: Spacing.lg }} />}
                    {_renderHabit(h, true)}
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  header:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xl, paddingVertical: Spacing.lg, borderBottomWidth: 1 },
  groupLabel:{ ...Typography.caption2, letterSpacing: 1.5, marginBottom: Spacing.xs, marginTop: Spacing.lg },
  habitRow:  { flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, gap: Spacing.md, paddingLeft: Spacing.md },
  habitIcon: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  actionBtn: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 5, alignItems: 'center' },
});

export default HabitsScreen;