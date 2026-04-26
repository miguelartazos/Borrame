import React, { memo, useCallback } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { View, Text } from '../../tw';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Camera, MapPin } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../store/useSettings';
import { SWIPE_THRESHOLDS, SPRING_CONFIG } from '../../features/deck/constants';
import { colors, spacing, radii } from '../../ui/tokens';
import { shadows } from '../../ui/shadows';

export type SwipeDirection = 'left' | 'right';

export interface PracticeCardArt {
  id: string;
  gradientFrom: string;
  gradientTo: string;
  caption: string;
}

interface PracticeCardProps {
  art: PracticeCardArt;
  isTop: boolean;
  showHints: boolean;
  onSwiped: (direction: SwipeDirection) => void;
}

/**
 * Stripped-down deck card for the onboarding practice screen.
 *
 * Mirrors deck physics (`SWIPE_THRESHOLDS`, `SPRING_CONFIG.SWIPE_BACK`) so
 * users learn the same feel they'll use later. Renders a procedurally drawn
 * gradient instead of a real photo — no asset bundling, no licensing risk,
 * and the demo cards read as "demo" not "your actual photos".
 */
function PracticeCardImpl({ art, isTop, showHints, onSwiped }: PracticeCardProps) {
  const { t } = useTranslation();
  const hapticFeedback = useSettings((s) => s.hapticFeedback);
  const { width: screenWidth } = useWindowDimensions();

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const triggerHaptic = useCallback(() => {
    if (hapticFeedback) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  }, [hapticFeedback]);

  const handleSwiped = useCallback(
    (direction: SwipeDirection) => {
      onSwiped(direction);
    },
    [onSwiped]
  );

  const pan = Gesture.Pan()
    .enabled(isTop)
    .onUpdate((e) => {
      'worklet';
      translateX.value = e.translationX;
      translateY.value = e.translationY * 0.4;
    })
    .onEnd((e) => {
      'worklet';
      const exitDistance = screenWidth * 1.2;
      const fastSwipe = Math.abs(e.velocityX) > SWIPE_THRESHOLDS.VELOCITY_X;
      const farEnough = Math.abs(e.translationX) > SWIPE_THRESHOLDS.TRANSLATE_X;

      if (e.translationX < 0 && (fastSwipe || farEnough)) {
        translateX.value = withTiming(-exitDistance, { duration: 280 });
        translateY.value = withTiming(translateY.value, { duration: 280 });
        runOnJS(triggerHaptic)();
        runOnJS(handleSwiped)('left');
      } else if (e.translationX > 0 && (fastSwipe || farEnough)) {
        translateX.value = withTiming(exitDistance, { duration: 280 });
        translateY.value = withTiming(translateY.value, { duration: 280 });
        runOnJS(triggerHaptic)();
        runOnJS(handleSwiped)('right');
      } else {
        translateX.value = withSpring(0, SPRING_CONFIG.SWIPE_BACK);
        translateY.value = withSpring(0, SPRING_CONFIG.SWIPE_BACK);
      }
    });

  const cardStyle = useAnimatedStyle(() => {
    if (!isTop) {
      return {
        transform: [{ scale: 0.96 }, { translateY: 8 }],
        opacity: 0.85,
      };
    }
    const rotate = interpolate(
      translateX.value,
      [-300, 0, 300],
      [-SWIPE_THRESHOLDS.MAX_ROTATION, 0, SWIPE_THRESHOLDS.MAX_ROTATION],
      Extrapolation.CLAMP
    );
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotateZ: `${rotate}deg` },
      ],
    };
  });

  const deleteOverlayStyle = useAnimatedStyle(() => {
    if (!isTop) return { opacity: 0 };
    const opacity = interpolate(
      translateX.value,
      [-SWIPE_THRESHOLDS.DECISION_ZONE, -SWIPE_THRESHOLDS.HAPTIC_ZONE, 0],
      [1, 0.6, 0],
      Extrapolation.CLAMP
    );
    const backgroundColor = interpolateColor(
      translateX.value,
      [-SWIPE_THRESHOLDS.DECISION_ZONE, 0],
      ['rgba(255, 77, 79, 0.18)', 'rgba(255, 77, 79, 0)']
    );
    return { opacity, backgroundColor };
  });

  const keepOverlayStyle = useAnimatedStyle(() => {
    if (!isTop) return { opacity: 0 };
    const opacity = interpolate(
      translateX.value,
      [0, SWIPE_THRESHOLDS.HAPTIC_ZONE, SWIPE_THRESHOLDS.DECISION_ZONE],
      [0, 0.6, 1],
      Extrapolation.CLAMP
    );
    const backgroundColor = interpolateColor(
      translateX.value,
      [0, SWIPE_THRESHOLDS.DECISION_ZONE],
      ['rgba(46, 204, 113, 0)', 'rgba(46, 204, 113, 0.18)']
    );
    return { opacity, backgroundColor };
  });

  const hintStyle = useAnimatedStyle(() => {
    if (!showHints || !isTop) return { opacity: 0 };
    const opacity = interpolate(Math.abs(translateX.value), [0, 30], [1, 0], Extrapolation.CLAMP);
    return { opacity };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, cardStyle]} testID={`onboarding.practiceCard.${art.id}`}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`grad-${art.id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={art.gradientFrom} />
              <Stop offset="1" stopColor={art.gradientTo} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#grad-${art.id})`} />
          {/* Sun / horizon decoration */}
          <Path
            d="M 0 70 Q 50 40 100 60 T 200 50 L 200 100 L 0 100 Z"
            fill="rgba(255,255,255,0.12)"
            transform="scale(2)"
          />
        </Svg>

        {/* Faux EXIF chip mimicking deck PhotoCard */}
        <View style={styles.metadataChip}>
          <MapPin size={12} color={colors.textPrimary} />
          <Text style={styles.metadataText}>{art.caption}</Text>
        </View>

        {/* Camera badge top-right for "this is a demo photo" cue */}
        <View style={styles.cameraBadge}>
          <Camera size={14} color={colors.textPrimary} />
        </View>

        {/* Decision overlays */}
        <Animated.View
          style={[styles.overlay, deleteOverlayStyle]}
          pointerEvents="none"
          testID="onboarding.practice.deleteOverlay"
        >
          <View style={styles.overlayBadge}>
            <Text style={styles.overlayDeleteText}>{t('onboarding.practice.tooltipDelete')}</Text>
          </View>
        </Animated.View>

        <Animated.View
          style={[styles.overlay, keepOverlayStyle]}
          pointerEvents="none"
          testID="onboarding.practice.keepOverlay"
        >
          <View style={styles.overlayBadge}>
            <Text style={styles.overlayKeepText}>{t('onboarding.practice.tooltipKeep')}</Text>
          </View>
        </Animated.View>

        {/* First-card tooltips: fade out as the user starts dragging */}
        {showHints && (
          <Animated.View style={[styles.hintsContainer, hintStyle]} pointerEvents="none">
            <View style={styles.hintLeft}>
              <Text style={styles.hintTextLeft}>← {t('onboarding.practice.tooltipDelete')}</Text>
            </View>
            <View style={styles.hintRight}>
              <Text style={styles.hintTextRight}>{t('onboarding.practice.tooltipKeep')} →</Text>
            </View>
          </Animated.View>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

export const PracticeCard = memo(PracticeCardImpl);
PracticeCard.displayName = 'PracticeCard';

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    width: '100%',
    // maxHeight + aspectRatio together: RN clamps height to the parent's
    // available space and recomputes width from the ratio, preventing the
    // card from overflowing the CTA on small phones (iPhone SE class).
    maxHeight: '100%',
    aspectRatio: 0.78,
    alignSelf: 'center',
    borderRadius: radii.cards,
    backgroundColor: colors.card,
    overflow: 'hidden',
    ...shadows.card,
  },
  metadataChip: {
    position: 'absolute',
    bottom: spacing.md,
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: 'rgba(11, 11, 16, 0.55)',
  },
  metadataText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  cameraBadge: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    width: 28,
    height: 28,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 11, 16, 0.55)',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayBadge: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.full,
    backgroundColor: 'rgba(11, 11, 16, 0.85)',
  },
  overlayDeleteText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  overlayKeepText: {
    color: colors.success,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  hintsContainer: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  hintLeft: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: 'rgba(11, 11, 16, 0.7)',
  },
  hintRight: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: 'rgba(11, 11, 16, 0.7)',
  },
  hintTextLeft: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  hintTextRight: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
});
