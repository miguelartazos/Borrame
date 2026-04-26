import { useCallback, useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Platform } from 'react-native';
import { useSettings } from '../store/useSettings';
import { logger } from '../lib/logger';

/**
 * Safe haptic feedback hook that checks for:
 * - Device support
 * - User preferences
 * - Accessibility settings
 */
export function useHaptics() {
  const hapticEnabled = useSettings((s) => s.hapticFeedback);
  const [isSupported, setIsSupported] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    // Check if haptics are supported on this platform
    const checkSupport = async () => {
      try {
        // iOS always supports haptics, Android varies
        if (Platform.OS === 'ios') {
          setIsSupported(true);
        } else {
          // Try a test haptic to see if it works
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setIsSupported(true);
        }
      } catch {
        setIsSupported(false);
        logger.debug('Haptics not supported on this device');
      }
    };

    // Check accessibility settings
    const checkAccessibility = async () => {
      try {
        const isReduceMotionEnabled = await AccessibilityInfo.isReduceMotionEnabled();
        setReduceMotion(isReduceMotionEnabled);
      } catch {
        setReduceMotion(false);
      }
    };

    checkSupport();
    checkAccessibility();

    // Subscribe to accessibility changes
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription?.remove();
  }, []);

  const canUseHaptics = hapticEnabled && isSupported && !reduceMotion;

  const impactAsync = useCallback(
    async (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) => {
      if (!canUseHaptics) return;
      try {
        await Haptics.impactAsync(style);
      } catch (error) {
        logger.debug('Haptic feedback failed', error as Error);
      }
    },
    [canUseHaptics]
  );

  const notificationAsync = useCallback(
    async (type: Haptics.NotificationFeedbackType = Haptics.NotificationFeedbackType.Success) => {
      if (!canUseHaptics) return;
      try {
        await Haptics.notificationAsync(type);
      } catch (error) {
        logger.debug('Haptic notification failed', error as Error);
      }
    },
    [canUseHaptics]
  );

  const selectionAsync = useCallback(async () => {
    if (!canUseHaptics) return;
    try {
      await Haptics.selectionAsync();
    } catch (error) {
      logger.debug('Haptic selection failed', error as Error);
    }
  }, [canUseHaptics]);

  return {
    canUseHaptics,
    isSupported,
    reduceMotion,
    impactAsync,
    notificationAsync,
    selectionAsync,
  };
}
