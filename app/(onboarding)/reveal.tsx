import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { View, Text } from '../../src/tw';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getLocales } from 'expo-localization';
import * as MediaLibrary from 'expo-media-library';
import { OnboardingScreenLayout } from '../../src/components/onboarding/OnboardingScreenLayout';
import { MascotAnimation } from '../../src/components/MascotAnimation';
import { useOnboardingStore, usePersonalizationPicks } from '../../src/store/useOnboardingStore';
import { runInitialIndex } from '../../src/features/indexer/indexer';
import { useIndexRunning, useIndexIndexed } from '../../src/store/useIndexStore';
import { formatBytes } from '../../src/lib/formatters';
import { logger } from '../../src/lib/logger';
import { colors, spacing } from '../../src/ui/tokens';

const COUNT_ANIMATION_DURATION_MS = 600;
// Conservative average per photo (~3MB JPEG) so the user has a number to
// anchor on before the indexer reports real sizes.
const ESTIMATED_BYTES_PER_PHOTO = 3 * 1024 * 1024;

interface RevealCounters {
  total: number;
  estimatedBytes: number;
}

export default function Reveal() {
  const router = useRouter();
  const { t } = useTranslation();
  const locale = getLocales()[0]?.languageCode ?? 'en';

  const setCompleted = useOnboardingStore((s) => s.setCompleted);
  const personalizationPicks = usePersonalizationPicks();
  const indexRunning = useIndexRunning();
  const indexedCount = useIndexIndexed();

  const [counters, setCounters] = useState<RevealCounters | null>(null);
  const [animatedCount, setAnimatedCount] = useState(0);

  // Step 1: get totalCount instantly via MediaLibrary.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await MediaLibrary.getAssetsAsync({
          first: 1,
          mediaType: MediaLibrary.MediaType.photo,
        });
        if (cancelled) return;
        const total = result.totalCount ?? 0;
        setCounters({
          total,
          estimatedBytes: total * ESTIMATED_BYTES_PER_PHOTO,
        });
      } catch (error) {
        logger.error('Reveal: failed to fetch totalCount', error as Error);
        if (!cancelled) setCounters({ total: 0, estimatedBytes: 0 });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Step 2: animate the count up to the real total. We track the last
  // committed displayed value in a ref so RAF ticks that produce the same
  // floored integer (likely many of them at 60fps over 600ms) don't trigger
  // pointless re-renders.
  const lastDisplayedRef = useRef(0);
  useEffect(() => {
    if (!counters) return;
    const target = counters.total;
    if (target === 0) return;

    lastDisplayedRef.current = 0;
    const startTime = Date.now();
    let rafId: number | null = null;

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / COUNT_ANIMATION_DURATION_MS);
      // easeOutCubic for a satisfying settle.
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress < 1 ? Math.floor(target * eased) : target;
      if (next !== lastDisplayedRef.current) {
        lastDisplayedRef.current = next;
        setAnimatedCount(next);
      }
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [counters]);

  // Step 3: kick background indexing. Fire-and-forget — do NOT cancel on
  // unmount. The reveal unmounts the moment the user taps "Let's go", and the
  // deck depends on the indexer continuing to populate the DB. The indexer is
  // singleton-guarded by `useIndexStore.running`, so re-entry is safe.
  useEffect(() => {
    runInitialIndex().catch((error) => {
      logger.error('Reveal: failed to start initial index', error as Error);
    });
  }, []);

  const handleContinue = useCallback(() => {
    setCompleted();
    router.replace('/(main)/deck');
  }, [router, setCompleted]);

  const firstPick = personalizationPicks[0] ?? 'unsure';
  const categoryLabel = t(`onboarding.reveal.categories.${firstPick}`);

  const isReady = counters !== null;
  const showScanning = indexRunning && indexedCount === 0;
  const sizeText = counters ? formatBytes(counters.estimatedBytes, locale) : '';

  return (
    <OnboardingScreenLayout
      step={5}
      testID="onboarding.reveal"
      cta={{
        label: t('onboarding.reveal.cta'),
        onPress: handleContinue,
        disabled: !isReady,
        testID: 'onboarding.reveal.cta',
      }}
    >
      <View style={styles.body}>
        <View style={styles.mascotSlot} accessibilityElementsHidden>
          <MascotAnimation variant="idle" size={120} />
        </View>

        <View style={styles.numbers}>
          <Text
            style={styles.bigNumber}
            accessibilityRole="header"
            testID="onboarding.reveal.count"
          >
            {isReady ? animatedCount.toLocaleString(locale) : '…'}
          </Text>
          <Text style={styles.foundLabel}>
            {t('onboarding.reveal.found', { count: counters?.total ?? 0 })}
          </Text>
          {isReady && counters.total > 0 && (
            <Text style={styles.estimate}>
              {t('onboarding.reveal.estimated', { size: sizeText })}
            </Text>
          )}
          {isReady && counters.total > 0 && (
            <Text style={styles.startingWith}>
              {t('onboarding.reveal.startingWith', { category: categoryLabel })}
            </Text>
          )}
          {showScanning && (
            <Text style={styles.scanning} testID="onboarding.reveal.scanning">
              {t('onboarding.reveal.scanning')}
            </Text>
          )}
        </View>
      </View>
    </OnboardingScreenLayout>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['2xl'],
  },
  mascotSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  numbers: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  bigNumber: {
    color: colors.primary,
    fontSize: 56,
    lineHeight: 64,
    fontWeight: '700',
    textAlign: 'center',
  },
  foundLabel: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '500',
    textAlign: 'center',
  },
  estimate: {
    color: colors.textSecondary,
    fontSize: 16,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  startingWith: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  scanning: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
});
