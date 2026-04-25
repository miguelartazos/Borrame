import React, { memo, useEffect, useState } from 'react';
import { View, Text, Pressable } from '../../tw';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import {
  Folder,
  Camera,
  Film,
  TrendingUp,
  Sparkles,
  Clock,
  MapPin,
  Heart,
  User,
  Smartphone,
  Grid3x3,
  Zap,
  Palette,
} from 'lucide-react-native';
import {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Animated } from '../../tw/animated';
import type { AlbumWithProgress } from '../../services/albumService';

interface AlbumCardProps {
  album: AlbumWithProgress;
  onPress: () => void;
  isLarge?: boolean;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Album-specific styling configuration
const ALBUM_THEMES: Record<
  string,
  {
    icon: React.ReactNode;
    gradient: readonly [string, string, ...string[]];
    accentColor: string;
  }
> = {
  'all photos': {
    icon: <Grid3x3 size={24} color="#FFF" />,
    gradient: ['rgba(255, 122, 26, 0.3)', 'rgba(255, 90, 0, 0.5)'],
    accentColor: '#FF7A1A',
  },
  favorites: {
    icon: <Heart size={24} color="#FFF" />,
    gradient: ['rgba(255, 45, 85, 0.3)', 'rgba(255, 105, 120, 0.5)'],
    accentColor: '#FF2D55',
  },
  favourites: {
    icon: <Heart size={24} color="#FFF" />,
    gradient: ['rgba(255, 45, 85, 0.3)', 'rgba(255, 105, 120, 0.5)'],
    accentColor: '#FF2D55',
  },
  selfies: {
    icon: <Camera size={24} color="#FFF" />,
    gradient: ['rgba(162, 132, 255, 0.3)', 'rgba(120, 80, 255, 0.5)'],
    accentColor: '#A284FF',
  },
  videos: {
    icon: <Film size={24} color="#FFF" />,
    gradient: ['rgba(90, 200, 250, 0.3)', 'rgba(0, 122, 255, 0.5)'],
    accentColor: '#007AFF',
  },
  'live photos': {
    icon: <Zap size={24} color="#FFF" />,
    gradient: ['rgba(255, 204, 0, 0.3)', 'rgba(255, 149, 0, 0.5)'],
    accentColor: '#FFCC00',
  },
  recents: {
    icon: <Clock size={24} color="#FFF" />,
    gradient: ['rgba(52, 199, 89, 0.3)', 'rgba(48, 176, 80, 0.5)'],
    accentColor: '#34C759',
  },
  'recently deleted': {
    icon: <Clock size={24} color="#FFF" />,
    gradient: ['rgba(255, 59, 48, 0.3)', 'rgba(255, 69, 58, 0.5)'],
    accentColor: '#FF3B30',
  },
  screenshots: {
    icon: <Smartphone size={24} color="#FFF" />,
    gradient: ['rgba(94, 92, 230, 0.3)', 'rgba(88, 86, 214, 0.5)'],
    accentColor: '#5E5CE6',
  },
  'screen recordings': {
    icon: <Smartphone size={24} color="#FFF" />,
    gradient: ['rgba(175, 82, 222, 0.3)', 'rgba(152, 55, 205, 0.5)'],
    accentColor: '#AF52DE',
  },
  portraits: {
    icon: <User size={24} color="#FFF" />,
    gradient: ['rgba(255, 159, 10, 0.3)', 'rgba(255, 133, 0, 0.5)'],
    accentColor: '#FF9F0A',
  },
  places: {
    icon: <MapPin size={24} color="#FFF" />,
    gradient: ['rgba(48, 209, 88, 0.3)', 'rgba(36, 180, 70, 0.5)'],
    accentColor: '#30D158',
  },
  raw: {
    icon: <Palette size={24} color="#FFF" />,
    gradient: ['rgba(100, 210, 255, 0.3)', 'rgba(50, 173, 230, 0.5)'],
    accentColor: '#32ADE6',
  },
};

// Fallback gradient for unrecognized albums
const DEFAULT_THEME = {
  icon: <Folder size={24} color="#FFF" />,
  gradient: ['rgba(142, 142, 147, 0.3)', 'rgba(99, 99, 102, 0.5)'] as const,
  accentColor: '#8E8E93',
};

export const AlbumCard = memo(({ album, onPress, isLarge = false }: AlbumCardProps) => {
  const scale = useSharedValue(1);
  const imageOpacity = useSharedValue(0);
  const shimmerOpacity = useSharedValue(1);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);

  const theme = ALBUM_THEMES[album.title.toLowerCase()] || DEFAULT_THEME;

  // Shimmer animation for loading state
  useEffect(() => {
    shimmerOpacity.value = withTiming(0.3, { duration: 1000 }, () => {
      shimmerOpacity.value = withTiming(1, { duration: 1000 });
    });
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const imageAnimatedStyle = useAnimatedStyle(() => ({
    opacity: imageOpacity.value,
  }));

  const shimmerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(shimmerOpacity.value, [0.3, 1], [0.3, 0.6], Extrapolation.CLAMP),
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.96, { damping: 15, stiffness: 400 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 400 });
  };

  const handleImageLoad = () => {
    setImageLoaded(true);
    imageOpacity.value = withTiming(1, { duration: 300 });
  };

  const handleImageError = () => {
    setImageError(true);
    imageOpacity.value = withTiming(0, { duration: 200 });
  };

  const progressPercentage = album.progress.percentage;
  const isCompleted = progressPercentage === 100;
  const isInProgress = progressPercentage > 0 && progressPercentage < 100;

  const formatMetadata = () => {
    const undecidedCount = album.assetCount - album.progress.decidedCount;
    if (undecidedCount === 0) return 'Fully reviewed ✓';
    if (album.progress.decidedCount === 0) return `${album.assetCount.toLocaleString()} photos`;
    return `${undecidedCount.toLocaleString()} left`;
  };

  const getStatusBadge = () => {
    if (isCompleted) {
      return (
        <BlurView intensity={80} tint="dark" className="rounded-full overflow-hidden">
          <View className="flex-row items-center px-3 py-1.5">
            <Sparkles size={14} color="#FFD700" />
            <Text className="text-yellow-400 text-xs font-bold ml-1.5">Complete</Text>
          </View>
        </BlurView>
      );
    }
    if (isInProgress) {
      return (
        <BlurView intensity={80} tint="dark" className="rounded-full overflow-hidden">
          <View className="flex-row items-center px-3 py-1.5">
            <TrendingUp size={14} color="#34C759" />
            <Text className="text-green-400 text-xs font-bold ml-1.5">In Progress</Text>
          </View>
        </BlurView>
      );
    }
    if (album.type === 'smart') {
      return (
        <BlurView intensity={60} tint="dark" className="rounded-full overflow-hidden">
          <View className="px-2.5 py-1">
            <Text className="text-gray-300 text-xs font-semibold">Smart</Text>
          </View>
        </BlurView>
      );
    }
    return null;
  };

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={animatedStyle}
      className={`${isLarge ? 'flex-1' : 'flex-1'} m-2`}
      accessibilityRole="button"
      accessibilityLabel={`${album.title} album with ${album.assetCount} photos`}
      accessibilityValue={{ text: `${Math.round(progressPercentage)}% reviewed` }}
      accessibilityHint="Tap to open this album"
    >
      <View
        className={`bg-dark-300 rounded-2xl overflow-hidden ${
          isLarge ? 'h-52' : 'h-44'
        } border border-dark-400/50`}
        style={{
          shadowColor: theme.accentColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.15,
          shadowRadius: 12,
          elevation: 8,
        }}
      >
        {/* Background Image or Gradient */}
        {album.thumbnailUri && !imageError ? (
          <>
            {/* Shimmer loading state */}
            {!imageLoaded && (
              <Animated.View className="absolute inset-0" style={shimmerAnimatedStyle}>
                <LinearGradient
                  colors={[
                    'rgba(255,255,255,0.05)',
                    'rgba(255,255,255,0.1)',
                    'rgba(255,255,255,0.05)',
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ flex: 1 }}
                />
              </Animated.View>
            )}

            <Animated.Image
              source={{ uri: album.thumbnailUri }}
              className="absolute inset-0 w-full h-full"
              style={imageAnimatedStyle}
              resizeMode="cover"
              onLoad={handleImageLoad}
              onError={handleImageError}
            />

            {/* Gradient overlay for loaded image */}
            <LinearGradient
              colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.7)']}
              style={{ position: 'absolute', inset: 0 }}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
            />
          </>
        ) : (
          <>
            {/* Fallback gradient background */}
            <LinearGradient
              colors={theme.gradient}
              style={{ position: 'absolute', inset: 0 }}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            />

            {/* Icon for albums without images */}
            <View className="absolute inset-0 items-center justify-center opacity-30">
              <View style={{ transform: [{ scale: 2.5 }] }}>{theme.icon}</View>
            </View>

            {/* Dark overlay */}
            <LinearGradient
              colors={['rgba(0,0,0,0.2)', 'rgba(0,0,0,0.8)']}
              style={{ position: 'absolute', inset: 0 }}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
            />
          </>
        )}

        {/* Content */}
        <View className="flex-1 p-4 justify-between">
          {/* Top section with status badge */}
          <View className="flex-row items-start justify-between">
            <View className="flex-row items-center">
              <BlurView intensity={70} tint="dark" className="rounded-lg overflow-hidden">
                <View className="p-2">{theme.icon}</View>
              </BlurView>
            </View>
            {getStatusBadge()}
          </View>

          {/* Bottom section with progress */}
          <View>
            {/* Title and metadata */}
            <View className="mb-3">
              <Text
                className={`text-white font-bold ${isLarge ? 'text-xl' : 'text-lg'} mb-1`}
                numberOfLines={1}
                style={{
                  textShadowColor: 'rgba(0,0,0,0.5)',
                  textShadowOffset: { width: 0, height: 1 },
                  textShadowRadius: 3,
                }}
              >
                {album.title}
              </Text>
              <Text
                className="text-gray-200 text-sm"
                style={{
                  textShadowColor: 'rgba(0,0,0,0.5)',
                  textShadowOffset: { width: 0, height: 1 },
                  textShadowRadius: 2,
                }}
              >
                {formatMetadata()}
              </Text>
            </View>

            {/* Progress Bar */}
            {album.assetCount > 0 && (
              <View className="mt-1">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-white/80 text-xs font-medium">
                    {Math.round(progressPercentage)}% reviewed
                  </Text>
                  {album.progress.decidedCount > 0 && (
                    <Text className="text-white/60 text-xs">
                      {album.progress.decidedCount.toLocaleString()} /{' '}
                      {album.assetCount.toLocaleString()}
                    </Text>
                  )}
                </View>
                <View className="bg-white/10 rounded-full h-2 overflow-hidden">
                  <LinearGradient
                    colors={
                      isCompleted
                        ? ['#34C759', '#30D158']
                        : isInProgress
                          ? [theme.accentColor, theme.accentColor]
                          : ['#8E8E93', '#8E8E93']
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{
                      height: '100%',
                      width: `${progressPercentage}%`,
                      borderRadius: 100,
                    }}
                  />
                </View>
              </View>
            )}
          </View>
        </View>
      </View>
    </AnimatedPressable>
  );
});

AlbumCard.displayName = 'AlbumCard';
