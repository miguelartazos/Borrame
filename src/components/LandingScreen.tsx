import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { MascotAnimation } from './MascotAnimation';
import { theme } from '../ui/theme';
import type { InitializationProgress } from '../services/initializationService';

interface LandingScreenProps {
  onContinue: () => void;
  isInitializing?: boolean;
  progress?: InitializationProgress;
  error?: string;
}

export function LandingScreen({
  onContinue,
  isInitializing = false,
  progress,
  error,
}: LandingScreenProps) {
  const { t } = useTranslation();
  const [fallbackMessageIndex, setFallbackMessageIndex] = useState(0);

  // Get loading message based on progress or use fallback rotation
  const getLoadingMessage = () => {
    if (error) {
      return t('landing.error.initialization');
    }

    if (progress) {
      const stepMessages: Record<string, string> = {
        database: t('landing.loading.preparing'),
        indexing: t('landing.loading.indexing'),
        albums: t('landing.loading.albums'),
        preparing: t('landing.loading.organizing'),
        finalizing: t('landing.loading.finalizing'),
        complete: t('landing.loading.complete'),
      };
      return stepMessages[progress.step] || t('landing.loading.preparing');
    }

    // Fallback messages if no progress provided
    const fallbackMessages = [
      t('landing.loading.preparing'),
      t('landing.loading.organizing'),
      t('landing.loading.finalizing'),
    ];
    return fallbackMessages[fallbackMessageIndex];
  };

  // Rotate fallback messages if no progress
  useEffect(() => {
    if (!isInitializing || progress) return;

    const interval = setInterval(() => {
      setFallbackMessageIndex((prev) => (prev + 1) % 3);
    }, 2000);

    return () => clearInterval(interval);
  }, [isInitializing, progress]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {/* Mascot Animation - Centered like Picnic */}
        <View style={styles.mascotWrapper}>
          <View style={styles.mascotContainer} accessibilityElementsHidden>
            <MascotAnimation />
          </View>

          {/* Loading message under mascot when initializing */}
          {(isInitializing || error) && (
            <View style={styles.progressContainer}>
              <Text style={[styles.loadingText, error && styles.errorText]}>
                {getLoadingMessage()}
              </Text>
              {progress && !error && (
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${(progress.progress / progress.total) * 100}%` },
                    ]}
                  />
                </View>
              )}
            </View>
          )}
        </View>

        {/* Continue Button */}
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.continueButton, isInitializing && styles.continueButtonLoading]}
            onPress={onContinue}
            activeOpacity={0.9}
            disabled={isInitializing}
            testID="continueButton"
            accessibilityRole="button"
            accessibilityLabel={isInitializing ? 'Loading' : t('landing.continue')}
            accessibilityHint="Tap to continue to photo access screen"
          >
            {isInitializing ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color={theme.colors.bg} />
                <Text style={styles.continueButtonText}>{t('landing.loading.buttonText')}</Text>
              </View>
            ) : (
              <Text style={styles.continueButtonText}>
                {error ? t('common.retry') : t('landing.continue')}
              </Text>
            )}
          </TouchableOpacity>

          {/* Terms and Privacy */}
          <Text style={styles.termsText}>{t('landing.terms')}</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing['3xl'],
    paddingVertical: theme.spacing['3xl'],
  },
  mascotWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mascotContainer: {
    marginBottom: theme.spacing.xl,
  },
  buttonContainer: {
    width: '100%',
    alignItems: 'center',
  },
  continueButton: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: theme.spacing['3xl'] * 3,
    paddingVertical: theme.spacing.xl,
    borderRadius: theme.radii.full,
    width: '100%',
    maxWidth: 320,
  },
  continueButtonLoading: {
    opacity: 0.9,
  },
  continueButtonText: {
    color: theme.colors.bg,
    fontSize: theme.typography.body.fontSize,
    fontWeight: '600',
    textAlign: 'center',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  progressContainer: {
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: theme.spacing['2xl'],
  },
  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: theme.typography.body.fontSize,
    textAlign: 'center',
    marginTop: theme.spacing.md,
  },
  errorText: {
    color: theme.colors.danger,
  },
  progressBar: {
    height: 4,
    backgroundColor: theme.colors.line,
    borderRadius: 2,
    marginTop: theme.spacing.sm,
    width: 200,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: 2,
  },
  termsText: {
    color: theme.colors.textSecondary,
    fontSize: theme.typography.caption.fontSize,
    textAlign: 'center',
    marginTop: theme.spacing['2xl'],
    paddingHorizontal: theme.spacing.xl,
    lineHeight: 20,
  },
});
