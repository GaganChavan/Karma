// ─── KARMA APP — FULL ANALYSIS (was the System dashboard) ───────────
// Opened from the dashboard ("Full Analysis") and Stats. Kept intact for
// comparison while the simplified dashboard is evaluated.
// Solo Leveling–style status window on top of the Karma intelligence
// engines in services/intelligenceService.js.
//
// Layout: Status Window → Daily Quest → Total Intelligence → 7 engine
// cards (each collapsible) → [SYSTEM] directives.

import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  StatusBar, RefreshControl, ActivityIndicator, Animated,
} from 'react-native';
import { SafeAreaView }   from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme, Typography, Spacing, Radius } from '../constants/colors';
import { DateUtils }      from '../utils/dateUtils';
import { getSystemDashboard } from '../services/intelligenceService';

// System-window accent (the blue glow of the Solo Leveling interface)
const SYS = '#4AA8FF';

// ── Small building blocks ─────────────────────────────────────────────
const Bar = ({ pct, color, track, height = 6 }) => (
  <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden', flex: 1 }}>
    <View style={{ width: `${Math.max(0, Math.min(100, pct || 0))}%`, height: '100%', backgroundColor: color, borderRadius: height }} />
  </View>
);

const Delta = ({ value, suffix = '' }) => {
  if (value === null || value === undefined) return null;
  const up = value > 0, flat = value === 0;
  const color = flat ? '#8E8E93' : up ? '#30D158' : '#FF453A';
  return <Text style={{ ...Typography.caption1, color, fontWeight: '700' }}>{flat ? '±0' : `${up ? '▲' : '▼'} ${Math.abs(value)}`}{suffix}</Text>;
};

const pctColor = (p) => (p === null || p === undefined ? '#8E8E93' : p >= 80 ? '#30D158' : p >= 60 ? '#4AA8FF' : p >= 40 ? '#FF9F0A' : '#FF453A');
const fmtPct = (p) => (p === null || p === undefined ? '—' : `${p}%`);

// ══════════════════════════════════════════════════════════════════════
const AnalysisScreen = ({ navigation }) => {
  const { colors } = useTheme();
  const [data, setData]         = useState(null);
  const [loading, setLoading]   = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]       = useState(null);
  const [collapsed, setCollapsed] = useState({});
  const [showAllHabits, setShowAllHabits] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;

  const load = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      const d = await getSystemDashboard();
      setData(d);
      setError(null);
      Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }).start();
    } catch (e) {
      console.warn('SystemDashboard:', e.message);
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { load(); }, []));

  const toggle = (k) => setCollapsed(c => ({ ...c, [k]: !c[k] }));
  const track = colors.isDark !== false ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  const sysBg = colors.isDark !== false ? 'rgba(74,168,255,0.06)' : 'rgba(74,168,255,0.08)';

  // ── Card shell ──────────────────────────────────────────────────────
  const Card = ({ id, index, title, subtitle, accent = SYS, children, collapsible = true }) => {
    const isCollapsed = collapsible && collapsed[id];
    return (
      <View style={[styles.card, { backgroundColor: colors.backgroundCard, borderColor: accent + '45' }]}>
        <TouchableOpacity
          activeOpacity={collapsible ? 0.7 : 1}
          onPress={() => collapsible && toggle(id)}
          style={{ flexDirection: 'row', alignItems: 'center', marginBottom: isCollapsed ? 0 : Spacing.md }}
        >
          {index !== undefined && (
            <View style={[styles.indexPill, { borderColor: accent + '70' }]}>
              <Text style={{ ...Typography.caption2, color: accent, fontWeight: '800' }}>{index}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ ...Typography.caption2, color: accent, letterSpacing: 1.6, fontWeight: '800' }}>{title}</Text>
            {subtitle ? <Text style={{ ...Typography.caption1, color: colors.textDim, marginTop: 2 }}>{subtitle}</Text> : null}
          </View>
          {collapsible && <Text style={{ color: colors.textDim, fontSize: 14 }}>{isCollapsed ? '▸' : '▾'}</Text>}
        </TouchableOpacity>
        {!isCollapsed && children}
      </View>
    );
  };

  const Row = ({ label, value, color, right }) => (
    <View style={styles.row}>
      <Text style={{ ...Typography.footnote, color: colors.textMuted, flex: 1 }}>{label}</Text>
      {right || <Text style={{ ...Typography.footnote, color: color || colors.textPrimary, fontWeight: '700' }}>{value}</Text>}
    </View>
  );

  const Metric = ({ label, value, sub, color }) => (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1.2 }}>{label}</Text>
      <Text style={{ fontSize: 26, fontWeight: '800', color: color || colors.textPrimary, marginTop: 2 }}>{value}</Text>
      {sub}
    </View>
  );

  // ── States ──────────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]} edges={['top']}>
        <ActivityIndicator color={SYS} />
        <Text style={{ ...Typography.caption1, color: SYS, marginTop: 12, letterSpacing: 2 }}>[ SYSTEM ] ANALYSING…</Text>
      </SafeAreaView>
    );
  }
  if (error || !data) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]} edges={['top']}>
        <Text style={{ ...Typography.headline, color: colors.textPrimary }}>The System could not load</Text>
        <Text style={{ ...Typography.footnote, color: colors.textDim, marginTop: 6, textAlign: 'center', paddingHorizontal: 32 }}>{error}</Text>
        <TouchableOpacity onPress={() => { setLoading(true); load(); }} style={[styles.btn, { borderColor: SYS }]}>
          <Text style={{ color: SYS, fontWeight: '700' }}>Retry</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const { player, quest, karma, behaviour, consistency, context, patterns, progress, recommendations, total } = data;
  const lvl = player.level;
  const hoursLeft = Math.floor(quest.minutesLeft / 60);
  const minsLeft = quest.minutesLeft % 60;
  const mix = behaviour.mix;
  const mixTotal = Math.max(1, behaviour.total);
  const habitsToShow = showAllHabits ? consistency.habits : consistency.habits.slice(0, 6);
  const maxWeek = Math.max(100, ...progress.weeks.map(w => w.pct || 0));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <StatusBar barStyle={colors.statusBar || 'light-content'} />
      <Animated.ScrollView
        style={{ opacity: fade }}
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={SYS} />}
      >
        {/* ── Header ── */}
        <View style={{ paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.lg }}>
          <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={{ ...Typography.callout, color: colors.gold }}>‹ Back</Text>
          </TouchableOpacity>
          <Text style={{ ...Typography.title2, color: colors.textPrimary, marginTop: 8 }}>Full Analysis</Text>
          <Text style={{ ...Typography.caption1, color: colors.textDim, marginTop: 2 }}>
            {DateUtils.getDayOfWeek().toUpperCase()} · Season day {progress.seasonDay}
          </Text>
        </View>

        {!data.hasData && (
          <View style={[styles.card, { backgroundColor: sysBg, borderColor: SYS + '55' }]}>
            <Text style={{ ...Typography.headline, color: colors.textPrimary }}>No active habits</Text>
            <Text style={{ ...Typography.footnote, color: colors.textMuted, marginTop: 6 }}>Add a habit and the System will start reading you.</Text>
          </View>
        )}

        {/* ══ STATUS WINDOW ══ */}
        <View style={[styles.card, { backgroundColor: sysBg, borderColor: SYS + '66' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={[styles.rankBadge, { borderColor: player.rank.color, shadowColor: player.rank.color }]}>
              <Text style={{ fontSize: 30, fontWeight: '900', color: player.rank.color }}>{player.rank.rank}</Text>
              <Text style={{ fontSize: 8, color: player.rank.color, letterSpacing: 1, fontWeight: '800' }}>RANK</Text>
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.lg }}>
              <Text style={{ ...Typography.title3, color: colors.textPrimary }}>{player.name}</Text>
              <Text style={{ ...Typography.footnote, color: SYS, fontWeight: '700', marginTop: 2 }}>
                Lv. {lvl.level} · {player.hunterClass.icon} {player.hunterClass.name}
              </Text>
              <Text style={{ ...Typography.caption1, color: colors.textDim, marginTop: 2 }}>
                Title: {player.title.icon} {player.title.title}
              </Text>
            </View>
          </View>

          <View style={{ marginTop: Spacing.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ ...Typography.caption1, color: colors.textMuted }}>EXP</Text>
              <Text style={{ ...Typography.caption1, color: lvl.debt ? '#FF453A' : colors.textMuted }}>
                {lvl.debt ? `PENALTY · ${lvl.debt} XP debt` : `${lvl.xp} / ${lvl.nextMin}`}
              </Text>
            </View>
            <Bar pct={lvl.debt ? 0 : lvl.progress * 100} color={SYS} track={track} height={8} />
          </View>

          <View style={{ marginTop: Spacing.lg }}>
            {player.stats.map(s => (
              <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                <Text style={{ width: 38, ...Typography.caption1, color: s.color, fontWeight: '800' }}>{s.key}</Text>
                <Bar pct={s.value} color={s.color} track={track} />
                <Text style={{ width: 40, textAlign: 'right', ...Typography.caption1, color: colors.textPrimary, fontWeight: '700' }}>
                  {s.value === null ? '—' : s.value}
                </Text>
              </View>
            ))}
            <Text style={{ ...Typography.caption2, color: colors.textDim, marginTop: 2 }}>
              STR physical · INT intellectual · SPI spiritual · WIL habits overcome · VIT bounce-back (30 days)
            </Text>
          </View>

          {player.rank.next && (
            <View style={{ marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: track }}>
              <Text style={{ ...Typography.caption1, color: colors.textMuted }}>
                {player.rank.pointsToNext} karma to <Text style={{ color: player.rank.next.color, fontWeight: '800' }}>{player.rank.next.rank}-Rank</Text>
              </Text>
            </View>
          )}
        </View>

        {/* ══ DAILY QUEST ══ */}
        {quest.total > 0 && (
          <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('Home')}
            style={[styles.card, { backgroundColor: colors.backgroundCard, borderColor: (quest.complete ? '#30D158' : SYS) + '55' }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm }}>
              <Text style={{ ...Typography.caption2, color: quest.complete ? '#30D158' : SYS, letterSpacing: 1.6, fontWeight: '800', flex: 1 }}>
                {quest.complete ? '✓ DAILY QUEST COMPLETE' : '[!] DAILY QUEST'}
              </Text>
              <Text style={{ ...Typography.caption1, color: colors.textDim }}>⏱ {hoursLeft}h {minsLeft}m</Text>
            </View>
            <Text style={{ ...Typography.footnote, color: colors.textMuted, marginBottom: Spacing.md }}>
              {quest.complete ? 'Reward secured. Rest is part of training.' : 'Complete today\'s habits. Unlogged quests are penalised.'}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: Spacing.md }}>
              <Bar pct={(quest.done / quest.total) * 100} color={quest.complete ? '#30D158' : SYS} track={track} height={8} />
              <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '800' }}>{quest.done}/{quest.total}</Text>
            </View>
            {quest.items.slice(0, 8).map(q => (
              <View key={q.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 3 }}>
                <Text style={{ width: 22, color: q.ok ? '#30D158' : q.status ? '#FF453A' : colors.textDim }}>{q.ok ? '✓' : q.status ? '✗' : '○'}</Text>
                <Text numberOfLines={1} style={{ ...Typography.footnote, flex: 1, color: q.ok ? colors.textDim : colors.textPrimary, textDecorationLine: q.ok ? 'line-through' : 'none' }}>
                  {q.icon} {q.name}
                </Text>
              </View>
            ))}
            {quest.items.length > 8 && <Text style={{ ...Typography.caption1, color: colors.textDim, marginTop: 4 }}>+{quest.items.length - 8} more · tap to open Home</Text>}
          </TouchableOpacity>
        )}

        {/* ══ 8. TOTAL INTELLIGENCE ENGINE ══ */}
        <Card id="total" index="Σ" title="TOTAL INTELLIGENCE ENGINE" subtitle="All engines combined into one Power Score">
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md }}>
            <Text style={{ fontSize: 52, fontWeight: '900', color: SYS, lineHeight: 58 }}>{total.power}</Text>
            <View style={{ marginLeft: Spacing.md }}>
              <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1.4 }}>POWER · GRADE</Text>
              <Text style={{ fontSize: 26, fontWeight: '900', color: colors.textPrimary }}>{total.grade}</Text>
            </View>
          </View>
          {total.components.map(c => (
            <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 7 }}>
              <Text style={{ width: 104, ...Typography.caption1, color: colors.textMuted }}>{c.label}</Text>
              <Bar pct={c.value} color={pctColor(c.value)} track={track} />
              <Text style={{ width: 52, textAlign: 'right', ...Typography.caption1, color: colors.textDim }}>{c.value} ×{Math.round(c.weight * 100)}%</Text>
            </View>
          ))}
          <Text style={{ ...Typography.footnote, color: colors.textSecondary, marginTop: Spacing.sm, fontStyle: 'italic' }}>{total.verdict}</Text>
        </Card>

        {/* ══ 1. KARMA INTELLIGENCE ══ */}
        <Card id="karma" index="1" title="KARMA INTELLIGENCE" subtitle="Your score, its direction, and your rank" accent="#F5A623">
          <View style={{ flexDirection: 'row' }}>
            <Metric label="KARMA 30D" value={karma.score} color={colors.gold} sub={<Delta value={karma.delta} suffix=" vs prev" />} />
            <Metric label="MOMENTUM 7D" value={karma.momentum} color={SYS} sub={<Delta value={karma.momentumDelta} suffix=" vs prev" />} />
            <Metric label="RANK" value={karma.rank.rank} color={karma.rank.color}
              sub={<Text style={{ ...Typography.caption2, color: colors.textDim }}>{karma.trend === 'new' ? 'calibrating' : karma.trend}</Text>} />
          </View>
          {karma.rank.next && (
            <View style={{ marginTop: Spacing.lg }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ ...Typography.caption1, color: colors.textMuted }}>{karma.rank.rank} → {karma.rank.next.rank}</Text>
                <Text style={{ ...Typography.caption1, color: colors.textMuted }}>{karma.rank.pointsToNext} pts to go</Text>
              </View>
              <Bar pct={karma.rank.progress * 100} color={karma.rank.next.color} track={track} />
            </View>
          )}
        </Card>

        {/* ══ 2. BEHAVIOUR ANALYSIS ENGINE ══ */}
        <Card id="behaviour" index="2" title="BEHAVIOUR ANALYSIS ENGINE" subtitle="How you actually respond — last 30 days" accent="#BF5AF2">
          <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: track, marginBottom: 8 }}>
            {[['done', '#30D158'], ['resisted', '#34C7A0'], ['missed', '#FF9F0A'], ['slip', '#FF453A'], ['unlogged', '#636366']].map(([k, c]) =>
              mix[k] > 0 ? <View key={k} style={{ flex: mix[k] / mixTotal, backgroundColor: c }} /> : null
            )}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: Spacing.md }}>
            {[['Done', mix.done, '#30D158'], ['Resisted', mix.resisted, '#34C7A0'], ['Missed', mix.missed, '#FF9F0A'], ['Slip', mix.slip, '#FF453A'], ['Unlogged', mix.unlogged, '#636366']].map(([l, v, c]) => (
              <Text key={l} style={{ ...Typography.caption1, color: colors.textMuted }}><Text style={{ color: c }}>●</Text> {l} {v}</Text>
            ))}
          </View>
          <Row label="Honesty index (days logged)" value={fmtPct(behaviour.honesty)} color={pctColor(behaviour.honesty)} />
          <Row label="Recovery (win after a miss)" value={fmtPct(behaviour.recovery)} color={pctColor(behaviour.recovery)} />
          <Row label="Stability (day-to-day)" value={fmtPct(behaviour.stability)} color={pctColor(behaviour.stability)} />
          <View style={[styles.callout, { backgroundColor: '#BF5AF214', borderColor: '#BF5AF240' }]}>
            <Text style={{ ...Typography.footnote, color: '#BF5AF2', fontWeight: '800' }}>
              CLASS: {behaviour.hunterClass.icon} {behaviour.hunterClass.name}
            </Text>
            <Text style={{ ...Typography.footnote, color: colors.textSecondary, marginTop: 4 }}>{behaviour.hunterClass.desc}</Text>
          </View>
        </Card>

        {/* ══ 3. HABIT CONSISTENCY INTELLIGENCE ══ */}
        <Card id="consistency" index="3" title="HABIT CONSISTENCY INTELLIGENCE" subtitle={`${consistency.mastered} mastered · ${consistency.fragile} fragile`} accent="#30D158">
          {habitsToShow.map(h => (
            <TouchableOpacity key={h.id} activeOpacity={0.7} onPress={() => navigation.navigate('HabitDetail', { habitId: h.id })} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <Text numberOfLines={1} style={{ ...Typography.footnote, color: colors.textPrimary, flex: 1 }}>{h.icon} {h.name}</Text>
                {h.trend !== null && Math.abs(h.trend) >= 10 && (
                  <Text style={{ ...Typography.caption2, color: h.trend > 0 ? '#30D158' : '#FF453A', marginRight: 8 }}>{h.trend > 0 ? '▲' : '▼'}{Math.abs(h.trend)}</Text>
                )}
                {h.streak > 0 && <Text style={{ ...Typography.caption2, color: colors.gold, marginRight: 8 }}>🔥{h.streak}</Text>}
                <Text style={{ ...Typography.caption2, color: pctColor(h.rate), fontWeight: '800', width: 62, textAlign: 'right' }}>{h.label.toUpperCase()}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Bar pct={h.rate} color={pctColor(h.rate)} track={track} height={5} />
                <Text style={{ ...Typography.caption2, color: colors.textDim, width: 34, textAlign: 'right' }}>{fmtPct(h.rate)}</Text>
              </View>
            </TouchableOpacity>
          ))}
          {consistency.habits.length > 6 && (
            <TouchableOpacity onPress={() => setShowAllHabits(v => !v)}>
              <Text style={{ ...Typography.caption1, color: SYS, fontWeight: '700', marginTop: 2 }}>
                {showAllHabits ? 'Show less' : `Show all ${consistency.habits.length}`}
              </Text>
            </TouchableOpacity>
          )}
        </Card>

        {/* ══ 4. CONTEXT INTELLIGENCE ══ */}
        <Card id="context" index="4" title="CONTEXT INTELLIGENCE" subtitle="When and where you win — last 9 weeks" accent="#5AC8FA">
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 92, gap: 6, marginBottom: 6 }}>
            {context.weekday.map(d => (
              <View key={d.day} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                <Text style={{ ...Typography.caption2, color: colors.textDim, marginBottom: 3 }}>{d.pct ?? '—'}</Text>
                <View style={{
                  width: '100%', borderRadius: 4, height: `${Math.max(4, (d.pct || 0) * 0.7)}%`,
                  backgroundColor: context.worstDay?.day === d.day ? '#FF453A' : context.bestDay?.day === d.day ? '#30D158' : '#5AC8FA88',
                }} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: Spacing.md }}>
            {context.weekday.map(d => <Text key={d.day} style={{ flex: 1, textAlign: 'center', ...Typography.caption2, color: colors.textDim }}>{d.short}</Text>)}
          </View>
          <Row label="Weekdays vs weekends" value={`${fmtPct(context.weekdayPct)} · ${fmtPct(context.weekendPct)}`} />
          {context.timeBuckets.map(b => <Row key={b.key} label={b.label} value={fmtPct(b.pct)} color={pctColor(b.pct)} />)}
          {context.categories.length > 0 && <View style={{ height: 1, backgroundColor: track, marginVertical: 6 }} />}
          {context.categories.map(b => <Row key={b.key} label={b.label} value={fmtPct(b.pct)} color={pctColor(b.pct)} />)}
          <Row label="High vs low energy mornings"
            value={context.energy ? `${context.energy.high}% · ${context.energy.low}%` : 'log mood to unlock'}
            color={context.energy ? colors.textPrimary : colors.textDim} />
          {context.wfoMode && <Text style={{ ...Typography.caption1, color: SYS, marginTop: 6 }}>🏙️ Travel mode active — travel-skip habits excluded</Text>}
        </Card>

        {/* ══ 5. BEHAVIOURAL PATTERN INTELLIGENCE ══ */}
        <Card id="patterns" index="5" title="BEHAVIOURAL PATTERN INTELLIGENCE" subtitle="Triggers, chains and walls" accent="#FF9F0A">
          <Row label="🗝️ Keystone habit"
            value={patterns.keystone ? `${patterns.keystone.name} (+${patterns.keystone.lift}%)` : 'not detected yet'}
            color={patterns.keystone ? '#30D158' : colors.textDim} />
          <Row label="🧱 Streak wall (usual break)" value={patterns.streakWall ? `day ${patterns.streakWall}` : 'not enough data'} color={patterns.streakWall ? '#FF9F0A' : colors.textDim} />
          <Row label="⚠️ Slips (9 weeks)" value={String(patterns.slipCount)} />
          {patterns.slipTime && <Row label="🕐 Riskiest time" value={patterns.slipTime.key} />}
          {patterns.slipMood && <Row label="😶 Mood before slip" value={patterns.slipMood.key} />}
          {patterns.triggers.length > 0 && (
            <>
              <Text style={[styles.subhead, { color: colors.textDim }]}>TOP TRIGGERS</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {patterns.triggers.map(t => (
                  <View key={t.key} style={[styles.chip, { borderColor: '#FF9F0A50' }]}>
                    <Text style={{ ...Typography.caption1, color: colors.textPrimary }}>{t.icon} {t.label} ×{t.count}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
          {patterns.missReasons.length > 0 && (
            <>
              <Text style={[styles.subhead, { color: colors.textDim }]}>WHY YOU MISS</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {patterns.missReasons.map(t => (
                  <View key={t.key} style={[styles.chip, { borderColor: colors.separator }]}>
                    <Text style={{ ...Typography.caption1, color: colors.textPrimary }}>{t.icon} {t.label} ×{t.count}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
          {patterns.signals.length > 0 && <Text style={[styles.subhead, { color: colors.textDim }]}>SIGNALS</Text>}
          {patterns.signals.map((s, i) => (
            <View key={i} style={[styles.callout, { borderColor: (s.color || '#FF9F0A') + '40', backgroundColor: (s.color || '#FF9F0A') + '10', marginTop: i ? 6 : 0 }]}>
              <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '700' }}>{s.icon} {s.title}</Text>
              <Text style={{ ...Typography.caption1, color: colors.textMuted, marginTop: 3 }}>{s.detail}</Text>
            </View>
          ))}
        </Card>

        {/* ══ 6. PERSONAL PROGRESS INTELLIGENCE ══ */}
        <Card id="progress" index="6" title="PERSONAL PROGRESS INTELLIGENCE" subtitle="Your 8-week curve" accent="#FFD60A">
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: 6, marginBottom: 6 }}>
            {progress.weeks.map((w, i) => (
              <View key={w.start} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                <Text style={{ ...Typography.caption2, color: colors.textDim, marginBottom: 3 }}>{w.pct ?? ''}</Text>
                <View style={{
                  width: '100%', borderRadius: 4,
                  height: w.pct === null ? 3 : `${Math.max(4, (w.pct / maxWeek) * 70)}%`,
                  backgroundColor: w.pct === null ? track : i === 7 ? '#FFD60A' : '#FFD60A66',
                }} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: Spacing.md }}>
            {progress.weeks.map(w => <Text key={w.start} style={{ flex: 1, textAlign: 'center', ...Typography.caption2, color: colors.textDim }}>{w.label}</Text>)}
          </View>
          <Row label="This week vs last" right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '700' }}>{fmtPct(progress.thisWeek)} · {fmtPct(progress.lastWeek)}</Text>
              {progress.thisWeek !== null && progress.lastWeek !== null && <Delta value={progress.thisWeek - progress.lastWeek} />}
            </View>
          } />
          <Row label="Best week" value={progress.bestWeek ? `${progress.bestWeek.pct}%` : '—'} />
          <Row label="Wins this season" value={String(progress.seasonWins)} color={colors.gold} />
          <Row label="Total XP" value={String(progress.totalXP)} color={progress.totalXP < 0 ? '#FF453A' : colors.textPrimary} />
          <Row label="Level" value={`Lv. ${progress.level.level}`} color={SYS} />
        </Card>

        {/* ══ 7. RECOMMENDATION INTELLIGENCE ══ */}
        <Card id="recs" index="7" title="RECOMMENDATION INTELLIGENCE" subtitle="What the System wants you to do next" collapsible={false}>
          {recommendations.length === 0 && (
            <Text style={{ ...Typography.footnote, color: colors.textMuted }}>No directives right now. Keep the chain.</Text>
          )}
          {recommendations.map((r, i) => (
            <View key={i} style={[styles.sysMsg, { borderColor: SYS + '55', backgroundColor: sysBg, marginTop: i ? 8 : 0 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                <Text style={{ ...Typography.caption2, color: SYS, fontWeight: '800', letterSpacing: 1.2 }}>[SYSTEM]</Text>
                <Text style={{ ...Typography.caption2, color: colors.textDim }}>{r.engine}</Text>
              </View>
              <Text style={{ ...Typography.subheadline, color: colors.textPrimary, fontWeight: '700' }}>{r.icon} {r.title}</Text>
              <Text style={{ ...Typography.footnote, color: colors.textMuted, marginTop: 4 }}>{r.detail}</Text>
            </View>
          ))}
        </Card>

        {/* ── Footer links ── */}
        <View style={{ flexDirection: 'row', gap: Spacing.md, marginHorizontal: Spacing.xl, marginTop: Spacing.sm }}>
          <TouchableOpacity onPress={() => navigation.navigate('Stats')} style={[styles.link, { backgroundColor: colors.backgroundCard, borderColor: colors.separator }]}>
            <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '600' }}>📊 Full Stats</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('Motivation')} style={[styles.link, { backgroundColor: colors.backgroundCard, borderColor: colors.separator }]}>
            <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '600' }}>📖 Read Letters</Text>
          </TouchableOpacity>
        </View>
      </Animated.ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  center:    { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card:      { marginHorizontal: Spacing.xl, marginBottom: Spacing.md, borderRadius: Radius.xl, borderWidth: 1, padding: Spacing.lg },
  indexPill: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  rankBadge: { width: 64, height: 64, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.6, shadowRadius: 10, elevation: 6, backgroundColor: 'rgba(0,0,0,0.25)' },
  row:       { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  callout:   { marginTop: Spacing.md, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1 },
  subhead:   { ...Typography.caption2, letterSpacing: 1.4, fontWeight: '700', marginTop: Spacing.md, marginBottom: 6 },
  chip:      { borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  sysMsg:    { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md },
  link:      { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: Radius.lg, borderWidth: 1 },
  btn:       { marginTop: 16, borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 20, paddingVertical: 8 },
});

export default AnalysisScreen;
