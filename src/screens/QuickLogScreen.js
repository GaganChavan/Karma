// ─── KARMA APP — QUICK LOG ──────────────────────────────────────────
// One screen, one job: log every habit for today in a few taps.
// The target of the midday / evening / streak-protection notifications.

import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StatusBar,
  ActivityIndicator, Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView }   from 'react-native-safe-area-context';
import { useTheme, Spacing, Radius, Typography } from '../constants/colors';
import {
  getAllHabits, getTodayCheckins, checkIn, getStreak,
} from '../database/habitService';
import { isWFOMode } from '../services/wfoService';
import { runPostCheckin, getSadhanaStreak, getFullStats } from '../services/gamificationService';
import { isScheduledOn } from '../utils/schedule';
import { scheduleConfigurableNotifications } from '../services/notificationService';
import DailyWinModal from '../components/DailyWinModal';

// Status buttons per habit type: [label, status, colorKey]
const BUILD_ACTIONS = [
  { label: 'Done',  status: 'done',    tone: 'green' },
  { label: 'Miss',  status: 'missed',  tone: 'red'   },
  { label: 'Skip',  status: 'skipped', tone: 'dim'   },
];
const BREAK_ACTIONS = [
  { label: 'Held',  status: 'resisted', tone: 'green' },
  { label: 'Slip',  status: 'slip',     tone: 'red'   },
  { label: 'Skip',  status: 'skipped',  tone: 'dim'   },
];

const QuickLogScreen = ({ navigation }) => {
  const { colors } = useTheme();
  const [habits,   setHabits]   = useState([]);
  const [checkins, setCheckins] = useState({});
  const [wfoMode,  setWfoMode]  = useState(false);
  const [sadhana,  setSadhana]  = useState({ current: 0, best: 0 });
  const [loading,  setLoading]  = useState(true);
  const [busy,     setBusy]     = useState(null);   // habitId currently saving
  const [win,      setWin]      = useState({ visible: false, tier: 0, streak: 0, done: 0, total: 0 });

  const _load = async () => {
    try {
      const [h, c, wfo, s] = await Promise.all([
        getAllHabits(), getTodayCheckins(), isWFOMode(), getSadhanaStreak(),
      ]);
      const map = {};
      c.forEach(x => { map[x.habit_id] = x; });
      // rest days hidden
      setHabits((h || []).filter(x => isScheduledOn(x, new Date()))); setCheckins(map); setWfoMode(wfo); setSadhana(s);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { _load(); }, []));

  const _log = async (habit, status) => {
    if (busy) return;
    setBusy(habit.id);
    try {
      await checkIn(habit.id, status);
      const res = await runPostCheckin(habit.id);
      scheduleConfigurableNotifications().catch(() => {});
      await _load();

      if (res.milestone) {
        const m = res.milestone;
        Alert.alert(`${m.badge} ${m.title}`, `${m.desc}\n\n+${m.xp} XP`, [{ text: '🔱 Jai ho' }]);
      }
      if (res.winTier === 2) {
        const gam = await getFullStats();
        navigation.navigate('Celebration', { xpEarned: gam.totalXP, perfectDay: !!res.perfectDay });
      } else if (res.winTier === 0 || res.winTier === 1) {
        setWin({
          visible: true, tier: res.winTier,
          streak: res.sadhana?.current || 0, done: res.doneToday, total: res.totalToday,
        });
      }
    } catch (e) {
      Alert.alert("Couldn't log", e.message);
    } finally {
      setBusy(null);
    }
  };

  const _markRestDone = async () => {
    const pending = habits.filter(h => {
      if (h.is_wfo_skip && wfoMode) return false;
      const st = checkins[h.id]?.status;
      return st !== 'done' && st !== 'resisted';
    });
    if (pending.length === 0) return;
    setBusy(-1);
    try {
      for (const h of pending) {
        await checkIn(h.id, h.type === 'break' ? 'resisted' : 'done');
      }
      const res = await runPostCheckin(pending[pending.length - 1].id);
      scheduleConfigurableNotifications().catch(() => {});
      await _load();
      if (res.winTier === 2) {
        const gam = await getFullStats();
        navigation.navigate('Celebration', { xpEarned: gam.totalXP, perfectDay: !!res.perfectDay });
      }
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setBusy(null);
    }
  };

  const toneColor = (tone, active) => {
    if (!active) return colors.textDim;
    if (tone === 'green') return colors.green;
    if (tone === 'red')   return colors.red;
    return colors.textMuted;
  };

  if (loading) return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
      <StatusBar barStyle="light-content" />
      <ActivityIndicator size="large" color={colors.gold} />
    </View>
  );

  const remaining = habits.filter(h => {
    if (h.is_wfo_skip && wfoMode) return false;
    const st = checkins[h.id]?.status;
    return st !== 'done' && st !== 'resisted';
  }).length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <StatusBar barStyle="light-content" />

      <DailyWinModal
        visible={win.visible}
        tier={win.tier}
        streak={win.streak}
        done={win.done}
        total={win.total}
        onClose={() => setWin(w => ({ ...w, visible: false }))}
      />

      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.xl, paddingVertical: Spacing.lg }}>
        <View>
          <Text style={{ ...Typography.title2, color: colors.textPrimary }}>Log Today</Text>
          <Text style={{ ...Typography.caption1, color: colors.textDim, marginTop: 2 }}>
            ☸ Sadhana streak {sadhana.current} · {remaining === 0 ? 'all logged' : `${remaining} left`}
          </Text>
        </View>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.7} style={{ padding: 6 }}>
          <Text style={{ ...Typography.headline, color: colors.gold }}>Done</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: Spacing.xl, paddingTop: 0, paddingBottom: 40, gap: Spacing.sm + 2 }}>
        {habits.length === 0 && (
          <Text style={{ ...Typography.body, color: colors.textMuted, textAlign: 'center', marginTop: 40 }}>
            No habits yet. Add one first.
          </Text>
        )}

        {habits.map(habit => {
          const isWFOSkip = habit.is_wfo_skip && wfoMode;
          const current   = checkins[habit.id]?.status;
          const actions   = habit.type === 'break' ? BREAK_ACTIONS : BUILD_ACTIONS;

          return (
            <View
              key={habit.id}
              style={{
                backgroundColor: colors.backgroundCard,
                borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.separator,
                padding: Spacing.lg, gap: Spacing.md, opacity: isWFOSkip ? 0.45 : 1,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
                <Text style={{ fontSize: 22 }}>{habit.icon}</Text>
                <Text style={{ ...Typography.headline, color: colors.textPrimary, flex: 1 }} numberOfLines={1}>
                  {habit.name}
                </Text>
                {isWFOSkip && (
                  <Text style={{ ...Typography.caption1, color: colors.textDim }}>⏭ WFO</Text>
                )}
              </View>

              {!isWFOSkip && (
                <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                  {actions.map(a => {
                    const active = current === a.status;
                    return (
                      <TouchableOpacity
                        key={a.status}
                        disabled={!!busy}
                        onPress={() => _log(habit, a.status)}
                        activeOpacity={0.8}
                        style={{
                          flex: 1, alignItems: 'center', paddingVertical: 11,
                          borderRadius: Radius.md, borderWidth: 1.5,
                          borderColor: active ? toneColor(a.tone, true) : colors.separator,
                          backgroundColor: active ? toneColor(a.tone, true) + '18' : 'transparent',
                        }}
                      >
                        {busy === habit.id
                          ? <ActivityIndicator size="small" color={colors.textDim} />
                          : <Text style={{
                              ...Typography.subheadline,
                              color: active ? toneColor(a.tone, true) : colors.textMuted,
                              fontWeight: active ? '700' : '500',
                            }}>{a.label}</Text>}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })}

        {remaining > 0 && (
          <TouchableOpacity
            onPress={_markRestDone}
            disabled={!!busy}
            activeOpacity={0.85}
            style={{
              marginTop: Spacing.md, backgroundColor: colors.gold,
              borderRadius: Radius.lg, paddingVertical: 14, alignItems: 'center',
            }}
          >
            {busy === -1
              ? <ActivityIndicator size="small" color="#000" />
              : <Text style={{ ...Typography.headline, color: '#000' }}>Mark remaining {remaining} as done</Text>}
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default QuickLogScreen;
