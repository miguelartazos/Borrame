import React, { memo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  interpolate,
  useAnimatedStyle,
  Extrapolation,
  interpolateColor,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { SWIPE_THRESHOLDS, PHYSICS_CONFIG } from '../features/deck/constants';
import { formatBytes, formatDate } from '../lib/formatters';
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
        { scale },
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
      <Image source={{ uri: asset.uri }} style={styles.image} contentFit="cover" />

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
  metadataText: {
    color: '#000',
    fontSize: 13,
    fontWeight: '500',
    opacity: 0.7,
  },
});
