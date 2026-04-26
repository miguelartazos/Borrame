import { useState, useEffect, useCallback } from 'react';
import { AlbumService } from '../services/albumService';
import { AppAlbumService } from '../services/AppAlbumService';
import type { AlbumWithProgress } from '../services/albumService';
import { logger } from '../lib/logger';
import { usePermissions } from '../store/usePermissions';
import { useAlbumProgressRefreshTrigger } from '../store/useAlbumProgressStore';
import { ALBUM_SCORING } from '../features/library/constants';

interface UseAlbumsResult {
  albums: AlbumWithProgress[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  resetError: () => void;
}

export function useAlbums(): UseAlbumsResult {
  const [albums, setAlbums] = useState<AlbumWithProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = usePermissions((s) => s.status);
  const refreshTrigger = useAlbumProgressRefreshTrigger();

  const loadAlbums = useCallback(async () => {
    try {
      setError(null);
      const fetchedAlbums = await AlbumService.getAlbumsWithProgress();

      // Append app-scoped albums
      const appAlbums = await AppAlbumService.listAlbums();
      const appAlbumsWithProgress = await Promise.all(
        appAlbums.map(async (a) => {
          // Compute progress via album_progress and fall back to zero
          const progress = await AlbumService.getAlbumProgress(a.id);
          const total = await AppAlbumService.countAssets(a.id);
          // Determine type - Favourites is 'smart', others are 'user'
          const albumType = a.id === 'favourites_album' ? 'smart' : 'user';
          return {
            id: a.id,
            title: a.title,
            type: albumType as 'smart' | 'user',
            assetCount: total,
            thumbnailUri: undefined,
            progress: {
              decidedCount: progress?.decided_assets || 0,
              percentage: total > 0 ? ((progress?.decided_assets || 0) / total) * 100 : 0,
              lastDecidedAt: progress?.last_decided_at || null,
              lastDecidedAssetId: progress?.last_decided_asset_id || null,
            },
          } as AlbumWithProgress;
        })
      );

      const merged = [...fetchedAlbums, ...appAlbumsWithProgress];

      // Enhanced album prioritization algorithm
      const sortedAlbums = merged.sort((a, b) => {
        // All Photos always first
        if (a.type === 'all') return -1;
        if (b.type === 'all') return 1;

        // Calculate priority scores based on multiple factors
        const getAlbumScore = (album: AlbumWithProgress) => {
          let score = 0;
          const { WEIGHTS, THRESHOLDS, LOW_VALUE_APPS, PRIORITY_ALBUMS } = ALBUM_SCORING;

          // Deprioritize low-value app albums
          if (LOW_VALUE_APPS.some((app) => album.title.toLowerCase().includes(app))) {
            score += WEIGHTS.LOW_VALUE_PENALTY;
          }

          // Prioritize by review progress (albums in progress get boost)
          if (album.progress.percentage > 0 && album.progress.percentage < 100) {
            score += WEIGHTS.IN_PROGRESS_BOOST;
          }

          // Prioritize by asset count (larger albums = more impact)
          score += Math.min(album.assetCount, WEIGHTS.MAX_SIZE_SCORE);

          // Prioritize recently reviewed albums
          if (album.progress.lastDecidedAt) {
            const daysSinceReview =
              (Date.now() - album.progress.lastDecidedAt) / (1000 * 60 * 60 * 24);
            if (daysSinceReview < THRESHOLDS.RECENT_DAYS) {
              score += WEIGHTS.RECENT_ACTIVITY_BOOST;
            }
          }

          // Boost user albums slightly over smart albums
          if (
            album.type === 'user' &&
            !LOW_VALUE_APPS.some((app) => album.title.toLowerCase().includes(app))
          ) {
            score += WEIGHTS.USER_ALBUM_BOOST;
          }

          // Boost favorites and important smart albums
          if (
            PRIORITY_ALBUMS.includes(album.title.toLowerCase()) ||
            album.id === 'favourites_album'
          ) {
            score += WEIGHTS.PRIORITY_ALBUM_BOOST;
          }

          return score;
        };

        const scoreA = getAlbumScore(a);
        const scoreB = getAlbumScore(b);

        // Sort by score (higher first), then by name
        if (scoreA !== scoreB) {
          return scoreB - scoreA;
        }
        return a.title.localeCompare(b.title);
      });

      setAlbums(sortedAlbums);
    } catch (err) {
      logger.error('Failed to load albums:', err as Error);
      setError('Failed to load albums. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadAlbums();
  }, [loadAlbums]);

  const resetError = useCallback(() => {
    setError(null);
  }, []);

  useEffect(() => {
    if (status === 'granted' || status === 'limited') {
      loadAlbums();
    }
  }, [status, loadAlbums, refreshTrigger]);

  return {
    albums,
    loading,
    refreshing,
    error,
    refresh,
    resetError,
  };
}
