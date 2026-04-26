import React, { memo, useCallback } from 'react';
import { Pressable, View, Text } from '../../tw';
import { useTranslation } from 'react-i18next';
import { useHaptics } from '../../hooks/useHaptics';
import * as Haptics from 'expo-haptics';

export interface CompareCommitBarProps {
  markedCount: number;
  isCommitting: boolean;
  onSkip: () => void;
  onCommit: () => void;
}

export const CompareCommitBar = memo<CompareCommitBarProps>(
  ({ markedCount, isCommitting, onSkip, onCommit }) => {
    const { t } = useTranslation();
    const haptics = useHaptics();

    const handleSkip = useCallback(() => {
      haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSkip();
    }, [haptics, onSkip]);

    const handleCommit = useCallback(() => {
      haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onCommit();
    }, [haptics, onCommit]);

    const commitDisabled = markedCount === 0 || isCommitting;

    return (
      <View className="flex-row gap-3 px-4 pb-6 pt-3">
        <Pressable
          testID="compare.cta.skip"
          accessibilityRole="button"
          onPress={handleSkip}
          className="flex-1 items-center justify-center rounded-2xl bg-white/10 py-4"
        >
          <Text className="text-base font-semibold text-white">{t('compare.cta.skip')}</Text>
        </Pressable>
        <Pressable
          testID="compare.cta.commit"
          accessibilityRole="button"
          accessibilityState={{ disabled: commitDisabled }}
          disabled={commitDisabled}
          onPress={handleCommit}
          className={`flex-[2] items-center justify-center rounded-2xl py-4 ${
            commitDisabled ? 'bg-red-500/30' : 'bg-red-500'
          }`}
        >
          <Text className="text-base font-semibold text-white">
            {markedCount === 0
              ? t('compare.cta.commitZero')
              : t('compare.cta.commit', { count: markedCount })}
          </Text>
        </Pressable>
      </View>
    );
  }
);

CompareCommitBar.displayName = 'CompareCommitBar';
