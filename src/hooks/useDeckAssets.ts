import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import * as MediaLibrary from 'expo-media-library';
import {
  getUndecidedAssets,
  getUndecidedCount,
  getTotalReviewedCount,
  type FilterType,
} from '../features/deck/selectors';
import { DECK_CONFIG } from '../features/deck/constants';
import { logger } from '../lib/logger';
import {
  useDeckGeneration,
  useDeckError,
  useDeckCacheRemovedAsset,
  useDeckGetCachedAsset,
  useDeckSetError,
} from '../store/useDeckStore';
import { useLastSuccessfulBatch } from '../store/useIndexStore';
import type { Asset } from '../db/schema';
import { AppAlbumService } from '../services/AppAlbumService';

interface UseDeckAssetsOptions {
  monthFilter?: string;
  sortOrder?: 'newest' | 'oldest';
  albumId?: string;
}

interface UseDeckAssetsReturn {
  assets: Asset[];
  loading: boolean;
  availableCount: number;
  reviewedCount: number;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  refetch: () => Promise<void>;
  removeAsset: (assetId: string) => void;
  reinsertAsset: (assetId: string) => boolean;
  error: string | null;
}

export function useDeckAssets(
  filter: FilterType,
  enabled: boolean = true,
  options?: UseDeckAssetsOptions
): UseDeckAssetsReturn {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [availableCount, setAvailableCount] = useState(0);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const monthFilter = options?.monthFilter;
  const sortOrder = options?.sortOrder;
  const albumId = options?.albumId;

  const generation = useDeckGeneration();
  const error = useDeckError();
  const cacheRemovedAsset = useDeckCacheRemovedAsset();
  const getCachedAsset = useDeckGetCachedAsset();
  const setError = useDeckSetError();
  const lastSuccessfulBatchAt = useLastSuccessfulBatch();
  const generationRef = useRef(generation);
  const lastRefreshRef = useRef(0);
  const pendingCacheQueueRef = useRef<Asset[]>([]);

  const loadInitialAssets = useCallback(async () => {
    if (!enabled) return;

    const currentGeneration = generation;
    generationRef.current = currentGeneration;
    setLoading(true);
    setError(null);

    try {
      if (albumId) {
        // Album-specific loading with session optimization + resilient fallback
        const { AlbumService } = await import('../services/albumService');
        const { AlbumSessionService } = await import('../services/albumSessionService');
        const { ensureAssetsExist } = await import('../features/indexer/albumSync');
        const { mapMediaLibraryAssets } = await import('../features/indexer/mappers');

        // Try session path; fallback to direct scan on error or unsupported album
        let useFallback = false;
        try {
          const hasSession = await AlbumSessionService.hasRecentSession(albumId);
          if (!hasSession) {
            logger.info('Initializing album session...');
            await AlbumSessionService.initializeAlbumSession(albumId);
          }
        } catch (e) {
          logger.warn('Album session prep failed, using fallback path', e as Error);
          useFallback = true;
        }

        // For app albums, pull membership list; otherwise use system-session or fallback
        const isAppAlbum = albumId.startsWith('app_');
        let mappedAssets: Asset[];
        let totalUndecided: number;
        let hasMoreResults: boolean;

        if (isAppAlbum) {
          const ids = await AppAlbumService.listAssets(albumId, DECK_CONFIG.INITIAL_BATCH_SIZE, 0);
          const { getAssetsByIds } = await import('../db/helpers');
          // For app albums, directly use the database assets
          mappedAssets = await getAssetsByIds(ids);
          totalUndecided = ids.length;
          hasMoreResults = ids.length === DECK_CONFIG.INITIAL_BATCH_SIZE;
        } else {
          let result: { assets: MediaLibrary.Asset[]; hasMore: boolean; totalUndecided: number };
          if (useFallback) {
            result = await AlbumService.getUndecidedAssetsForAlbum(
              albumId,
              DECK_CONFIG.INITIAL_BATCH_SIZE,
              0
            );
          } else {
            // Pull first page from precomputed session
            result = await AlbumSessionService.getUndecidedAssetsFromSession(
              albumId,
              DECK_CONFIG.INITIAL_BATCH_SIZE,
              0
            );
          }

          // Ensure these assets exist in our DB
          await ensureAssetsExist(result.assets);

          // Map MediaLibrary assets to our Asset type
          mappedAssets = await mapMediaLibraryAssets(result.assets);
          totalUndecided = result.totalUndecided;
          hasMoreResults = result.hasMore;
        }

        // Get progress for this album
        const albumProgress = await AlbumService.getAlbumProgress(albumId);
        const reviewed = albumProgress?.decided_assets || 0;

        setAssets(mappedAssets);
        setAvailableCount(totalUndecided);
        setReviewedCount(reviewed);
        setOffset(DECK_CONFIG.INITIAL_BATCH_SIZE);
        setHasMore(hasMoreResults);

        // Update accurate progress in background
        (async () => {
          try {
            // Update album progress to get accurate decided count
            const albumInfo = isAppAlbum
              ? { title: 'App Album', type: 'user' as const, assetCount: totalUndecided + reviewed }
              : albumId === 'all-photos'
                ? {
                    title: 'All Photos',
                    type: 'all' as const,
                    assetCount: totalUndecided + reviewed,
                  }
                : await MediaLibrary.getAlbumAsync(albumId).then((a) => {
                    if (!a) return null;
                    // Simplified album type determination since AlbumService.determineAlbumType is private
                    const smartAlbumTitles = [
                      'Favorites',
                      'Selfies',
                      'Screenshots',
                      'Videos',
                      'Panoramas',
                      'Live Photos',
                      'Bursts',
                      'Slo-mo',
                      'Time-lapse',
                      'Portrait',
                      'Recently Deleted',
                      'Hidden',
                      'Animated',
                      'Long Exposure',
                    ];
                    const albumType = smartAlbumTitles.includes(a.title) ? 'smart' : 'user';
                    return {
                      title: a.title,
                      type: albumType as 'smart' | 'user',
                      assetCount: a.assetCount || 0,
                    };
                  });

            if (albumInfo) {
              await AlbumService.updateAlbumProgress(
                albumId,
                albumInfo.title,
                albumInfo.type,
                albumInfo.assetCount
              );
            }
          } catch {
            // Silent fail
          }
        })();
      } else {
        const [newAssets, available, reviewed] = await Promise.all([
          getUndecidedAssets({
            filter,
            limit: DECK_CONFIG.INITIAL_BATCH_SIZE,
            offset: 0,
            monthFilter,
            sortOrder,
          }),
          getUndecidedCount(filter, monthFilter),
          getTotalReviewedCount(),
        ]);

        // Ignore stale responses
        if (generationRef.current !== currentGeneration) {
          return;
        }

        setAssets(newAssets);
        setAvailableCount(available);
        setReviewedCount(reviewed);
        setOffset(DECK_CONFIG.INITIAL_BATCH_SIZE);
        setHasMore(newAssets.length === DECK_CONFIG.INITIAL_BATCH_SIZE);
      }
    } catch (err) {
      // Only set error if response is current
      if (generationRef.current === currentGeneration) {
        const errorMsg = err instanceof Error ? err.message : 'Failed to load assets';
        logger.error('Failed to load initial assets', err);
        setError(errorMsg);
        setAssets([]);
        setAvailableCount(0);
        setReviewedCount(0);
      }
    } finally {
      if (generationRef.current === currentGeneration) {
        setLoading(false);
      }
    }
  }, [filter, enabled, generation, setError, monthFilter, sortOrder, albumId]);

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore || loading) return;

    const currentGeneration = generation;
    setIsLoadingMore(true);

    try {
      if (albumId) {
        // Load more album-specific assets
        const isAppAlbum = albumId.startsWith('app_');

        if (isAppAlbum) {
          const ids = await AppAlbumService.listAssets(albumId, DECK_CONFIG.BATCH_SIZE, offset);
          const { getAssetsByIds } = await import('../db/helpers');

          if (generationRef.current !== currentGeneration) return;

          if (ids.length > 0) {
            const mappedAssets = await getAssetsByIds(ids);
            setAssets((prev) => [...prev, ...mappedAssets]);
            setOffset((prev) => prev + DECK_CONFIG.BATCH_SIZE);
            setHasMore(ids.length === DECK_CONFIG.BATCH_SIZE);
          } else {
            setHasMore(false);
          }
        } else {
          const { AlbumService } = await import('../services/albumService');
          const { ensureAssetsExist } = await import('../features/indexer/albumSync');
          const { mapMediaLibraryAssets } = await import('../features/indexer/mappers');

          const result = await AlbumService.getUndecidedAssetsForAlbum(
            albumId,
            DECK_CONFIG.BATCH_SIZE,
            offset
          );

          if (generationRef.current !== currentGeneration) return;

          if (result.assets.length > 0) {
            await ensureAssetsExist(result.assets);
            const mappedAssets = await mapMediaLibraryAssets(result.assets);
            setAssets((prev) => [...prev, ...mappedAssets]);
            setOffset((prev) => prev + DECK_CONFIG.BATCH_SIZE);
            setHasMore(result.hasMore);
          } else {
            setHasMore(false);
          }
        }
      } else {
        const newAssets = await getUndecidedAssets({
          filter,
          limit: DECK_CONFIG.BATCH_SIZE,
          offset,
          monthFilter,
          sortOrder,
        });

        // Ignore stale responses from old filter
        if (generationRef.current !== currentGeneration) {
          return;
        }

        if (newAssets.length > 0) {
          setAssets((prev) => [...prev, ...newAssets]);
          setOffset((prev) => prev + newAssets.length);
          setHasMore(newAssets.length === DECK_CONFIG.BATCH_SIZE);
        } else {
          setHasMore(false);
        }
      }
    } catch (err) {
      // Only update state if response is current
      if (generationRef.current === currentGeneration) {
        logger.error('Failed to load more assets', err);
        setHasMore(false);
      }
    } finally {
      if (generationRef.current === currentGeneration) {
        setIsLoadingMore(false);
      }
    }
  }, [
    filter,
    offset,
    hasMore,
    isLoadingMore,
    loading,
    generation,
    monthFilter,
    sortOrder,
    albumId,
  ]);

  const refetch = useCallback(async () => {
    await loadInitialAssets();
  }, [loadInitialAssets]);

  // Efficient undo that avoids refetch
  const reinsertAsset = useCallback(
    (assetId: string): boolean => {
      const cachedAsset = getCachedAsset(assetId);
      if (!cachedAsset) {
        return false;
      }

      // Check if asset matches current filter
      // For 'all' filter, always matches
      // For 'screenshots', check is_screenshot flag
      // For 'recent', check created_at
      if (filter === 'screenshots' && !cachedAsset.is_screenshot) {
        return false;
      }
      if (filter === 'recent') {
        const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
        if (cachedAsset.created_at < thirtyDaysAgo) {
          return false;
        }
      }

      // Reinsert at the beginning (most recent decision)
      setAssets((prev) => [cachedAsset, ...prev]);
      setAvailableCount((prev) => prev + 1);
      setReviewedCount((prev) => Math.max(0, prev - 1));
      return true;
    },
    [filter, getCachedAsset]
  );

  const removeAsset = useCallback((assetId: string) => {
    setAssets((prev) => {
      const assetToCache = prev.find((a) => a.id === assetId);
      if (assetToCache) {
        // Queue the asset for caching after render
        pendingCacheQueueRef.current.push(assetToCache);
      }
      return prev.filter((a) => a.id !== assetId);
    });
    setAvailableCount((prev) => Math.max(0, prev - 1));
    setReviewedCount((prev) => prev + 1);
  }, []);

  // Load initial assets when filter changes or enabled state changes
  useEffect(() => {
    loadInitialAssets();
  }, [loadInitialAssets]);

  // Process pending cache queue after render
  useEffect(() => {
    if (pendingCacheQueueRef.current.length > 0) {
      // Defer state updates to avoid render-time setState
      Promise.resolve().then(() => {
        // Cache all queued assets
        pendingCacheQueueRef.current.forEach((asset) => {
          cacheRemovedAsset(asset);
        });
        // Clear the queue
        pendingCacheQueueRef.current = [];
      });
    }
  });

  // Live refresh during indexing (coalesced)
  useEffect(() => {
    if (!enabled || !lastSuccessfulBatchAt || loading) return;

    // Coalesce refreshes - wait at least 2 seconds between refreshes
    const timeSinceLastRefresh = Date.now() - lastRefreshRef.current;
    if (timeSinceLastRefresh < 2000) return;

    // Only refresh if we have few assets left
    if (assets.length < 10) {
      lastRefreshRef.current = Date.now();
      loadMore();
    }
  }, [lastSuccessfulBatchAt, enabled, loading, assets.length, loadMore]);

  // Return a memoized object to keep stable reference unless a field actually changes
  return useMemo(
    () => ({
      assets,
      loading,
      availableCount,
      reviewedCount,
      hasMore,
      loadMore,
      refetch,
      removeAsset,
      reinsertAsset,
      error,
    }),
    [
      assets,
      loading,
      availableCount,
      reviewedCount,
      hasMore,
      loadMore,
      refetch,
      removeAsset,
      reinsertAsset,
      error,
    ]
  );
}
