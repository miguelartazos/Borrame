export const SWIPE_THRESHOLDS = {
  TRANSLATE_X: 100,
  VELOCITY_X: 800,
  MAX_ROTATION: 20,
  OPACITY_THRESHOLD: 0.5,
  SCALE_MIN: 0.95,
  DECISION_ZONE: 120,
  HAPTIC_ZONE: 80,
} as const;

export const DECK_CONFIG = {
  INITIAL_BATCH_SIZE: 60,
  BATCH_SIZE: 30,
  VISIBLE_CARDS: 5,
  PRELOAD_THRESHOLD: 15,
  UNDO_BUFFER_SIZE: 100,
  ANIMATION_DURATION: 320,
  EXIT_DURATION: 280,
} as const;

export const SPRING_CONFIG = {
  SWIPE_BACK: {
    damping: 16,
    stiffness: 240,
    mass: 0.7,
    overshootClamping: false,
  },
  CARD_ENTER: {
    damping: 15,
    stiffness: 200,
  },
  BUTTON_SCALE: {
    damping: 12,
    stiffness: 350,
  },
  CARD_EXIT: {
    damping: 20,
    stiffness: 300,
    mass: 0.8,
  },
  ROTATION: {
    damping: 18,
    stiffness: 260,
  },
} as const;

export const PHYSICS_CONFIG = {
  VELOCITY_MULTIPLIER: 0.35,
  ROTATION_MULTIPLIER: 0.08,
  DECAY_VELOCITY: 0.985,
  PERSPECTIVE: 800,
  TILT_ANGLE: 8,
} as const;

export const HAPTIC_PATTERNS = {
  SWIPE_DECISION: 'impactLight',
  UNDO: 'impactMedium',
  ERROR: 'notificationError',
} as const;

export const BACK_CARD_CONFIG = {
  SCALE_STEP: 0.03,
  TY_STEP: -10,
} as const;

export const POP_SCALE_CONFIG = {
  PEAK: 1.02,
  REST: 1.0,
  PEAK_SPRING: { damping: 14, stiffness: 320, mass: 0.5 },
  REST_SPRING: { damping: 18, stiffness: 260, mass: 0.6 },
} as const;
