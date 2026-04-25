import React, { memo, useMemo } from 'react';
import { Image, Dimensions } from 'react-native';
import { View, Text, Pressable } from '../../tw';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  interpolate,
  Extrapolate,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { Sparkles, TrendingUp, Clock } from 'lucide-react-native';
import type { AlbumWithProgress } from '../../services/albumService';
import { ProgressRing } from '../../ui/ProgressRing';
import { ALBUM_SCORING, HERO_CARD } from '../../features/library/constants';

interface HeroAlbumCardProps {
  album: AlbumWithProgress;
  onPress: () => void;
  scrollY?: SharedValue<number>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const HeroAlbumCard = memo(({ album, onPress, scrollY }: HeroAlbumCardProps) => {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const parallaxStyle = useAnimatedStyle(() => {
    if (!scrollY) return {};

    const translateY = interpolate(
      scrollY.value,
      HERO_CARD.PARALLAX.INPUT_RANGE,
      HERO_CARD.PARALLAX.OUTPUT_RANGE,
      Extrapolate.CLAMP
    );

    return {
      transform: [{ translateY }],
    };
  });

  const handlePressIn = () => {
    scale.value = withSpring(HERO_CARD.ANIMATION.PRESS_SCALE, {
      damping: HERO_CARD.ANIMATION.DAMPING,
      stiffness: HERO_CARD.ANIMATION.STIFFNESS,
    });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, {
      damping: HERO_CARD.ANIMATION.DAMPING,
      stiffness: HERO_CARD.ANIMATION.STIFFNESS,
    });
  };

  const formatLastReviewed = useMemo(() => {
    const timestamp = album.progress.lastDecidedAt;
    if (!timestamp) return 'Never reviewed';
    const days = Math.floor((Date.now() - timestamp) / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Reviewed today';
    if (days === 1) return 'Reviewed yesterday';
    return `Reviewed ${days} days ago`;
  }, [album.progress.lastDecidedAt]);

  const calculateSpaceSavings = useMemo(() => {
    const { DELETION_ESTIMATE, AVG_PHOTO_SIZE_MB } = ALBUM_SCORING.THRESHOLDS;
    const undecidedCount = album.assetCount - album.progress.decidedCount;
    const potentialMB = undecidedCount * AVG_PHOTO_SIZE_MB * DELETION_ESTIMATE;
    if (potentialMB > 1000) {
      return `~${(potentialMB / 1000).toFixed(1)} GB potential`;
    }
    return `~${Math.round(potentialMB)} MB potential`;
  }, [album.assetCount, album.progress.decidedCount]);

  const isInProgress = album.progress.percentage > 0 && album.progress.percentage < 100;
  const isCompleted = album.progress.percentage === 100;

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={animatedStyle}
      className="mx-4 mb-4"
      accessibilityRole="button"
      accessibilityLabel={`${album.title} album with ${album.assetCount} photos, ${Math.round(album.progress.percentage)}% reviewed`}
      accessibilityHint="Tap to start reviewing photos from this album"
    >
      <View className="h-64 rounded-3xl overflow-hidden bg-dark-200">
        {/* Background Image with Parallax */}
        {album.thumbnailUri && (
          <Animated.View style={[{ position: 'absolute', inset: -20 }, parallaxStyle]}>
            <Image
              source={{ uri: album.thumbnailUri }}
              style={{ width: SCREEN_WIDTH + 40, height: 300 }}
              resizeMode="cover"
            />
          </Animated.View>
        )}

        {/* Premium Gradient Overlay */}
        <LinearGradient
          colors={['rgba(0,0,0,0.3)', 'rgba(0,0,0,0.7)', 'rgba(0,0,0,0.9)']}
          style={{ position: 'absolute', inset: 0 }}
        />

        {/* Glass Morphism Stats Bar */}
        <View className="absolute top-4 left-4 right-4">
          <BlurView intensity={80} tint="dark" className="rounded-2xl overflow-hidden">
            <View className="flex-row items-center justify-between px-4 py-3">
              {isInProgress && (
                <View className="flex-row items-center">
                  <TrendingUp size={16} color="#10B981" />
                  <Text className="text-green-500 text-xs font-semibold ml-1">In Progress</Text>
                </View>
              )}
              {isCompleted && (
                <View className="flex-row items-center">
                  <Sparkles size={16} color="#FFD700" />
                  <Text className="text-yellow-400 text-xs font-semibold ml-1">Completed</Text>
                </View>
              )}
              {!isInProgress && !isCompleted && (
                <View className="flex-row items-center">
                  <Clock size={16} color="#6B7280" />
                  <Text className="text-gray-400 text-xs ml-1">Ready to review</Text>
                </View>
              )}
              <Text className="text-primary-400 text-xs font-bold">{calculateSpaceSavings}</Text>
            </View>
          </BlurView>
        </View>

        {/* Content */}
        <View className="absolute bottom-0 left-0 right-0 p-6">
          <View className="flex-row items-end justify-between">
            {/* Left: Progress Ring */}
            <View className="mr-4">
              <ProgressRing
                progress={album.progress.percentage / 100}
                size={90}
                strokeWidth={8}
                centerLabel={`${Math.round(album.progress.percentage)}%`}
                subLabel=""
                gradient
                testID="hero-progress-ring"
              />
            </View>

            {/* Right: Album Info */}
            <View className="flex-1">
              <Text className="text-3xl font-bold text-white mb-1" numberOfLines={1}>
                {album.title}
              </Text>
              <Text className="text-lg text-gray-300 mb-2">
                {album.assetCount.toLocaleString()} photos
              </Text>
              <View className="flex-row items-center">
                <View className="bg-white/10 px-3 py-1 rounded-full mr-2">
                  <Text className="text-white text-xs font-semibold">
                    {album.progress.decidedCount} reviewed
                  </Text>
                </View>
                <Text className="text-gray-400 text-xs">{formatLastReviewed}</Text>
              </View>
            </View>
          </View>
        </View>
      </View>
    </AnimatedPressable>
  );
});

HeroAlbumCard.displayName = 'HeroAlbumCard';
