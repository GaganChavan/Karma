// ─── KARMA APP — DAILY WIN MODAL ────────────────────────────────────
// Small, quiet reward that fires at most once per tier per day:
//   tier 0 → first real log of the day  ("You showed up")
//   tier 1 → half the day's habits done ("Half the chariot moves")
// Tier 2 (a perfect day) still uses the full CelebrationScreen.

import React from 'react';
import { View, Text, Modal, TouchableOpacity } from 'react-native';
import { useTheme, Spacing, Radius, Typography } from '../constants/colors';

const TIERS = {
  0: {
    glyph: '☸',
    title: 'You showed up',
    line:  'Logged today. +1 XP. This is the habit that builds every other habit.',
  },
  1: {
    glyph: '🔥',
    title: 'Half the chariot moves',
    line:  'Momentum is with you. Finish what you can — the rest keeps.',
  },
};

const DailyWinModal = ({ visible, tier = 0, streak = 0, done = 0, total = 0, onClose }) => {
  const { colors } = useTheme();
  const t = TIERS[tier] || TIERS[0];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{
        flex: 1, backgroundColor: 'rgba(0,0,0,0.72)',
        alignItems: 'center', justifyContent: 'center', padding: Spacing.xl,
      }}>
        <View style={{
          width: '100%', maxWidth: 360,
          backgroundColor: colors.backgroundCard,
          borderRadius: Radius.xl, borderWidth: 1, borderColor: colors.gold + '40',
          padding: Spacing.xl, alignItems: 'center', gap: Spacing.md,
        }}>
          <Text style={{ fontSize: 44 }}>{t.glyph}</Text>

          <Text style={{ ...Typography.title3, color: colors.gold, textAlign: 'center' }}>
            {t.title}
          </Text>

          <Text style={{ ...Typography.subheadline, color: colors.textMuted, textAlign: 'center', lineHeight: 21 }}>
            {t.line}
          </Text>

          <View style={{ flexDirection: 'row', gap: Spacing.xl, marginTop: Spacing.xs }}>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Text style={{ ...Typography.title3, color: colors.textPrimary }}>{streak}</Text>
              <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1 }}>SADHANA</Text>
            </View>
            {total > 0 && (
              <View style={{ alignItems: 'center', gap: 2 }}>
                <Text style={{ ...Typography.title3, color: colors.textPrimary }}>{done}/{total}</Text>
                <Text style={{ ...Typography.caption2, color: colors.textDim, letterSpacing: 1 }}>TODAY</Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.85}
            style={{
              marginTop: Spacing.sm, alignSelf: 'stretch',
              backgroundColor: colors.gold, borderRadius: Radius.lg,
              paddingVertical: 13, alignItems: 'center',
            }}
          >
            <Text style={{ ...Typography.headline, color: '#000' }}>Continue</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

export default DailyWinModal;
