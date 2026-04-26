import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { View, Text } from '../../src/tw';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { OnboardingScreenLayout } from '../../src/components/onboarding/OnboardingScreenLayout';
import {
  PracticeCard,
  type PracticeCardArt,
  type SwipeDirection,
} from '../../src/components/onboarding/PracticeCard';
import { MascotAnimation, type MascotVariant } from '../../src/components/MascotAnimation';
import { useOnboardingStore } from '../../src/store/useOnboardingStore';
import { colors, spacing } from '../../src/ui/tokens';

const HAPPY_REACTION_MS = 1400;

const SAMPLE_CARDS: ReadonlyArray<PracticeCardArt> = Object.freeze([
  Object.freeze({
    id: 'sunset',
    gradientFrom: '#FF7A1A',
    gradientTo: '#7B2D8E',
    caption: 'Beach trip',
  }),
  Object.freeze({
    id: 'forest',
    gradientFrom: '#2E8B57',
    gradientTo: '#0F3D2E',
    caption: 'Hike weekend',
  }),
  Object.freeze({
    id: 'urban',
    gradientFrom: '#4A6FA5',
    gradientTo: '#1B2A4A',
    caption: 'City lights',
  }),
]);

export default function Practice() {
  const router = useRouter();
  const { t } = useTranslation();
  const setPracticeCompleted = useOnboardingStore((s) => s.setPracticeCompleted);

  const [topIndex, setTopIndex] = useState(0);
  const [didSwipeLeft, setDidSwipeLeft] = useState(false);
  const [didSwipeRight, setDidSwipeRight] = useState(false);
  const [mascotVariant, setMascotVariant] = useState<MascotVariant>('idle');

  // Holds the timeout that resets the mascot to 'idle' after a 'happy'
  // reaction. Ref-tracked so we can clear on unmount + on re-trigger.
  const mascotTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const bothPracticed = didSwipeLeft && didSwipeRight;
  const visibleCards = useMemo(() => SAMPLE_CARDS.slice(topIndex, topIndex + 2), [topIndex]);

  useEffect(() => {
    return () => {
      if (mascotTimeoutRef.current) {
        clearTimeout(mascotTimeoutRef.current);
        mascotTimeoutRef.current = undefined;
      }
    };
  }, []);

  const triggerHappyReaction = useCallback(() => {
    if (mascotTimeoutRef.current) clearTimeout(mascotTimeoutRef.current);
    setMascotVariant('happy');
    mascotTimeoutRef.current = setTimeout(() => {
      setMascotVariant('idle');
      mascotTimeoutRef.current = undefined;
    }, HAPPY_REACTION_MS);
  }, []);

  const handleSwiped = useCallback(
    (direction: SwipeDirection) => {
      // Compute the post-swipe direction flags inline. React batches state
      // updates so reading `didSwipeLeft/Right` after a setter wouldn't see
      // the new value — we need them now to decide whether to re-deal.
      const nextLeft = direction === 'left' || didSwipeLeft;
      const nextRight = direction === 'right' || didSwipeRight;
      const willHaveBothDirections = nextLeft && nextRight;
      const isFirstLeftSwipe = direction === 'left' && !didSwipeLeft;

      if (direction === 'left') {
        setDidSwipeLeft(true);
        if (isFirstLeftSwipe) triggerHappyReaction();
      } else {
        setDidSwipeRight(true);
      }

      // Re-deal guard: if we'd run out of cards but the user still hasn't
      // tried both directions, restart the deck so they're never soft-locked.
      setTopIndex((prev) => {
        const next = prev + 1;
        const exhaustedWithoutBoth = next >= SAMPLE_CARDS.length && !willHaveBothDirections;
        return exhaustedWithoutBoth ? 0 : next;
      });
    },
    [didSwipeLeft, didSwipeRight, triggerHappyReaction]
  );

  const handleContinue = useCallback(() => {
    setPracticeCompleted();
    router.push('/(onboarding)/permission');
  }, [router, setPracticeCompleted]);

  const ctaLabel = bothPracticed
    ? t('onboarding.practice.cta')
    : t('onboarding.practice.ctaDisabled');

  // Once both directions are practiced, the user keeps swiping until the deck
  // empties — at that point we show a brief "all done" state above the CTA.
  const showExhaustedState = topIndex >= SAMPLE_CARDS.length && bothPracticed;

  return (
    <OnboardingScreenLayout
      step={3}
      testID="onboarding.practice"
      cta={{
        label: ctaLabel,
        onPress: handleContinue,
        disabled: !bothPracticed,
        testID: 'onboarding.practice.cta',
      }}
    >
      <View style={styles.headerRow}>
        <Text style={styles.title} accessibilityRole="header">
          {t('onboarding.practice.title')}
        </Text>
        <View style={styles.mascotSlot} accessibilityElementsHidden>
          <MascotAnimation variant={mascotVariant} size={64} />
        </View>
      </View>

      <View style={styles.cardArea}>
        {!showExhaustedState &&
          // Render back-to-front so the absolutely-positioned children stack
          // with the top card on top.
          [...visibleCards].reverse().map((art, reverseIdx) => {
            const isTop = reverseIdx === visibleCards.length - 1;
            return (
              <PracticeCard
                key={art.id}
                art={art}
                isTop={isTop}
                showHints={isTop && topIndex === 0}
                onSwiped={handleSwiped}
              />
            );
          })}

        {showExhaustedState && (
          <View style={styles.exhausted}>
            <Text style={styles.exhaustedText}>{t('onboarding.practice.ghostHappy')}</Text>
          </View>
        )}
      </View>
    </OnboardingScreenLayout>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xl,
    paddingHorizontal: spacing.sm,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    flex: 1,
  },
  mascotSlot: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: spacing['2xl'],
  },
  exhausted: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'],
  },
  exhaustedText: {
    color: colors.textSecondary,
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
  },
});
