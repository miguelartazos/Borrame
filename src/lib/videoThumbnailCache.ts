import { createVideoPlayer } from 'expo-video';
import type { VideoPlayer, VideoThumbnail } from 'expo-video';

const DEFAULT_MAX_ENTRIES = 50;
const DEFAULT_MAX_WIDTH = 512;

// In-memory LRU keyed by a caller-chosen string (ml_id in production).
// expo-video's VideoThumbnail is a SharedRef<'image'> — it lives as long as
// JS holds it, so holding a bounded set keeps the recent deck region warm
// without unbounded native-image retention.
const cache = new Map<string, VideoThumbnail>();
const pending = new Map<string, Promise<VideoThumbnail | null>>();

let maxEntries = DEFAULT_MAX_ENTRIES;

function bumpToMostRecent(key: string, value: VideoThumbnail): void {
  cache.delete(key);
  cache.set(key, value);
}

function evictLeastRecentIfFull(): void {
  while (cache.size >= maxEntries) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

async function generate(source: string, maxWidth: number): Promise<VideoThumbnail | null> {
  let player: VideoPlayer | null = null;
  try {
    player = createVideoPlayer(source);
    const [thumb] = await player.generateThumbnailsAsync([0], { maxWidth });
    return thumb ?? null;
  } catch {
    return null;
  } finally {
    // Cast needed because `release` is only on some runtime shapes of VideoPlayer.
    (player as { release?: () => void } | null)?.release?.();
  }
}

export async function getVideoThumbnail(
  source: string,
  key: string,
  options: { maxWidth?: number } = {}
): Promise<VideoThumbnail | null> {
  const cached = cache.get(key);
  if (cached) {
    bumpToMostRecent(key, cached);
    return cached;
  }
  const inflight = pending.get(key);
  if (inflight) return inflight;

  const promise = generate(source, options.maxWidth ?? DEFAULT_MAX_WIDTH)
    .then((thumb) => {
      if (thumb) {
        evictLeastRecentIfFull();
        cache.set(key, thumb);
      }
      return thumb;
    })
    .finally(() => {
      pending.delete(key);
    });
  pending.set(key, promise);
  return promise;
}

export const __testing = {
  reset(): void {
    cache.clear();
    pending.clear();
    maxEntries = DEFAULT_MAX_ENTRIES;
  },
  setMaxEntries(n: number): void {
    maxEntries = n;
  },
  size(): number {
    return cache.size;
  },
  keysInOrder(): string[] {
    return Array.from(cache.keys());
  },
};
