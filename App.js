// ─── KARMA APP — ROOT (PHASE F-1) ────────────────────────────────────
// Phase F-1 additions:
// - SIP migration flow: SPLASH → IDENTITY → SIP_MIGRATION (once) → APP
// - Auto-skip XP updated to -2 (from -3)
// - Auto-skip toast updated (was "3 XP", now "2 XP per habit")
// - Everything else identical to Phase E

import React, { useState, useEffect, useRef } from 'react';
import { Alert }                    from 'react-native';
import { NavigationContainer }      from '@react-navigation/native';
import { StatusBar }                from 'expo-status-bar';
import { SafeAreaProvider }         from 'react-native-safe-area-context';
import * as Notifications           from 'expo-notifications';
import ErrorBoundary                from './src/components/ErrorBoundary';
import SplashScreen                 from './src/screens/SplashScreen';
import IdentityScreen               from './src/screens/IdentityScreen';
import SIPMigrationScreen           from './src/screens/SIPMigrationScreen';
import AppNavigator                 from './src/navigation/AppNavigator';
import { ThemeProvider, useTheme, updateStaticColors } from './src/constants/ThemeContext';
import { configureNotifications, scheduleAllHabitNotifications } from './src/services/notificationService';
import { getDatabase }              from './src/database/database';
import { getSetting, reconcileXP } from './src/database/habitService';
import { XP_VALUES }                from './src/constants/xpConfig';
import { runAutoSkip }              from './src/services/autoSkipService';

configureNotifications();

const PHASE = {
  SPLASH:         'splash',
  IDENTITY:       'identity',
  SIP_MIGRATION:  'sip_migration',  // Phase F-1: one-time SIP categorisation
  APP:            'app',
};

// ── Auto-skip helpers ─────────────────────────────────────────────────


// ── Inner component ───────────────────────────────────────────────────

const AppInner = ({ autoSkipResult, needsSIPMigration, onSIPComplete }) => {
  const { colors, isDark, toggleTheme } = useTheme();
  const [phase,  setPhase]  = useState(PHASE.SPLASH);
  const navRef              = useRef(null);
  const responseListenerRef = useRef(null);
  const toastShownRef       = useRef(false);

  useEffect(() => { updateStaticColors(colors); }, [colors]);

  useEffect(() => {
    responseListenerRef.current = Notifications.addNotificationResponseReceivedListener(
      response => {
        try {
          const data = response.notification.request.content.data;
          if (!navRef.current) return;
          if (data?.habitId) {
            navRef.current.navigate('HabitDetail', { habitId: data.habitId });
          } else if (data?.deepLink) {
            const ROUTES = {
              QuickLog:         'QuickLog',
              // SOS:              'SOS',   // DISABLED 2026-12-08: SOS off
              Motivation:       'Motivation',
              WeeklyReflection: 'WeeklyReflection',
              Home:             'Main',
              DailyIntent:      'Main',
            };
            const target = ROUTES[data.deepLink] || 'Main';
            if (data.deepLink === 'Home') navRef.current.navigate('Main', { screen: 'Home' });
            else navRef.current.navigate(target);
          }
        } catch (err) {
          console.warn('Notification tap:', err.message);
        }
      }
    );
    return () => {
      if (responseListenerRef.current) {
        Notifications.removeNotificationSubscription(responseListenerRef.current);
      }
    };
  }, []);

  const _handleSplashReady = async () => {
    try { await scheduleAllHabitNotifications(); } catch {}
    setPhase(PHASE.IDENTITY);
  };

  const _enterApp = () => {
    setPhase(PHASE.APP);
    // Auto-skip accountability toast — once per session
    if (!toastShownRef.current && autoSkipResult?.skippedCount > 0) {
      toastShownRef.current = true;
      const { skippedCount, skippedNames, days = 1 } = autoSkipResult;
      const xpLost   = skippedCount * Math.abs(XP_VALUES.auto_skipped);
      const when     = days > 1 ? `the last ${days} days` : 'yesterday';
      const habitList = skippedNames.slice(0, 3).join(', ') +
        (skippedNames.length > 3 ? ` +${skippedNames.length - 3} more` : '');
      setTimeout(() => {
        Alert.alert(
          days > 1 ? `⚠️ ${days} Days — Not Logged` : '⚠️ Yesterday — Not Logged',
          `${skippedCount} habit check-in${skippedCount > 1 ? 's' : ''} had no log ${when}:\n\n${habitList}\n\n-${xpLost} XP deducted.\n\nLog your habits daily. Krishna watches.`,
          [{ text: 'Acknowledged' }]
        );
      }, 800);
    }
  };

  const _handleIdentityDismiss = () => {
    // Phase F-1: show SIP migration if needed, otherwise go straight to app
    if (needsSIPMigration) {
      setPhase(PHASE.SIP_MIGRATION);
    } else {
      _enterApp();
    }
  };

  const _handleSIPComplete = () => {
    onSIPComplete();
    _enterApp();
  };

  const navTheme = {
    dark: isDark,
    colors: {
      primary:      colors.gold,
      background:   colors.background,
      card:         colors.backgroundCard,
      text:         colors.textPrimary,
      border:       colors.separator,
      notification: colors.gold,
    },
  };

  return (
    <>
      <StatusBar
        style={isDark ? 'light' : 'dark'}
        backgroundColor="transparent"
        translucent
      />

      {phase === PHASE.SPLASH && (
        <SplashScreen onReady={_handleSplashReady} />
      )}

      {phase === PHASE.IDENTITY && (
        <IdentityScreen onDismiss={_handleIdentityDismiss} />
      )}

      {/* Phase F-1: one-time SIP category assignment */}
      {phase === PHASE.SIP_MIGRATION && (
        <SIPMigrationScreen onComplete={_handleSIPComplete} />
      )}

      {phase === PHASE.APP && (
        <NavigationContainer theme={navTheme} ref={navRef}>
          <AppNavigator toggleTheme={toggleTheme} />
        </NavigationContainer>
      )}
    </>
  );
};

// ── Root ──────────────────────────────────────────────────────────────

export default function App() {
  const [initialTheme,      setInitialTheme]      = useState(null);
  const [autoSkipResult,    setAutoSkipResult]    = useState(null);
  const [needsSIPMigration, setNeedsSIPMigration] = useState(false);

  useEffect(() => { _initApp(); }, []);

  const _initApp = async () => {
    try {
      // 1. Init DB — runs all Phase F-1 migrations including XP v2 recalculation
      await getDatabase();

      // 2. Auto-skip scan for yesterday
      const result = await runAutoSkip();
      setAutoSkipResult(result);

      // 2b. XP integrity: total_xp must equal SUM(xp_log) — ledger wins
      try { await reconcileXP(); } catch (e) { console.warn('reconcileXP:', e.message); }

      // 3. Check if SIP migration needed (existing habits with no category)
      const sipDone = await getSetting('sip_migration_done');
      if (sipDone !== 'true') {
        const { getDatabase: getDB } = require('./src/database/database');
        const db = await getDatabase();
        const unhcategorised = await db.getFirstAsync(
          "SELECT id FROM habits WHERE is_active = 1 AND category IS NULL LIMIT 1"
        );
        setNeedsSIPMigration(!!unhcategorised);
      }

      // 4. Load saved theme
      const saved = await getSetting('app_theme');
      setInitialTheme(saved || 'dark');
    } catch {
      setInitialTheme('dark');
      setAutoSkipResult({ skippedCount: 0, skippedNames: [] });
    }
  };

  if (!initialTheme) return null;

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider initialTheme={initialTheme}>
          <AppInner
            autoSkipResult={autoSkipResult}
            needsSIPMigration={needsSIPMigration}
            onSIPComplete={() => setNeedsSIPMigration(false)}
          />
        </ThemeProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}