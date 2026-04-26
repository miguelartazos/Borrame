/**
 * Album scoring configuration for library prioritization
 */
export const ALBUM_SCORING = {
  WEIGHTS: {
    LOW_VALUE_PENALTY: -1000,
    IN_PROGRESS_BOOST: 500,
    MAX_SIZE_SCORE: 1000,
    RECENT_ACTIVITY_BOOST: 200,
    USER_ALBUM_BOOST: 100,
    PRIORITY_ALBUM_BOOST: 300,
  },
  THRESHOLDS: {
    RECENT_DAYS: 7,
    PRIORITY_MIN_SIZE: 100,
    DELETION_ESTIMATE: 0.3,
    AVG_PHOTO_SIZE_MB: 3,
  },
  LOW_VALUE_APPS: ['camscanner', 'faceapp', 'animated', 'bursts'],
  PRIORITY_ALBUMS: ['favorites', 'favourites', 'recents', 'selfies'] as readonly string[],
} as const;

/**
 * Hero card configuration
 */
export const HERO_CARD = {
  PARALLAX: {
    INPUT_RANGE: [-100, 0, 100] as const,
    OUTPUT_RANGE: [20, 0, -20] as const,
  },
  ANIMATION: {
    DAMPING: 15,
    STIFFNESS: 400,
    PRESS_SCALE: 0.98,
  },
} as const;

/**
 * Performance thresholds
 */
export const PERFORMANCE = {
  MAX_ALBUMS_BEFORE_VIRTUALIZATION: 20,
  THUMBNAIL_BATCH_SIZE: 50,
  ALBUM_CACHE_TTL: 5 * 60 * 1000, // 5 minutes
  SCORE_CACHE_TTL: 60 * 1000, // 1 minute
} as const;
