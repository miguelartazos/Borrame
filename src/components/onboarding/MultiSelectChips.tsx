import React, { memo, useCallback } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { View, Text } from '../../tw';
import * as Haptics from 'expo-haptics';
import { Check } from 'lucide-react-native';
import { useSettings } from '../../store/useSettings';
import { colors, spacing, radii } from '../../ui/tokens';

export interface ChipOption<T extends string> {
  id: T;
  label: string;
}

interface MultiSelectChipsProps<T extends string> {
  options: ReadonlyArray<ChipOption<T>>;
  selected: ReadonlyArray<T>;
  onToggle: (id: T) => void;
  testID?: string;
}

/**
 * Multi-select chip group for the personalization screen.
 * Implements the `chip` / `chip-selected` components from DESIGN.md.
 * Selection is fully controlled by the parent — this component is presentational.
 */
function MultiSelectChipsImpl<T extends string>({
  options,
  selected,
  onToggle,
  testID,
}: MultiSelectChipsProps<T>) {
  return (
    <View style={styles.container} testID={testID}>
      {options.map((option) => (
        <Chip
          key={option.id}
          id={option.id}
          label={option.label}
          isSelected={selected.includes(option.id)}
          onToggle={onToggle}
        />
      ))}
    </View>
  );
}

interface ChipProps<T extends string> {
  id: T;
  label: string;
  isSelected: boolean;
  onToggle: (id: T) => void;
}

function ChipImpl<T extends string>({ id, label, isSelected, onToggle }: ChipProps<T>) {
  const hapticFeedback = useSettings((s) => s.hapticFeedback);

  const handlePress = useCallback(() => {
    if (hapticFeedback) {
      Haptics.selectionAsync();
    }
    onToggle(id);
  }, [hapticFeedback, id, onToggle]);

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.chip,
        isSelected ? styles.chipSelected : styles.chipUnselected,
        pressed && styles.chipPressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isSelected }}
      accessibilityLabel={label}
      testID={`onboarding.chip.${id}`}
    >
      {isSelected && <Check size={14} color={colors.bg} strokeWidth={3} />}
      <Text style={isSelected ? styles.labelSelected : styles.labelUnselected}>{label}</Text>
    </Pressable>
  );
}

const Chip = memo(ChipImpl) as typeof ChipImpl;
export const MultiSelectChips = memo(MultiSelectChipsImpl) as typeof MultiSelectChipsImpl;

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.chips,
    minHeight: 44,
  },
  chipUnselected: {
    backgroundColor: colors.surface,
  },
  chipSelected: {
    backgroundColor: colors.primaryMuted,
  },
  chipPressed: {
    opacity: 0.85,
  },
  labelUnselected: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  labelSelected: {
    color: colors.bg,
    fontSize: 14,
    fontWeight: '600',
  },
});
