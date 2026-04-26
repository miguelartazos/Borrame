import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { View, Text } from '../tw';
import { useIndexRunning, useIndexTotal, useIndexIndexed } from '../store/useIndexStore';

export function IndexingProgress() {
  const running = useIndexRunning();
  const total = useIndexTotal();
  const indexed = useIndexIndexed();

  const progress = useSharedValue(0);

  const fraction = total > 0 ? indexed / total : 0;
  const percentage = Math.round(fraction * 100);

  useEffect(() => {
    if (!running || total === 0) return;
    progress.value = withTiming(fraction, {
      duration: 300,
      easing: Easing.out(Easing.cubic),
    });
  }, [fraction, progress, running, total]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.value }],
  }));

  if (!running || total === 0) {
    return null;
  }

  return (
    <View className="bg-gray-100 px-4 py-2 rounded-lg">
      <Text className="text-sm text-gray-600">
        Indexing photos: {indexed}/{total} ({percentage}%)
      </Text>
      <View className="mt-1 h-1 bg-gray-200 rounded-full overflow-hidden">
        <Animated.View style={[styles.fill, fillStyle]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    height: '100%',
    width: '100%',
    backgroundColor: '#3b82f6',
    transformOrigin: 'left',
  },
});
