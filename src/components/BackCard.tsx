import React, { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { PhotoCard } from './PhotoCard';
import { BACK_CARD_CONFIG, SWIPE_THRESHOLDS } from '../features/deck/constants';
import type { Asset } from '../db/schema';

interface BackCardProps {
  asset: Asset;
  depthIndex: number;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
}

export const BackCard = memo(({ asset, depthIndex, translateX, translateY }: BackCardProps) => {
  const geometry = useMemo(
    () => ({
      baseScale: 1 - depthIndex * BACK_CARD_CONFIG.SCALE_STEP,
      scaleDelta: BACK_CARD_CONFIG.SCALE_STEP,
      baseTy: depthIndex * BACK_CARD_CONFIG.TY_STEP,
      tyDelta: -BACK_CARD_CONFIG.TY_STEP,
    }),
    [depthIndex],
  );

  const animatedStyle = useAnimatedStyle(() => {
    const absX = Math.abs(translateX.value);
    const progress = Math.min(absX / SWIPE_THRESHOLDS.DECISION_ZONE, 1);
    return {
      transform: [
        { scale: geometry.baseScale + geometry.scaleDelta * progress },
        { translateY: geometry.baseTy + geometry.tyDelta * progress },
      ],
    };
  });

  return (
    <Animated.View style={[styles.card, { zIndex: -depthIndex }, animatedStyle]}>
      <PhotoCard
        asset={asset}
        translateX={translateX}
        translateY={translateY}
        isTop={false}
      />
    </Animated.View>
  );
});

BackCard.displayName = 'BackCard';

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    width: '90%',
    aspectRatio: 1,
  },
});
