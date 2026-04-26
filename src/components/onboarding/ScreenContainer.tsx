import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View } from '../../tw';
import { colors, spacing } from '../../ui/tokens';

interface ScreenContainerProps {
  children: React.ReactNode;
  testID?: string;
}

/**
 * SafeArea wrapper used by every onboarding screen.
 * - Owns the calm-utility `bg` background.
 * - Applies screen-level vertical rhythm (`3xl` top/bottom) per DESIGN.md.
 * - Centered, single-column layout. Children are responsible for their own
 *   inner spacing — this wrapper only handles the page frame.
 */
export function ScreenContainer({ children, testID }: ScreenContainerProps) {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']} testID={testID}>
      <View style={styles.content}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flex: 1,
    paddingHorizontal: spacing['2xl'],
    paddingTop: spacing['3xl'],
    paddingBottom: spacing['3xl'],
  },
});
