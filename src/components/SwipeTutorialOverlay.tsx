import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, Dimensions, Image } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withDelay,
  Easing,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

interface SwipeTutorialOverlayProps {
  visible: boolean;
  direction: 'left' | 'right';
  photoUri?: string;
  onDone: () => void;
}

const { width, height } = Dimensions.get('window');

export function SwipeTutorialOverlay({
  visible,
  direction,
  photoUri,
  onDone,
}: SwipeTutorialOverlayProps) {
  const { t } = useTranslation();
  const overlayOpacity = useSharedValue(0);
  const labelOpacity = useSharedValue(0);
  const labelScale = useSharedValue(0.8);
  const iconScale = useSharedValue(1);
  const photoScale = useSharedValue(0.9);

  useEffect(() => {
    if (visible) {
      overlayOpacity.value = withTiming(1, { duration: 350, easing: Easing.out(Easing.cubic) });
      photoScale.value = withDelay(
        100,
        withTiming(1, { duration: 500, easing: Easing.out(Easing.back(1.1)) })
      );
      labelOpacity.value = withDelay(
        300,
        withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) })
      );
      labelScale.value = withDelay(
        300,
        withTiming(1, { duration: 500, easing: Easing.out(Easing.back(1.3)) })
      );
      iconScale.value = withDelay(
        500,
        withSequence(
          withTiming(1.3, { duration: 250, easing: Easing.out(Easing.back(2)) }),
          withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) })
        )
      );
    } else {
      overlayOpacity.value = withTiming(0, { duration: 200 });
      labelOpacity.value = withTiming(0, { duration: 200 });
      labelScale.value = withTiming(0.8, { duration: 200 });
      photoScale.value = withTiming(0.9, { duration: 200 });
      iconScale.value = withTiming(1, { duration: 200 });
    }
  }, [visible]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));

  const labelStyle = useAnimatedStyle(() => ({
    opacity: labelOpacity.value,
    transform: [
      { scale: labelScale.value },
      { translateY: interpolate(labelScale.value, [0.8, 1], [20, 0], Extrapolation.CLAMP) },
    ],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }],
  }));

  const photoContainerStyle = useAnimatedStyle(() => ({
    opacity: photoScale.value,
    transform: [
      { scale: photoScale.value },
      { translateY: interpolate(photoScale.value, [0.9, 1], [30, 0], Extrapolation.CLAMP) },
    ],
  }));

  const isArchive = direction === 'left';
  const actionColor = isArchive ? '#EF4444' : '#10B981';
  const actionIcon = isArchive ? 'trash-outline' : 'heart';
  const actionText = isArchive ? t('deck.tutorial.archive') : t('deck.tutorial.save');
  const instructionText = isArchive ? t('deck.tutorial.swipeLeft') : t('deck.tutorial.swipeRight');

  if (!visible) return null;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.backdrop, containerStyle]}
      pointerEvents="auto"
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={onDone}>
        <View style={styles.container}>
          {/* Photo preview if available */}
          {photoUri && (
            <Animated.View style={[styles.photoContainer, photoContainerStyle]}>
              <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" />
              <View style={[styles.photoOverlay, { backgroundColor: actionColor }]} />
            </Animated.View>
          )}

          {/* Action label */}
          <Animated.View style={[styles.actionLabel, labelStyle]}>
            <View style={[styles.iconContainer, { backgroundColor: actionColor }]}>
              <Animated.View style={iconStyle}>
                <Ionicons name={actionIcon as any} size={40} color="white" />
              </Animated.View>
            </View>
            <Text style={styles.actionText}>{actionText}</Text>
            <Text style={styles.instructionText}>{instructionText}</Text>
          </Animated.View>

          {/* Bottom action buttons hint */}
          <View style={styles.bottomHint}>
            <View style={styles.buttonRow}>
              <View style={[styles.buttonPreview, isArchive && styles.activeButton]}>
                <Ionicons
                  name="close"
                  size={24}
                  color={isArchive ? '#fff' : 'rgba(255,255,255,0.4)'}
                />
              </View>
              <View style={styles.buttonPreview}>
                <Ionicons name="arrow-undo" size={20} color="rgba(255,255,255,0.4)" />
              </View>
              <View style={[styles.buttonPreview, !isArchive && styles.activeButton]}>
                <Ionicons
                  name="checkmark"
                  size={28}
                  color={!isArchive ? '#fff' : 'rgba(255,255,255,0.4)'}
                />
              </View>
            </View>
            <Text style={styles.tapAnywhere}>
              {t('deck.tutorial.tapToContinue') || 'Tap anywhere to continue'}
            </Text>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoContainer: {
    width: width * 0.75,
    height: height * 0.45,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#1a1a1a',
    marginBottom: -60,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 15,
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  photoOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '30%',
    opacity: 0.15,
  },
  actionLabel: {
    alignItems: 'center',
    zIndex: 10,
    paddingTop: 80,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 10,
  },
  actionText: {
    color: 'white',
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  instructionText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 18,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  bottomHint: {
    position: 'absolute',
    bottom: 60,
    alignItems: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 24,
    marginBottom: 20,
  },
  buttonPreview: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeButton: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderColor: 'rgba(255,255,255,0.3)',
    borderWidth: 2,
    transform: [{ scale: 1.1 }],
  },
  tapAnywhere: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
});
