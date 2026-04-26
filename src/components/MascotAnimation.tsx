import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  withSpring,
  cancelAnimation,
  interpolate,
  Easing,
} from 'react-native-reanimated';
import Svg, { Path, Circle, Rect } from 'react-native-svg';

export type MascotVariant = 'idle' | 'happy' | 'celebrate' | 'empty';

interface MascotAnimationProps {
  variant?: MascotVariant;
  size?: number;
}

// Per-variant timing config. Lives outside the component so the worklet
// closures don't allocate fresh objects on every render.
const VARIANT_TIMING = Object.freeze({
  idle: Object.freeze({
    bounceMs: 600,
    broomDeg: 15,
    broomMs: 400,
    sparkleUpMs: 1000,
    sparkleDownMs: 500,
    dustMs: 800,
  }),
  happy: Object.freeze({
    bounceMs: 320,
    broomDeg: 0, // Broom holds still; the body does the work.
    broomMs: 800,
    sparkleUpMs: 500,
    sparkleDownMs: 250,
    dustMs: 600,
  }),
  celebrate: Object.freeze({
    bounceMs: 240,
    broomDeg: 25,
    broomMs: 280,
    sparkleUpMs: 350,
    sparkleDownMs: 200,
    dustMs: 400,
  }),
  empty: Object.freeze({
    bounceMs: 1400,
    broomDeg: 5,
    broomMs: 1200,
    sparkleUpMs: 2400, // Sparkles essentially off.
    sparkleDownMs: 1200,
    dustMs: 1800,
  }),
} as const);

export function MascotAnimation({ variant = 'idle', size = 200 }: MascotAnimationProps) {
  const bounceAnim = useSharedValue(0);
  const sparkleAnim = useSharedValue(0);
  const broomRotation = useSharedValue(0);
  const dustOpacity = useSharedValue(0);
  const bodyScale = useSharedValue(1);

  useEffect(() => {
    const t = VARIANT_TIMING[variant];

    cancelAnimation(bounceAnim);
    cancelAnimation(sparkleAnim);
    cancelAnimation(broomRotation);
    cancelAnimation(dustOpacity);
    cancelAnimation(bodyScale);

    bounceAnim.value = withRepeat(
      withSequence(
        withTiming(1, { duration: t.bounceMs, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: t.bounceMs, easing: Easing.inOut(Easing.ease) })
      ),
      -1
    );

    if (t.broomDeg > 0) {
      broomRotation.value = withRepeat(
        withSequence(
          withTiming(t.broomDeg, { duration: t.broomMs, easing: Easing.inOut(Easing.ease) }),
          withTiming(-t.broomDeg, { duration: t.broomMs, easing: Easing.inOut(Easing.ease) })
        ),
        -1
      );
    } else {
      broomRotation.value = withTiming(0, { duration: 200 });
    }

    sparkleAnim.value = withRepeat(
      withSequence(
        withTiming(1, { duration: t.sparkleUpMs }),
        withTiming(0, { duration: t.sparkleDownMs })
      ),
      -1
    );

    dustOpacity.value = withRepeat(
      withSequence(
        withTiming(0.7, { duration: t.dustMs }),
        withTiming(0, { duration: Math.max(200, t.dustMs / 2) })
      ),
      -1
    );

    if (variant === 'celebrate') {
      // One-shot scale pop that settles back to 1.
      bodyScale.value = withSequence(
        withSpring(1.18, { damping: 6, stiffness: 220 }),
        withSpring(1, { damping: 10, stiffness: 180 })
      );
    } else {
      bodyScale.value = withTiming(1, { duration: 300 });
    }

    return () => {
      cancelAnimation(bounceAnim);
      cancelAnimation(sparkleAnim);
      cancelAnimation(broomRotation);
      cancelAnimation(dustOpacity);
      cancelAnimation(bodyScale);
    };
  }, [variant, bounceAnim, sparkleAnim, broomRotation, dustOpacity, bodyScale]);

  const bodyOpacity = variant === 'empty' ? 0.55 : 1;
  const bounceDistance = variant === 'celebrate' ? -16 : -10;

  const mascotAnimatedStyle = useAnimatedStyle(() => {
    const translateY = interpolate(bounceAnim.value, [0, 1], [0, bounceDistance]);
    return {
      opacity: bodyOpacity,
      transform: [{ translateY }, { scale: bodyScale.value }],
    };
  });

  const broomAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${broomRotation.value}deg` }],
    };
  });

  const sparkle1Style = useAnimatedStyle(() => {
    const scale = interpolate(sparkleAnim.value, [0, 0.5, 1], [0, 1.2, 0]);
    const opacity = interpolate(sparkleAnim.value, [0, 0.5, 1], [0, 1, 0]);
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const sparkle2Style = useAnimatedStyle(() => {
    const scale = interpolate(sparkleAnim.value, [0, 0.3, 0.8, 1], [0, 0, 1.2, 0]);
    const opacity = interpolate(sparkleAnim.value, [0, 0.3, 0.8, 1], [0, 0, 1, 0]);
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const dustStyle = useAnimatedStyle(() => {
    const translateX = interpolate(dustOpacity.value, [0, 0.7], [0, 20]);
    return {
      opacity: dustOpacity.value,
      transform: [{ translateX }],
    };
  });

  // Smile path: subtly wider on `happy` and `celebrate` variants.
  const smilePath =
    variant === 'happy' || variant === 'celebrate'
      ? 'M 80 108 Q 100 126 120 108'
      : 'M 85 110 Q 100 120 115 110';

  // The mascot is composed of separate <Animated.View>s (body, broom, dust,
  // sparkles), each with hard-coded absolute coordinates from a 200x200 design
  // canvas. To support arbitrary `size`, we render at the design size and apply
  // a single visual transform — preserving all internal positioning.
  const designScale = size / DESIGN_SIZE;

  // Accessibility hiding lives on the *callers* — every screen already wraps
  // <MascotAnimation /> in a View with `accessibilityElementsHidden` because
  // the mascot is decorative. Adding it here too would also hide the testIDs
  // from the testing-library query layer, breaking structural tests.
  return (
    <View style={[styles.outer, { width: size, height: size }]} testID="mascot.outer">
      <View style={[styles.canvas, { transform: [{ scale: designScale }] }]} testID="mascot.canvas">
        {/* Dust particles as separate animated overlay */}
        <Animated.View style={[styles.dustContainer, dustStyle]}>
          <Svg width={50} height={50} viewBox="0 0 50 50">
            <Circle cx="20" cy="20" r="3" fill="#FFB27A" opacity="0.6" />
            <Circle cx="15" cy="30" r="2" fill="#FFB27A" opacity="0.4" />
            <Circle cx="25" cy="25" r="2.5" fill="#FFB27A" opacity="0.5" />
          </Svg>
        </Animated.View>

        {/* Main mascot */}
        <Animated.View style={mascotAnimatedStyle}>
          <Svg width={DESIGN_SIZE} height={DESIGN_SIZE} viewBox="0 0 200 200">
            {/* Mascot body */}
            <Circle cx="100" cy="100" r="50" fill="#FF7A1A" />

            {/* Mascot face */}
            <Circle cx="85" cy="90" r="5" fill="#FFFFFF" />
            <Circle cx="115" cy="90" r="5" fill="#FFFFFF" />
            <Circle cx="85" cy="92" r="3" fill="#000000" />
            <Circle cx="115" cy="92" r="3" fill="#000000" />

            {/* Smile */}
            <Path
              d={smilePath}
              stroke="#FFFFFF"
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
            />

            {/* Arms */}
            <Path
              d="M 70 100 L 55 85 L 60 40"
              stroke="#FF7A1A"
              strokeWidth="8"
              fill="none"
              strokeLinecap="round"
            />
            <Path
              d="M 130 100 L 140 110"
              stroke="#FF7A1A"
              strokeWidth="8"
              fill="none"
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>

        {/* Broom as separate animated element */}
        <Animated.View style={[styles.broomContainer, broomAnimatedStyle]}>
          <Svg width={30} height={80} viewBox="0 0 30 80">
            {/* Broom handle */}
            <Rect x="13" y="0" width="4" height="60" fill="#8B4513" rx="2" />

            {/* Broom bristles */}
            <Rect x="5" y="55" width="20" height="25" fill="#D2691E" rx="2" />
            <Rect x="7" y="75" width="16" height="5" fill="#A0522D" />
          </Svg>
        </Animated.View>

        {/* Sparkles */}
        <Animated.View style={[styles.sparkle1, sparkle1Style]}>
          <Svg width={20} height={20} viewBox="0 0 20 20">
            <Path d="M 10 0 L 12 8 L 20 10 L 12 12 L 10 20 L 8 12 L 0 10 L 8 8 Z" fill="#FFD700" />
          </Svg>
        </Animated.View>

        <Animated.View style={[styles.sparkle2, sparkle2Style]}>
          <Svg width={20} height={20} viewBox="0 0 20 20">
            <Path d="M 10 0 L 12 8 L 20 10 L 12 12 L 10 20 L 8 12 L 0 10 L 8 8 Z" fill="#FFD700" />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

const DESIGN_SIZE = 200;

const styles = StyleSheet.create({
  outer: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  canvas: {
    width: DESIGN_SIZE,
    height: DESIGN_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dustContainer: {
    position: 'absolute',
    left: 10,
    top: 70,
  },
  broomContainer: {
    position: 'absolute',
    left: 55,
    top: 40,
  },
  sparkle1: {
    position: 'absolute',
    top: 50,
    right: 20,
  },
  sparkle2: {
    position: 'absolute',
    top: 40,
    left: 20,
  },
});
