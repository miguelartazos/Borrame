import React, { useCallback } from 'react';
import { Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { Text } from '../../tw';
import * as Haptics from 'expo-haptics';
import { useSettings } from '../../store/useSettings';
import { colors, spacing, radii } from '../../ui/tokens';
import { shadows } from '../../ui/shadows';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  accessibilityHint?: string;
}

/**
 * The single primary CTA used across onboarding. Implements the
 * `button-primary` component spec from DESIGN.md verbatim:
 *   - bg: `primary` orange
 *   - text: `bg` (dark, NOT white — white-on-orange fails WCAG AA)
 *   - rounded: `lg` (20)
 *   - padding: `lg` (16)
 *   - shadow: `primaryGlow`
 * Disabled state collapses to `surface`/`textSecondary` per spec; never
 * grays out the orange itself.
 */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  testID,
  accessibilityHint,
}: PrimaryButtonProps) {
  const hapticFeedback = useSettings((s) => s.hapticFeedback);

  const handlePress = useCallback(() => {
    if (disabled || loading) return;
    if (hapticFeedback) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onPress();
  }, [disabled, loading, hapticFeedback, onPress]);

  const isInactive = disabled || loading;

  return (
    <Pressable
      onPress={handlePress}
      disabled={isInactive}
      style={({ pressed }) => [
        styles.button,
        isInactive ? styles.buttonInactive : styles.buttonActive,
        pressed && !isInactive && styles.buttonPressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: isInactive, busy: loading }}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={colors.bg} size="small" />
      ) : (
        <Text style={isInactive ? styles.labelInactive : styles.labelActive}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: '100%',
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonActive: {
    backgroundColor: colors.primary,
    ...shadows.primaryGlow,
  },
  buttonPressed: {
    backgroundColor: colors.primaryMuted,
  },
  buttonInactive: {
    backgroundColor: colors.surface,
  },
  labelActive: {
    color: colors.bg,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  labelInactive: {
    color: colors.textSecondary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
});
