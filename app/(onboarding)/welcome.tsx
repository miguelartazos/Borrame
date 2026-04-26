import React from 'react';
import { StyleSheet } from 'react-native';
import { View, Text } from '../../src/tw';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { OnboardingScreenLayout } from '../../src/components/onboarding/OnboardingScreenLayout';
import { MascotAnimation } from '../../src/components/MascotAnimation';
import { colors, spacing } from '../../src/ui/tokens';

export default function Welcome() {
  const router = useRouter();
  const { t } = useTranslation();

  const handleContinue = () => {
    router.push('/(onboarding)/personalize');
  };

  return (
    <OnboardingScreenLayout
      step={1}
      testID="onboarding.welcome"
      cta={{
        label: t('onboarding.welcome.cta'),
        onPress: handleContinue,
        testID: 'onboarding.welcome.cta',
      }}
    >
      <View style={styles.hero}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <MascotAnimation variant="idle" />
        </View>

        <Text style={styles.title} accessibilityRole="header">
          {t('onboarding.welcome.title')}
        </Text>
        <Text style={styles.subtitle}>{t('onboarding.welcome.subtitle')}</Text>
      </View>
    </OnboardingScreenLayout>
  );
}

const styles = StyleSheet.create({
  hero: {
    flex: 1,
    alignItems: 'center',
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
  subtitle: {
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
});
