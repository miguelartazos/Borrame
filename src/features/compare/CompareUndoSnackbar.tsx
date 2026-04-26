/**
 * 4-second snackbar shown after a successful compare commit. Tap → undo.
 * Auto-dismisses on timeout. Uses RN's standard timer; avoids Reanimated
 * because the surface is small and lives at the bottom of the screen
 * (no risk of dropping deck frames).
 */

import React, { memo, useEffect } from 'react';
import { Pressable, View, Text } from '../../tw';
import { Undo2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

const VISIBLE_FOR_MS = 4000;

export interface CompareUndoSnackbarProps {
  /** When non-null, the snackbar is visible. */
  count: number | null;
  /** Called either by tap (returns true) or auto-dismiss (returns false). */
  onDismiss: (undid: boolean) => void;
}

export const CompareUndoSnackbar = memo<CompareUndoSnackbarProps>(({ count, onDismiss }) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (count === null) return;
    const handle = setTimeout(() => onDismiss(false), VISIBLE_FOR_MS);
    return () => clearTimeout(handle);
  }, [count, onDismiss]);

  if (count === null || count <= 0) return null;

  return (
    <View
      testID="compare.undo.snackbar"
      className="absolute bottom-24 left-4 right-4 flex-row items-center justify-between rounded-2xl bg-zinc-800 px-4 py-3"
    >
      <Text className="flex-1 text-sm text-white" numberOfLines={1}>
        {t('compare.undo.message', { count })}
      </Text>
      <Pressable
        testID="compare.undo.button"
        accessibilityRole="button"
        accessibilityLabel={t('compare.undo.cta')}
        onPress={() => onDismiss(true)}
        className="ml-3 flex-row items-center gap-1 rounded-lg bg-white/10 px-3 py-2"
      >
        <Undo2 size={14} color="#fff" />
        <Text className="text-sm font-semibold text-white">{t('compare.undo.cta')}</Text>
      </Pressable>
    </View>
  );
});
CompareUndoSnackbar.displayName = 'CompareUndoSnackbar';

export const __testing = { VISIBLE_FOR_MS };
