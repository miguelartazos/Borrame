import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, spacing, radii } from '../../ui/tokens';

interface OnboardingProgressProps {
  current: number; // 1-indexed
}

export const ONBOARDING_TOTAL_STEPS = 5;
const STEPS = Array.from({ length: ONBOARDING_TOTAL_STEPS }, (_, i) => i + 1);

/**
 * Five-dot progress indicator. Active dot is `primary` orange; the rest are
 * `line` (subtle dividers). Respects DESIGN.md "one primary element per
 * screen" rule by being visually quiet.
 */
export function OnboardingProgress({ current }: OnboardingProgressProps) {
  const { t } = useTranslation();

  return (
    <View
      style={styles.container}
      accessibilityRole="progressbar"
      accessibilityLabel={t('onboarding.progress.step', {
        current,
        total: ONBOARDING_TOTAL_STEPS,
      })}
      testID="onboarding.progress"
    >
      {STEPS.map((step) => (
        <View
          key={step}
          style={[styles.dot, step === current ? styles.dotActive : styles.dotInactive]}
        />
      ))}
    </View>
  );
}

const DOT_SIZE = 6;
const ACTIVE_DOT_WIDTH = 24;

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: DOT_SIZE,
  },
  dot: {
    height: DOT_SIZE,
    borderRadius: radii.full,
  },
  dotActive: {
    width: ACTIVE_DOT_WIDTH,
    backgroundColor: colors.primary,
  },
  dotInactive: {
    width: DOT_SIZE,
    backgroundColor: colors.line,
  },
});
