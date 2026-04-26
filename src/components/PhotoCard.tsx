import React, { memo, useEffect, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  Extrapolation,
  interpolateColor,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { getLocales } from 'expo-localization';
import * as Haptics from 'expo-haptics';
import { Play } from 'lucide-react-native';
import { SWIPE_THRESHOLDS, PHYSICS_CONFIG, POP_SCALE_CONFIG } from '../features/deck/constants';
import { formatBytes, formatDate, formatDuration } from '../lib/formatters';
import { useVideoThumbnail } from '../hooks/useVideoThumbnail';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useHaptics } from '../hooks/useHaptics';
import type { Asset } from '../db/schema';

interface PhotoCardProps {
  asset: Asset;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
  isTop: boolean;
}

export const PhotoCard = memo(({ asset, translateX, translateY, isTop }: PhotoCardProps) => {
  const { t } = useTranslation();
  const locale = getLocales()[0]?.languageCode;
  const videoThumb = useVideoThumbnail(asset);
  const imageSource = videoThumb ?? { uri: asset.uri };
  const reduceMotion = useReducedMotion();
  const { impactAsync } = useHaptics();

  const popScale = useSharedValue<number>(POP_SCALE_CONFIG.REST);
  const skipFirstPop = useRef(true);

  useEffect(() => {
    if (!isTop) return;
    if (skipFirstPop.current) {
      skipFirstPop.current = false;
      return;
    }
    if (reduceMotion) return;
    popScale.value = withSequence(
      withSpring(POP_SCALE_CONFIG.PEAK, POP_SCALE_CONFIG.PEAK_SPRING),
      withSpring(POP_SCALE_CONFIG.REST, POP_SCALE_CONFIG.REST_SPRING),
    );
    impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [asset.id, isTop, reduceMotion, impactAsync, popScale]);

  const cardAnimatedStyle = useAnimatedStyle(() => {
    if (!isTop) return {};

    const absX = Math.abs(translateX.value);

    // Enhanced rotation with velocity influence
    const rotate = interpolate(
      translateX.value,
      [-300, -100, 0, 100, 300],
      [-SWIPE_THRESHOLDS.MAX_ROTATION, -8, 0, 8, SWIPE_THRESHOLDS.MAX_ROTATION],
      Extrapolation.CLAMP
    );

    // Dynamic scale based on distance
    const scale = interpolate(
      absX,
      [0, SWIPE_THRESHOLDS.TRANSLATE_X, SWIPE_THRESHOLDS.DECISION_ZONE],
      [1, 0.98, SWIPE_THRESHOLDS.SCALE_MIN],
      Extrapolation.CLAMP
    );

    // 3D tilt effect
    const rotateY = interpolate(
      translateX.value,
      [-200, 0, 200],
      [-PHYSICS_CONFIG.TILT_ANGLE, 0, PHYSICS_CONFIG.TILT_ANGLE],
      Extrapolation.CLAMP
    );

    return {
      transform: [
        { perspective: PHYSICS_CONFIG.PERSPECTIVE },
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotateZ: `${rotate}deg` },
        { rotateY: `${rotateY}deg` },
        { scale: scale * popScale.value },
      ],
    };
  });

  const deleteOverlayStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [-SWIPE_THRESHOLDS.DECISION_ZONE, -SWIPE_THRESHOLDS.HAPTIC_ZONE, -30, 0],
      [1, 0.85, 0.3, 0],
      Extrapolation.CLAMP
    );
    const scale = interpolate(
      translateX.value,
      [-SWIPE_THRESHOLDS.DECISION_ZONE, -SWIPE_THRESHOLDS.TRANSLATE_X, 0],
      [1.1, 1, 0.8],
      Extrapolation.CLAMP
    );
    const backgroundColor = interpolateColor(
      translateX.value,
      [-SWIPE_THRESHOLDS.DECISION_ZONE, -SWIPE_THRESHOLDS.HAPTIC_ZONE, 0],
      ['rgba(255, 59, 48, 0.15)', 'rgba(255, 59, 48, 0.08)', 'rgba(255, 59, 48, 0)']
    );
    return {
      opacity,
      backgroundColor,
      transform: [{ scale }],
    };
  });

  const keepOverlayStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [0, 30, SWIPE_THRESHOLDS.HAPTIC_ZONE, SWIPE_THRESHOLDS.DECISION_ZONE],
      [0, 0.3, 0.85, 1],
      Extrapolation.CLAMP
    );
    const scale = interpolate(
      translateX.value,
      [0, SWIPE_THRESHOLDS.TRANSLATE_X, SWIPE_THRESHOLDS.DECISION_ZONE],
      [0.8, 1, 1.1],
      Extrapolation.CLAMP
    );
    const backgroundColor = interpolateColor(
      translateX.value,
      [0, SWIPE_THRESHOLDS.HAPTIC_ZONE, SWIPE_THRESHOLDS.DECISION_ZONE],
      ['rgba(52, 199, 89, 0)', 'rgba(52, 199, 89, 0.08)', 'rgba(52, 199, 89, 0.15)']
    );
    return {
      opacity,
      backgroundColor,
      transform: [{ scale }],
    };
  });

  return (
    <Animated.View style={[styles.card, cardAnimatedStyle]} testID="PhotoCard">
      <Image source={imageSource} style={styles.image} contentFit="cover" />

      <Animated.View
        style={[styles.overlay, deleteOverlayStyle]}
        testID="OverlayDelete"
        pointerEvents="none"
      >
        <View style={styles.overlayContent}>
          <View style={styles.overlayBadge}>
            <Text style={[styles.overlayText, styles.deleteText]}>{t('deck.overlayDelete')}</Text>
          </View>
        </View>
      </Animated.View>

      <Animated.View
        style={[styles.overlay, keepOverlayStyle]}
        testID="OverlayKeep"
        pointerEvents="none"
      >
        <View style={styles.overlayContent}>
          <View style={styles.overlayBadge}>
            <Text style={[styles.overlayText, styles.keepText]}>{t('deck.overlayKeep')}</Text>
          </View>
        </View>
      </Animated.View>

      {asset.is_video === 1 && (
        <View style={styles.videoBadge} testID="VideoBadge" pointerEvents="none">
          <Play size={12} color="#fff" fill="#fff" />
          <Text style={styles.videoBadgeText}>{formatDuration(asset.duration_ms)}</Text>
        </View>
      )}

      <View style={styles.metadataChip}>
        <Text style={styles.metadataText}>
          {formatBytes(asset.size_bytes, locale || undefined)} •{' '}
          {formatDate(asset.created_at, locale || undefined)}
        </Text>
      </View>
    </Animated.View>
  );
});

PhotoCard.displayName = 'PhotoCard';

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    width: '92%',
    aspectRatio: 1,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
    backgroundColor: '#fff',
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlayContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlayBadge: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.98)',
    borderWidth: 1.5,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  overlayText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  deleteText: {
    color: '#FF3B30',
  },
  keepText: {
    color: '#34C759',
  },
  metadataChip: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  videoBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  videoBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  metadataText: {
    color: '#000',
    fontSize: 13,
    fontWeight: '500',
    opacity: 0.7,
  },
});
