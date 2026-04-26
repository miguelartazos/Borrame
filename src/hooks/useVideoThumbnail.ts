import { useEffect, useState } from 'react';
import type { VideoThumbnail } from 'expo-video';
import { getVideoThumbnail } from '../lib/videoThumbnailCache';
import type { Asset } from '../db/schema';

// Resolves a poster frame for a video asset. For photos it returns null so
// callers can fall back to the original uri. The underlying cache dedupes
// concurrent requests and retains the most recently used N thumbnails, so
// undo / re-visit inside the deck doesn't re-decode.
export function useVideoThumbnail(asset: Asset): VideoThumbnail | null {
  const isVideo = asset.is_video === 1;
  const key = asset.ml_id ?? asset.id;
  const source = asset.uri;
  const [thumb, setThumb] = useState<VideoThumbnail | null>(null);

  useEffect(() => {
    if (!isVideo || !key || !source) {
      setThumb(null);
      return;
    }
    let cancelled = false;
    getVideoThumbnail(source, key).then((resolved) => {
      if (!cancelled) setThumb(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [isVideo, key, source]);

  return thumb;
}
