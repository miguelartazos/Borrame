import React, { memo, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  withSequence,
  withSpring,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

// Screen dimensions not needed for particle generation

interface SwipeParticle {
  id: string;
  x: number;
  y: number;
  color: string;
  delay: number;
  size: number;
  type: 'circle' | 'star';
  angle: number;
  distance: number;
}

interface SwipeParticlesProps {
  visible: boolean;
  type: 'delete' | 'keep';
  x: number;
  y: number;
  onComplete?: () => void;
}

const DELETE_COLORS = ['#FF3B30', '#FF6B6B', '#FF8787', '#FFA3A3'];
const KEEP_COLORS = ['#34C759', '#52D76B', '#70E57D', '#8EF38F'];
const PARTICLE_COUNT = 12;
const ANIMATION_TIMEOUT = 1500; // Max animation duration for safety

// Seeded random for deterministic animations
const seededRandom = (seed: number, index: number) => {
  const x = Math.sin(seed * index + index) * 10000;
  return x - Math.floor(x);
};

const generateParticles = (
  type: 'delete' | 'keep',
  x: number,
  y: number,
  seed = Date.now()
): SwipeParticle[] => {
  const colors = type === 'delete' ? DELETE_COLORS : KEEP_COLORS;

  return Array.from({ length: PARTICLE_COUNT }, (_, i) => {
    const rand1 = seededRandom(seed, i * 3);
    const rand2 = seededRandom(seed, i * 3 + 1);
    const rand3 = seededRandom(seed, i * 3 + 2);
    const rand4 = seededRandom(seed, i * 3 + 3);

    const angle = (Math.PI * 2 * i) / PARTICLE_COUNT + (rand1 - 0.5) * 0.5;
    const distance = 80 + rand2 * 60;

    return {
      id: `particle-${i}`,
      x: x,
      y: y,
      color: colors[Math.floor(rand3 * colors.length)],
      delay: rand4 * 50,
      size: 4 + rand1 * 4,
      type: rand2 > 0.5 ? 'circle' : 'star',
      angle,
      distance,
    };
  });
};

const ParticleView = memo(
  ({ particle, onAnimationEnd }: { particle: SwipeParticle; onAnimationEnd: () => void }) => {
    const translateX = useSharedValue(0);
    const translateY = useSharedValue(0);
    const opacity = useSharedValue(0);
    const scale = useSharedValue(0);
    const rotation = useSharedValue(0);
    const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => {
      const destX = Math.cos(particle.angle) * particle.distance;
      const destY = Math.sin(particle.angle) * particle.distance;

      // Safety timeout to ensure cleanup
      timeoutRef.current = setTimeout(() => {
        onAnimationEnd();
      }, ANIMATION_TIMEOUT);

      // Burst animation
      translateX.value = withDelay(
        particle.delay,
        withSpring(destX, {
          damping: 12,
          stiffness: 180,
          mass: 0.5,
        })
      );

      translateY.value = withDelay(
        particle.delay,
        withSequence(
          withSpring(destY - 20, {
            damping: 10,
            stiffness: 200,
            mass: 0.4,
          }),
          withTiming(destY + 40, {
            duration: 600,
            easing: Easing.out(Easing.quad),
          })
        )
      );

      opacity.value = withDelay(
        particle.delay,
        withSequence(
          withTiming(1, { duration: 100 }),
          withTiming(1, { duration: 400 }),
          withTiming(0, { duration: 300 }, (finished) => {
            'worklet';
            if (finished) {
              runOnJS(onAnimationEnd)();
            }
          })
        )
      );

      scale.value = withDelay(
        particle.delay,
        withSequence(
          withSpring(1.2, { damping: 8, stiffness: 250 }),
          withTiming(0.3, { duration: 400 })
        )
      );

      const rotationDirection = seededRandom(Date.now(), particle.id.charCodeAt(0)) > 0.5 ? 1 : -1;
      rotation.value = withDelay(
        particle.delay,
        withTiming(360 * rotationDirection, {
          duration: 800,
          easing: Easing.linear,
        })
      );

      return () => {
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
        }
      };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const animatedStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { scale: scale.value },
        { rotate: `${rotation.value}deg` },
      ],
      opacity: opacity.value,
    }));

    return (
      <Animated.View
        style={[
          styles.particle,
          { left: particle.x - particle.size / 2, top: particle.y - particle.size / 2 },
          animatedStyle,
        ]}
      >
        <Svg width={particle.size} height={particle.size} viewBox="0 0 24 24">
          {particle.type === 'circle' ? (
            <Circle cx={12} cy={12} r={10} fill={particle.color} />
          ) : (
            <Path
              d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
              fill={particle.color}
            />
          )}
        </Svg>
      </Animated.View>
    );
  }
);

ParticleView.displayName = 'ParticleView';

export const SwipeParticles = memo(({ visible, type, x, y, onComplete }: SwipeParticlesProps) => {
  const seed = React.useRef(Date.now()).current;
  const particles = React.useMemo(() => generateParticles(type, x, y, seed), [type, x, y, seed]);
  const completedCount = React.useRef(0);
  const isCompleted = React.useRef(false);

  const handleParticleComplete = React.useCallback(() => {
    completedCount.current += 1;
    if (completedCount.current >= PARTICLE_COUNT && !isCompleted.current && onComplete) {
      isCompleted.current = true;
      completedCount.current = 0;
      onComplete();
    }
  }, [onComplete]);

  // Reset on visibility change
  React.useEffect(() => {
    if (visible) {
      isCompleted.current = false;
      completedCount.current = 0;
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <View style={styles.container} pointerEvents="none">
      {particles.map((particle) => (
        <ParticleView
          key={particle.id}
          particle={particle}
          onAnimationEnd={handleParticleComplete}
        />
      ))}
    </View>
  );
});

SwipeParticles.displayName = 'SwipeParticles';

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
  },
  particle: {
    position: 'absolute',
  },
});
