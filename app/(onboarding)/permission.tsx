import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Linking, Pressable } from 'react-native';
import { View, Text } from '../../src/tw';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { OnboardingScreenLayout } from '../../src/components/onboarding/OnboardingScreenLayout';
import { usePermissions } from '../../src/store/usePermissions';
import { logger } from '../../src/lib/logger';
import { colors, spacing, radii } from '../../src/ui/tokens';

export default function Permission() {
  const router = useRouter();
  const { t } = useTranslation();
  const status = usePermissions((s) => s.status);
  const refreshStatus = usePermissions((s) => s.refreshStatus);
  const requestAccess = usePermissions((s) => s.requestAccess);
  const [isRequesting, setIsRequesting] = useState(false);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Any working permission (granted or limited) advances to the reveal.
  // `requestAccess` updates `status` which this effect picks up, so the
  // request handler itself doesn't navigate.
  useEffect(() => {
    if (status === 'granted' || status === 'limited') {
      router.replace('/(onboarding)/reveal');
    }
  }, [status, router]);

  const handleRequest = useCallback(async () => {
    setIsRequesting(true);
    try {
      await requestAccess();
    } catch (error) {
      logger.error('Failed to request permissions:', error as Error);
    } finally {
      setIsRequesting(false);
    }
  }, [requestAccess]);

  const handleOpenSettings = useCallback(() => {
    Linking.openURL('app-settings:').catch((error) => {
      logger.error('Failed to open settings:', error as Error);
    });
  }, []);

  const showLimitedBanner = status === 'limited';
  const showDeniedBanner = status === 'undetermined' && !isRequesting;

  return (
    <OnboardingScreenLayout
      step={4}
      testID="onboarding.permission"
      cta={{
        label: t('onboarding.permission.cta'),
        onPress: handleRequest,
        loading: isRequesting,
        testID: 'onboarding.permission.cta',
      }}
    >
      <View style={styles.body}>
        <Text style={styles.title} accessibilityRole="header">
          {t('onboarding.permission.title')}
        </Text>
        <Text style={styles.copy}>{t('onboarding.permission.body')}</Text>

        {showLimitedBanner && (
          <Pressable
            onPress={handleOpenSettings}
            style={styles.limitedBanner}
            accessibilityRole="button"
            accessibilityHint={t('onboarding.permission.openSettings')}
            testID="onboarding.permission.limitedBanner"
          >
            <Text style={styles.limitedText}>{t('onboarding.permission.limitedBanner')}</Text>
          </Pressable>
        )}

        {showDeniedBanner && (
          <Pressable
            onPress={handleOpenSettings}
            style={styles.deniedBanner}
            accessibilityRole="button"
            accessibilityHint={t('onboarding.permission.openSettings')}
            testID="onboarding.permission.deniedBanner"
          >
            <Text style={styles.deniedText}>{t('onboarding.permission.deniedBanner')}</Text>
          </Pressable>
        )}
      </View>
    </OnboardingScreenLayout>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.xl,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: spacing.md,
  },
  copy: {
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    textAlign: 'center',
    paddingHorizontal: spacing.md,
  },
  limitedBanner: {
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primaryMuted,
  },
  limitedText: {
    color: colors.textPrimary,
    fontSize: 14,
    textAlign: 'center',
  },
  deniedBanner: {
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  deniedText: {
    color: colors.textPrimary,
    fontSize: 14,
    textAlign: 'center',
  },
});
