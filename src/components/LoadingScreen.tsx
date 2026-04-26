import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { MascotAnimation } from './MascotAnimation';
import { colors, spacing } from '../ui/tokens';
import type { InitializationProgress } from '../services/initializationService';

interface LoadingScreenProps {
  progress?: InitializationProgress;
  error?: string;
}

const STEP_LOADING_KEYS: Record<string, string> = Object.freeze({
  database: 'landing.loading.preparing',
  indexing: 'landing.loading.indexing',
  albums: 'landing.loading.albums',
  preparing: 'landing.loading.organizing',
  finalizing: 'landing.loading.finalizing',
  complete: 'landing.loading.complete',
});

const FALLBACK_KEYS = [
  'landing.loading.preparing',
  'landing.loading.organizing',
  'landing.loading.finalizing',
];

/**
 * Brief loading screen shown after onboarding completes and the DB needs to
 * recover (rare: reinstall, data wipe, migration). Replaces the old
 * LandingScreen, which used to also gate first-run — that role moved to the
 * (onboarding) route group.
 */
export function LoadingScreen({ progress, error }: LoadingScreenProps) {
  const { t } = useTranslation();
  const [fallbackIndex, setFallbackIndex] = useState(0);

  useEffect(() => {
    if (progress) return;
    const interval = setInterval(() => {
      setFallbackIndex((prev) => (prev + 1) % FALLBACK_KEYS.length);
    }, 2000);
    return () => clearInterval(interval);
  }, [progress]);

  const messageKey = error
    ? 'landing.error.initialization'
    : progress
      ? (STEP_LOADING_KEYS[progress.step] ?? 'landing.loading.preparing')
      : FALLBACK_KEYS[fallbackIndex];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.content}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <MascotAnimation variant="idle" />
        </View>

        <View style={styles.progressContainer}>
          <Text style={[styles.loadingText, error && styles.errorText]}>{t(messageKey)}</Text>
          {progress && !error && (
            <View style={styles.progressBar}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, (progress.progress / Math.max(1, progress.total)) * 100)}%`,
                  },
                ]}
              />
            </View>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    paddingHorizontal: spacing['2xl'],
  },
  progressContainer: {
    alignItems: 'center',
    width: '100%',
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 16,
    textAlign: 'center',
  },
  errorText: {
    color: colors.danger,
  },
  progressBar: {
    height: 4,
    backgroundColor: colors.line,
    borderRadius: 2,
    marginTop: spacing.md,
    width: 200,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 2,
  },
});
