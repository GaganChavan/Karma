// ─── KARMA APP — DASHBOARD (default tab) ─────────────────────────────
// A personal command centre, not a report. Three questions:
//   Where am I now?  → Your Journey (Rank badge · Level · Gita title · Karma · XP)
//   How is today?    → Today's Dharma · Four Paths (XP per category)
//   What next?       → Karma trend · Habit Consistency · Krishna's Counsel
// Progress is collapsed. Deep analysis → Full Analysis screen.
// Data: services/dashboardService.js

import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar,
  RefreshControl, ActivityIndicator, Animated,
} from 'react-native';
import { SafeAreaView }   from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme, Typography, Spacing, Radius } from '../constants/colors';
import { DateUtils }      from '../utils/dateUtils';
import { getDashboard }   from '../services/dashboardService';
import { PATH_LINE }      from '../constants/paths';

const pctColor = (p, c) => (p === null || p === undefined ? c.textDim : p >= 70 ? c.green : p >= 40 ? c.gold : c.red);
const STATUS_LABEL = { steady: 'steady', building: 'building', attention: 'needs attention', new: 'new' };

const DashboardScreen = ({ navigation }) => {
  const { colors } = useTheme();
  const [data, setData]             = useState(null);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]           = useState(null);
  const [allHabits, setAllHabits]   = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;

  const load = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      setData(await getDashboard());
      setError(null);
      Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }).start();
    } catch (e) {
      console.warn('Dashboard:', e.message);
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };
  useFocusEffect(useCallback(() => { load(); }, []));

  const track = colors.isDark !== false ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  const Bar = ({ pct, color, h = 6 }) => (
    <View style={{ height: h, borderRadius: h, backgroundColor: track, overflow: 'hidden', flex: 1 }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct || 0))}%`, height: '100%', backgroundColor: color, borderRadius: h }} />
    </View>
  );
  const Label = ({ children, color }) => (
    <Text style={{ ...Typography.caption2, color: color || colors.textDim, letterSpacing: 1.8, fontWeight: '700', marginBottom: Spacing.sm }}>{children}</Text>
  );
  const card = [styles.card, { backgroundColor: colors.backgroundCard, borderColor: colors.separator }];

  if (loading) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]} edges={['top']}>
        <ActivityIndicator color={colors.gold} />
      </SafeAreaView>
    );
  }
  if (error || !data) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]} edges={['top']}>
        <Text style={{ ...Typography.headline, color: colors.textPrimary }}>Couldn't load your dashboard</Text>
        <Text style={{ ...Typography.footnote, color: colors.textDim, marginTop: 6, paddingHorizontal: 32, textAlign: 'center' }}>{error}</Text>
        <TouchableOpacity onPress={() => { setLoading(true); load(); }} style={[styles.btn, { borderColor: colors.gold }]}>
          <Text style={{ color: colors.gold, fontWeight: '700' }}>Retry</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const { journey, today, trend, consistency, counsel, progress, paths } = data;
  const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
  const xpText = (n) => (n < 0 ? `−${Math.abs(n).toLocaleString('en-IN')}` : n.toLocaleString('en-IN'));
  const r = journey.level;
  const trendColor = { improving: colors.green, declining: colors.red, steady: colors.gold, new: colors.textDim }[trend.direction];
  const trendIcon = { improving: '▲', declining: '▼', steady: '▬', new: '•' }[trend.direction];
  const habits = allHabits ? consistency.habits : consistency.habits.slice(0, 3);
  const maxWeek = Math.max(100, ...progress.weeks.map(w => w.pct || 0));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <StatusBar barStyle={colors.statusBar || 'light-content'} />
      <Animated.ScrollView
        style={{ opacity: fade }}
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
      >
        {/* ── Header ── */}
        <View style={{ paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.lg }}>
          <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1.5 }}>
            {DateUtils.getDayOfWeek().toUpperCase()} · {DateUtils.formatDate(DateUtils.today())}
          </Text>
          <Text style={{ ...Typography.title2, color: colors.textPrimary, marginTop: 4 }}>
            Your Journey, <Text style={{ color: colors.gold }}>{journey.name}</Text>
          </Text>
        </View>

        {/* ══ 1. YOUR JOURNEY — rank badge · Level · Gita title ══ */}
        <View style={[styles.card, { backgroundColor: colors.goldAlpha15, borderColor: colors.gold + '55' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={[styles.rankBadge, r.badgeIsName && { width: 96 }, { borderColor: r.color, shadowColor: r.color }]}>
              {r.badgeIsName ? (
                <Text style={{ fontSize: 15, fontWeight: '900', color: r.color, textAlign: 'center', lineHeight: 18, paddingHorizontal: 4 }}>
                  {r.badge.split(' ').join('\n')}
                </Text>
              ) : (
                <>
                  <Text style={{ fontSize: 38, fontWeight: '900', color: r.color, lineHeight: 42 }}>{r.badge}</Text>
                  <Text style={{ fontSize: 8, color: r.color, letterSpacing: 1.2, fontWeight: '800' }}>RANK</Text>
                </>
              )}
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.lg }}>
              <Text style={{ ...Typography.title3, color: colors.textPrimary }}>Level {r.level}</Text>
              <Text style={{ ...Typography.callout, color: r.color, fontWeight: '700', marginTop: 2 }}>{r.title}</Text>
              <Text style={{ ...Typography.caption1, color: colors.textMuted, fontStyle: 'italic', marginTop: 1 }}>{r.meaning}</Text>
            </View>
          </View>
          <View style={{ marginTop: Spacing.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ ...Typography.caption1, color: r.holding ? colors.textDim : colors.textMuted }}>{r.label}</Text>
              <Text style={{ ...Typography.caption2, color: colors.textDim }}>provisional</Text>
            </View>
            <Bar pct={r.progress * 100} color={r.holding ? colors.textDim : r.color} h={8} />
            {r.holding && (
              <Text style={{ ...Typography.caption2, color: colors.textDim, marginTop: 6 }}>
                Level protected — you drop to Level {r.level - 1} only below {r.dropBelow} XP
              </Text>
            )}
            {r.nextRank && (
              <Text style={{ ...Typography.caption2, color: colors.textDim, marginTop: 6 }}>
                Next rank · {r.nextRank.badge} at Level {r.nextRank.atLevel} ({r.nextRank.xpNeeded} XP away)
              </Text>
            )}
            {r.nextTitle && (
              <Text style={{ ...Typography.caption2, color: colors.textDim, marginTop: 2 }}>
                Next title · {r.nextTitle.title} at Level {r.nextTitle.atLevel}
              </Text>
            )}
            <Text style={{ ...Typography.caption2, color: colors.textDim, marginTop: 2 }}>Karma title · {journey.title.icon} {journey.title.title}</Text>
          </View>
          <View style={{ flexDirection: 'row', marginTop: Spacing.lg, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.gold + '30' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1.4 }}>KARMA</Text>
              <Text style={{ ...Typography.title2, color: colors.textPrimary }}>{journey.karma}<Text style={{ ...Typography.footnote, color: colors.textDim }}> / 1000</Text></Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1.4 }}>LIFETIME XP</Text>
              <Text style={{ ...Typography.title2, color: journey.xp < 0 ? colors.red : colors.textPrimary }}>{journey.xp.toLocaleString('en-IN')}</Text>
            </View>
          </View>
        </View>

        {/* ══ 2. TODAY'S DHARMA ══ */}
        <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('Home')} style={card}>
          <Label color={today.complete ? colors.green : colors.gold}>TODAY'S DHARMA</Label>
          {today.total === 0 ? (
            <Text style={{ ...Typography.subheadline, color: colors.textMuted }}>No habits due today. A day of rest.</Text>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <Text style={{ fontSize: 34, fontWeight: '800', color: today.complete ? colors.green : colors.gold }}>{today.done}</Text>
                <Text style={{ ...Typography.title3, color: colors.textDim }}>/ {today.total}</Text>
                <Text style={{ ...Typography.footnote, color: colors.textMuted, marginLeft: 6 }}>habits completed</Text>
              </View>
              <View style={{ marginTop: Spacing.sm, marginBottom: Spacing.md }}>
                <Bar pct={(today.done / today.total) * 100} color={today.complete ? colors.green : colors.gold} h={8} />
              </View>
              {today.complete ? (
                <Text style={{ ...Typography.footnote, color: colors.green }}>☸ Every battle won today.</Text>
              ) : (
                <>
                  <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '600' }}>
                    {today.remaining.length} remaining{today.missed ? ` · ${today.missed} missed` : ''}
                  </Text>
                  <Text numberOfLines={2} style={{ ...Typography.footnote, color: colors.textMuted, marginTop: 3 }}>
                    {today.remaining.map(h => `${h.icon} ${h.name}`).join('  ·  ')}
                  </Text>
                </>
              )}
            </>
          )}
        </TouchableOpacity>

        {/* ══ 2b. FOUR PATHS — XP per category ══ */}
        {paths && (
          <View style={card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Label color={colors.gold}>FOUR PATHS</Label>
              <Text style={{ ...Typography.caption2, color: colors.textDim }}>lifetime · this week</Text>
            </View>
            <Text style={{ ...Typography.caption1, color: colors.textMuted, fontStyle: 'italic', marginBottom: Spacing.md }}>“{PATH_LINE}”</Text>
            {paths.paths.map(p => (
              <View key={p.key} style={{ marginBottom: Spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ fontSize: 17, width: 26, textAlign: 'center' }}>{p.icon}</Text>
                  <Text style={{ ...Typography.subheadline, color: colors.textPrimary, fontWeight: '700', flex: 1, marginLeft: 6 }}>
                    {p.name} <Text style={{ ...Typography.caption1, color: colors.textMuted, fontWeight: '400' }}>· {p.english}</Text>
                  </Text>
                  <Text style={{ ...Typography.subheadline, fontWeight: '700', color: p.total < 0 ? colors.red : colors.textPrimary }}>{xpText(p.total)} XP</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 5, paddingLeft: 32, gap: 10 }}>
                  <Bar pct={p.share * 100} color={p.color} h={6} />
                  <Text style={{ ...Typography.caption1, width: 64, textAlign: 'right', color: p.week < 0 ? colors.red : p.week > 0 ? colors.green : colors.textDim }}>
                    {signed(p.week)}{p.trend > 0 ? ' ↑' : p.trend < 0 ? ' ↓' : ''}
                  </Text>
                </View>
              </View>
            ))}
            {paths.uncategorised && (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm }}>
                <Text style={{ fontSize: 15, width: 26, textAlign: 'center', color: colors.textDim }}>?</Text>
                <Text style={{ ...Typography.footnote, color: colors.textMuted, flex: 1, marginLeft: 6 }}>Uncategorised · set a category on the habit</Text>
                <Text style={{ ...Typography.footnote, color: colors.textMuted }}>{xpText(paths.uncategorised.total)} XP</Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.separator }}>
              <Text style={{ fontSize: 17, width: 26, textAlign: 'center', color: colors.gold }}>☸</Text>
              <Text style={{ ...Typography.footnote, color: colors.textSecondary, fontWeight: '600', flex: 1, marginLeft: 6 }}>
                Whole-day <Text style={{ ...Typography.caption1, color: colors.textMuted, fontWeight: '400' }}>· showed up, perfect days</Text>
              </Text>
              <Text style={{ ...Typography.footnote, color: colors.textSecondary, fontWeight: '600' }}>{xpText(paths.wholeDay.total)} XP</Text>
            </View>
          </View>
        )}

        {/* ══ 3. KARMA ══ */}
        <View style={card}>
          <Label>KARMA · LAST 30 DAYS</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
            <Text style={{ fontSize: 34, fontWeight: '800', color: colors.textPrimary }}>{trend.current}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.footnote, color: trendColor, fontWeight: '700' }}>{trendIcon} {trend.message}</Text>
              <Text style={{ ...Typography.caption1, color: colors.textDim, marginTop: 2 }}>Your recent actions, reflected honestly.</Text>
            </View>
          </View>
        </View>

        {/* ══ 4. HABIT CONSISTENCY — summary first ══ */}
        <View style={card}>
          <Label>HABIT CONSISTENCY</Label>
          <Text style={{ ...Typography.subheadline, color: colors.textPrimary, marginBottom: Spacing.md }}>
            <Text style={{ color: colors.green, fontWeight: '700' }}>{consistency.steady} steady</Text>
            {consistency.building ? <Text style={{ color: colors.gold }}>  ·  {consistency.building} building</Text> : null}
            {consistency.attention ? <Text style={{ color: colors.red }}>  ·  {consistency.attention} need attention</Text> : null}
          </Text>
          {habits.map(h => (
            <TouchableOpacity key={h.id} activeOpacity={0.7} onPress={() => navigation.navigate('HabitDetail', { habitId: h.id })} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <Text numberOfLines={1} style={{ ...Typography.footnote, color: colors.textPrimary, flex: 1 }}>{h.icon} {h.name}</Text>
                {h.trend !== null && Math.abs(h.trend) >= 10 && (
                  <Text style={{ ...Typography.caption2, color: h.trend > 0 ? colors.green : colors.red, marginRight: 8 }}>{h.trend > 0 ? '▲' : '▼'}{Math.abs(h.trend)}</Text>
                )}
                {h.streak > 0 && <Text style={{ ...Typography.caption2, color: colors.gold, marginRight: 8 }}>🔥{h.streak}</Text>}
                <Text style={{ ...Typography.footnote, color: pctColor(h.rate, colors), fontWeight: '700', width: 42, textAlign: 'right' }}>
                  {h.rate === null ? '—' : `${h.rate}%`}
                </Text>
              </View>
              <Bar pct={h.rate} color={pctColor(h.rate, colors)} h={4} />
            </TouchableOpacity>
          ))}
          {consistency.habits.length > 3 && (
            <TouchableOpacity onPress={() => setAllHabits(v => !v)}>
              <Text style={{ ...Typography.caption1, color: colors.gold, fontWeight: '700' }}>
                {allHabits ? 'Show less' : `Show all ${consistency.habits.length} habits`}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ══ 5. KRISHNA'S COUNSEL — one insight, one action ══ */}
        <View style={[styles.card, { backgroundColor: colors.backgroundCard, borderColor: colors.gold + '40' }]}>
          <Label color={colors.gold}>KRISHNA'S COUNSEL</Label>
          {counsel.shloka && (
            <View style={{ marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.callout, color: colors.gold, fontWeight: '600' }}>{counsel.shloka.sanskrit}</Text>
              <Text style={{ ...Typography.footnote, color: colors.textSecondary, fontStyle: 'italic', marginTop: 4 }}>"{counsel.shloka.meaning}"</Text>
              <Text style={{ ...Typography.caption2, color: colors.textDim, marginTop: 2 }}>— {counsel.shloka.reference}</Text>
            </View>
          )}
          <View style={{ borderTopWidth: 1, borderTopColor: colors.separator, paddingTop: Spacing.md }}>
            <Text style={{ ...Typography.subheadline, color: colors.textPrimary, fontWeight: '600' }}>{counsel.insight}</Text>
            <Text style={{ ...Typography.footnote, color: colors.textMuted, marginTop: 6 }}>→ {counsel.action}</Text>
          </View>
        </View>

        {/* ══ 6. PERSONAL PROGRESS — collapsed ══ */}
        <View style={card}>
          <TouchableOpacity onPress={() => setShowProgress(v => !v)} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1.8, fontWeight: '700', flex: 1 }}>PERSONAL PROGRESS</Text>
            <Text style={{ color: colors.textDim }}>{showProgress ? '▾' : '▸'}</Text>
          </TouchableOpacity>
          {showProgress && (
            <View style={{ marginTop: Spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 84, gap: 6 }}>
                {progress.weeks.map((w, i) => (
                  <View key={w.start} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                    <Text style={{ ...Typography.caption2, color: colors.textDim, marginBottom: 3 }}>{w.pct ?? ''}</Text>
                    <View style={{ width: '100%', borderRadius: 4, height: w.pct === null ? 3 : `${Math.max(4, (w.pct / maxWeek) * 70)}%`,
                      backgroundColor: w.pct === null ? track : i === 7 ? colors.gold : colors.gold + '70' }} />
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                {progress.weeks.map(w => <Text key={w.start} style={{ flex: 1, textAlign: 'center', ...Typography.caption2, color: colors.textDim }}>{w.label}</Text>)}
              </View>
              {progress.milestones.length > 0 && (
                <View style={{ marginTop: Spacing.md }}>
                  <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1.4, marginBottom: 6 }}>RECENT MILESTONES</Text>
                  {progress.milestones.map((m, i) => (
                    <Text key={i} style={{ ...Typography.footnote, color: colors.textSecondary, paddingVertical: 2 }}>
                      {m.badge} {m.title} · {m.icon} {m.name}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>

        {/* ── Deeper ── */}
        <View style={{ flexDirection: 'row', gap: Spacing.md, marginHorizontal: Spacing.xl, marginTop: Spacing.xs }}>
          <TouchableOpacity onPress={() => navigation.navigate('Analysis')} style={[styles.link, { backgroundColor: colors.backgroundCard, borderColor: colors.separator }]}>
            <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '600' }}>🔍 Full Analysis</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('Stats')} style={[styles.link, { backgroundColor: colors.backgroundCard, borderColor: colors.separator }]}>
            <Text style={{ ...Typography.footnote, color: colors.textPrimary, fontWeight: '600' }}>📊 Full Stats</Text>
          </TouchableOpacity>
        </View>
      </Animated.ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  center:    { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card:      { marginHorizontal: Spacing.xl, marginBottom: Spacing.md, borderRadius: Radius.xl, borderWidth: 1, padding: Spacing.lg },
  rankBadge: { width: 72, height: 72, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.18)', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 8, elevation: 4 },
  link:      { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: Radius.lg, borderWidth: 1 },
  btn:       { marginTop: 16, borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 20, paddingVertical: 8 },
});

export default DashboardScreen;
