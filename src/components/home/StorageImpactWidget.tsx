import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withRepeat,
  withSequence,
  withTiming,
  cancelAnimation,
} from 'react-native-reanimated';
import { useSettings } from '../../store/useSettings';
import { usePendingSpaceEstimate } from '../../store/usePendingStore';
import { formatBytes } from '../../lib/formatters';

interface StorageInfo {
  totalSpace: number;
  freeSpace: number;
  usedSpace: number;
  photosSpace: number;
}

export function StorageImpactWidget() {
  const { t } = useTranslation();
  const router = useRouter();
  const haptic = useSettings((s) => s.hapticFeedback);
  const pendingSpace = usePendingSpaceEstimate();
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);

  const pulseScale = useSharedValue(1);
  const progressWidth = useSharedValue(0);

  useEffect(() => {
    loadStorageInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Separate effect for cleanup to avoid dependencies
  useEffect(() => {
    return () => {
      // Properly cancel animations on unmount
      cancelAnimation(pulseScale);
      cancelAnimation(progressWidth);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (storageInfo) {
      const usedPercentage = (storageInfo.usedSpace / storageInfo.totalSpace) * 100;
      progressWidth.value = withSpring(usedPercentage, {
        damping: 15,
        stiffness: 100,
      });

      if (usedPercentage > 80) {
        // Limit to 5 cycles to prevent battery drain
        pulseScale.value = withRepeat(
          withSequence(withTiming(1.05, { duration: 1000 }), withTiming(1, { duration: 1000 })),
          5,
          true
        );
      }
    }
  }, [storageInfo, progressWidth, pulseScale]);

  const loadStorageInfo = async () => {
    try {
      const info = await FileSystem.getFreeDiskStorageAsync();
      const totalInfo = await FileSystem.getTotalDiskCapacityAsync();

      if (info && totalInfo) {
        const total = totalInfo;
        const free = info;
        const used = total - free;

        setStorageInfo({
          totalSpace: total,
          freeSpace: free,
          usedSpace: used,
          photosSpace: pendingSpace,
        });
      }
    } catch (error) {
      console.error('Failed to load storage info:', error);
      // Use -1 to indicate error state, not 0 which is misleading
      setStorageInfo({
        totalSpace: -1,
        freeSpace: -1,
        usedSpace: -1,
        photosSpace: pendingSpace,
      });
    }
  };

  const handlePress = () => {
    if (haptic) Haptics.selectionAsync();
    router.push('/(main)/deck');
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value}%`,
  }));

  if (!storageInfo) {
    // Show loading state with proper styles
    return (
      <View style={styles.container}>
        <View style={styles.loadingGradient}>
          <View style={styles.content}>
            <View style={styles.header}>
              <View style={styles.iconContainer}>
                <Ionicons name="phone-portrait" size={24} color="white" />
              </View>
              <View style={styles.headerText}>
                <Text style={styles.title}>{t('storage.deviceStorage')}</Text>
                <Text style={styles.subtitle}>{t('storage.loading')}</Text>
              </View>
            </View>
          </View>
        </View>
      </View>
    );
  }

  // Check for error state (negative values indicate error)
  const hasError = storageInfo.totalSpace < 0;
  const usedPercentage =
    !hasError && storageInfo.totalSpace > 0
      ? Math.round((storageInfo.usedSpace / storageInfo.totalSpace) * 100)
      : null;
  const potentialSavings = pendingSpace;
  const isStorageCritical = usedPercentage !== null && usedPercentage > 80;

  const gradientColors: readonly [string, string] = isStorageCritical
    ? ['#DC2626', '#F97316']
    : ['#F97316', '#FB923C'];

  return (
    <Animated.View style={[styles.container, animatedStyle]}>
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      >
        <Pressable onPress={handlePress} style={styles.content}>
          <View style={styles.header}>
            <View style={styles.iconContainer}>
              <Ionicons name="phone-portrait" size={24} color="white" />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title}>{t('storage.deviceStorage')}</Text>
              <Text style={styles.subtitle}>
                {hasError
                  ? t('storage.unavailable')
                  : `${formatBytes(storageInfo.freeSpace)} ${t('storage.free')}`}
              </Text>
            </View>
            <View style={styles.percentageContainer}>
              <Text style={styles.percentage}>{hasError ? '—' : `${usedPercentage}%`}</Text>
              <Text style={styles.percentageLabel}>
                {hasError ? t('storage.unknown') : t('storage.used')}
              </Text>
            </View>
          </View>

          {!hasError && (
            <View style={styles.progressBar}>
              <View style={styles.progressBackground}>
                <Animated.View style={[styles.progressFill, progressStyle]} />
              </View>
            </View>
          )}

          {potentialSavings > 0 && (
            <View style={styles.savingsContainer}>
              <Ionicons name="sparkles" size={16} color="white" />
              <Text style={styles.savingsText}>
                {t('storage.canFreeUp', { amount: formatBytes(potentialSavings) })}
              </Text>
              <Ionicons name="arrow-forward" size={16} color="white" />
            </View>
          )}

          {isStorageCritical && (
            <View style={styles.warningContainer}>
              <Ionicons name="warning" size={14} color="white" />
              <Text style={styles.warningText}>{t('storage.lowSpace')}</Text>
            </View>
          )}
        </Pressable>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  gradient: {
    borderRadius: 16,
  },
  content: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: 'white',
  },
  subtitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
  },
  percentageContainer: {
    alignItems: 'center',
  },
  percentage: {
    fontSize: 24,
    fontWeight: '700',
    color: 'white',
  },
  percentageLabel: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  progressBar: {
    marginBottom: 12,
  },
  progressBackground: {
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: 'white',
    borderRadius: 4,
  },
  savingsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    gap: 6,
  },
  savingsText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: 'white',
  },
  warningContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 6,
  },
  warningText: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    fontWeight: '500',
  },
  loadingGradient: {
    backgroundColor: '#F97316',
    borderRadius: 16,
  },
});
