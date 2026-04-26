import React from 'react';
import { StyleSheet } from 'react-native';
import { View, Text } from '../../src/tw';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { OnboardingScreenLayout } from '../../src/components/onboarding/OnboardingScreenLayout';
import { MultiSelectChips } from '../../src/components/onboarding/MultiSelectChips';
import {
  PERSONALIZATION_OPTIONS,
  useOnboardingStore,
  usePersonalizationPicks,
  type PersonalizationPick,
} from '../../src/store/useOnboardingStore';
import { colors, spacing } from '../../src/ui/tokens';

export default function Personalize() {
  const router = useRouter();
  const { t } = useTranslation();
  const picks = usePersonalizationPicks();
  const togglePersonalizationPick = useOnboardingStore((s) => s.togglePersonalizationPick);

  const options = PERSONALIZATION_OPTIONS.map((id) => ({
    id,
    label: t(`onboarding.personalize.chips.${id}`),
  }));

  const handleContinue = () => {
    router.push('/(onboarding)/practice');
  };

  return (
    <OnboardingScreenLayout
      step={2}
      testID="onboarding.personalize"
      cta={{
        label: t('onboarding.personalize.cta'),
        onPress: handleContinue,
        testID: 'onboarding.personalize.cta',
      }}
    >
      <View style={styles.body}>
        <Text style={styles.title} accessibilityRole="header">
          {t('onboarding.personalize.title')}
        </Text>
        <Text style={styles.subtitle}>{t('onboarding.personalize.subtitle')}</Text>

        <MultiSelectChips<PersonalizationPick>
          options={options}
          selected={picks}
          onToggle={togglePersonalizationPick}
          testID="onboarding.personalize.chips"
        />
      </View>
    </OnboardingScreenLayout>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing['2xl'],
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
    marginTop: -spacing.md,
  },
});
