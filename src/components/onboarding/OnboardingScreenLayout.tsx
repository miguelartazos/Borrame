import React from 'react';
import { ScreenContainer } from './ScreenContainer';
import { OnboardingProgress } from './OnboardingProgress';
import { PrimaryButton } from './PrimaryButton';

interface OnboardingScreenLayoutProps {
  step: number;
  testID?: string;
  children: React.ReactNode;
  cta: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    loading?: boolean;
    testID?: string;
    accessibilityHint?: string;
  };
}

/**
 * Shared scaffolding for every onboarding screen: SafeArea + step progress at
 * the top, the screen-specific body in the middle, primary CTA pinned at the
 * bottom. Captures a pattern that all 5 screens followed verbatim.
 */
export function OnboardingScreenLayout({
  step,
  testID,
  children,
  cta,
}: OnboardingScreenLayoutProps) {
  return (
    <ScreenContainer testID={testID}>
      <OnboardingProgress current={step} />
      {children}
      <PrimaryButton
        label={cta.label}
        onPress={cta.onPress}
        disabled={cta.disabled}
        loading={cta.loading}
        testID={cta.testID}
        accessibilityHint={cta.accessibilityHint}
      />
    </ScreenContainer>
  );
}
