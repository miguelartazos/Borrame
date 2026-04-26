import React, { useCallback, useMemo } from 'react';
import { Pressable, Share, StyleSheet, View, type ShareContent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Sparkles, Share2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '../../tw';
import { useLifetimeDeletedCount, useLifetimeFreedBytes } from '../../store/useGoalStore';
import { formatBytes, formatCount } from '../../lib/formatters';
import { analytics } from '../../lib/analytics';
import { logger } from '../../lib/logger';
import { a11yProps, testID } from '../../lib/a11y';
import { colors } from '../../ui';

interface LifetimeFreedCardProps {
  onShareError?: (error: unknown) => void;
}

export function LifetimeFreedCard({ onShareError }: LifetimeFreedCardProps = {}) {
  const { t } = useTranslation();
  const lifetimeFreedBytes = useLifetimeFreedBytes();
  const lifetimeDeletedCount = useLifetimeDeletedCount();

  const formattedAmount = useMemo(
    () => formatBytes(lifetimeFreedBytes || null, 'en'),
    [lifetimeFreedBytes]
  );
  const formattedCount = useMemo(() => formatCount(lifetimeDeletedCount), [lifetimeDeletedCount]);

  const hasDeleted = lifetimeDeletedCount > 0 && lifetimeFreedBytes > 0;

  const handleShare = useCallback(async () => {
    if (!hasDeleted) return;
    const message = t('lifetime.shareMessage', { amount: formattedAmount });
    const content: ShareContent = { message };
    try {
      const result = await Share.share(content);
      if (result.action === Share.sharedAction) {
        analytics.track('lifetime_freed_shared', { lifetimeBytes: lifetimeFreedBytes });
      }
    } catch (error) {
      logger.warn('Share failed', error);
      onShareError?.(error);
    }
  }, [hasDeleted, formattedAmount, t, onShareError, lifetimeFreedBytes]);

  return (
    <View style={styles.container} testID={testID('home', 'lifetime', 'card')}>
      <LinearGradient
        colors={[colors.primary, '#FF9F43']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      >
        <View style={styles.row}>
          <View style={styles.iconContainer}>
            <Sparkles size={20} color={colors.white} />
          </View>
          <View style={styles.textContainer}>
            <Text style={styles.label}>{t('lifetime.title')}</Text>
            <Text style={styles.amount} testID={testID('home', 'lifetime', 'amount')}>
              {hasDeleted ? formattedAmount : '—'}
            </Text>
            <Text style={styles.subtitle}>
              {hasDeleted
                ? t('lifetime.subtitle', {
                    count: lifetimeDeletedCount,
                    defaultValue: `across ${formattedCount} photos`,
                  })
                : t('lifetime.empty')}
            </Text>
          </View>
          {hasDeleted ? (
            <Pressable
              onPress={handleShare}
              hitSlop={8}
              style={({ pressed }) => [
                styles.shareButton,
                pressed ? styles.shareButtonPressed : null,
              ]}
              testID={testID('home', 'lifetime', 'share')}
              {...a11yProps({ role: 'button', label: t('lifetime.share') })}
            >
              <Share2 size={18} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  gradient: { borderRadius: 16, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: { flex: 1 },
  label: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  amount: { color: colors.white, fontSize: 28, fontWeight: '700', marginTop: 2 },
  subtitle: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 4 },
  shareButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareButtonPressed: { backgroundColor: 'rgba(255,255,255,0.35)' },
});
