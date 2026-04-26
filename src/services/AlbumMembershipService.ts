import * as MediaLibrary from 'expo-media-library';
import { getDatabase } from '../db/migrate';
import { logger } from '../lib/logger';
import type { AlbumMembership } from '../db/schema';
import { getAssetIdPairByAnyId } from '../db/helpers';

export class AlbumMembershipService {
  /**
   * Resolves and caches all albums that contain a specific asset.
   * Accepts either a DB asset id or a MediaLibrary id; resolves both and
   * prefers DB membership cache. Falls back to a light MediaLibrary scan.
   */
  static async resolveAssetAlbums(assetIdOrMlId: string): Promise<string[]> {
    try {
      const db = await getDatabase();
      const idPair = await getAssetIdPairByAnyId(assetIdOrMlId);
      const dbAssetId = idPair?.dbId || null;
      const mlAssetId = idPair?.mlId || assetIdOrMlId || null;

      // First check cache using DB id when available
      if (dbAssetId) {
        const cached = await db.getAllAsync<AlbumMembership>(
          'SELECT * FROM album_memberships WHERE asset_id = ?',
          [dbAssetId]
        );
        if (cached.length > 0) {
          logger.debug(`Using cached album memberships for dbAsset ${dbAssetId}`);
          return cached.map((m) => m.album_id);
        }
      }

      // Not cached, need to resolve from MediaLibrary
      // OPTIMIZATION: For most users, photos are only in a few albums
      // We'll use a smarter approach:
      // 1. Always include all-photos
      // 2. Only check smart albums and user albums that are likely to contain the photo

      const albumIds: string[] = ['all-photos']; // Always include all-photos

      try {
        // Attempt to confirm asset exists via a small sample to avoid heavy scans
        const assetBatch = await MediaLibrary.getAssetsAsync({
          first: 100,
          mediaType: MediaLibrary.MediaType.photo,
        });
        // Find our asset in the batch to get its metadata; compare ML ids
        const targetAsset = mlAssetId
          ? assetBatch.assets.find((a) => (a as any).id === mlAssetId)
          : undefined;

        if (!targetAsset) {
          // Asset not found in first batch, do simplified check
          logger.debug(
            `Asset ${mlAssetId || dbAssetId} not in first batch, using simplified resolution`
          );

          // For app-scoped favourites, check if it's there
          const { AppAlbumService } = await import('./AppAlbumService');
          const favAssets = await AppAlbumService.listAssets('favourites_album', 100);
          // favAssets are DB ids; compare DB id when available
          if (dbAssetId && favAssets.includes(dbAssetId)) {
            albumIds.push('favourites_album');
          }
        } else {
          // We have the asset metadata, use it to intelligently check albums

          // Check common smart albums based on asset properties
          const smartAlbums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });

          for (const album of smartAlbums) {
            // Skip non-reviewable albums
            if (
              ['Recently Deleted', 'Hidden', 'Recently Added', 'Unable to Upload'].includes(
                album.title
              )
            ) {
              continue;
            }

            // For small albums, do a quick check
            if (album.assetCount && album.assetCount <= 200) {
              try {
                const albumAssets = await MediaLibrary.getAssetsAsync({
                  album: album,
                  first: album.assetCount,
                  mediaType: MediaLibrary.MediaType.photo,
                });

                if (albumAssets.assets.some((a) => (a as any).id === mlAssetId)) {
                  albumIds.push(String(album.id));
                }
              } catch (err) {
                logger.debug(`Could not check small album ${album.title}`);
              }
            }
            // For large albums, skip expensive checks unless it's a likely match
            else if (album.title === 'Favorites' || album.title === 'Screenshots') {
              // These are common albums worth checking
              try {
                const sample = await MediaLibrary.getAssetsAsync({
                  album: album,
                  first: 500, // Sample check
                  mediaType: MediaLibrary.MediaType.photo,
                });

                if (sample.assets.some((a) => (a as any).id === mlAssetId)) {
                  albumIds.push(String(album.id));
                }
              } catch (err) {
                logger.debug(`Could not check album ${album.title}`);
              }
            }
          }

          // Check user albums (usually fewer and smaller)
          const userAlbums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
          for (const album of userAlbums) {
            if (album.assetCount && album.assetCount > 0) {
              try {
                const albumAssets = await MediaLibrary.getAssetsAsync({
                  album: album,
                  first: Math.min(album.assetCount, 500),
                  mediaType: MediaLibrary.MediaType.photo,
                });

                if (albumAssets.assets.some((a) => (a as any).id === mlAssetId)) {
                  albumIds.push(String(album.id));
                }
              } catch (err) {
                logger.debug(`Could not check user album ${album.title}`);
              }
            }
          }
        }
      } catch (error) {
        logger.warn(`Failed to resolve albums for asset ${assetIdOrMlId}:`, error as Error);
      }

      // Cache the results when we have DB id
      if (dbAssetId) {
        await this.cacheAlbumMemberships(dbAssetId, albumIds);
      }

      return albumIds;
    } catch (error) {
      logger.error('Failed to resolve asset albums:', error as Error);
      return ['all-photos']; // Fallback to at least all-photos
    }
  }

  /**
   * Caches album memberships for an asset
   */
  static async cacheAlbumMemberships(assetId: string, albumIds: string[]): Promise<void> {
    try {
      const db = await getDatabase();
      const now = Date.now();

      // Clear existing cache for this asset
      await db.runAsync('DELETE FROM album_memberships WHERE asset_id = ?', [assetId]);

      // Insert new memberships
      if (albumIds.length > 0) {
        const placeholders = albumIds.map(() => '(?, ?, ?)').join(', ');
        const values = albumIds.flatMap((albumId) => [assetId, albumId, now]);

        await db.runAsync(
          `INSERT OR IGNORE INTO album_memberships (asset_id, album_id, added_at) VALUES ${placeholders}`,
          values
        );
      }
    } catch (error) {
      logger.error('Failed to cache album memberships:', error as Error);
    }
  }

  /**
   * Batch resolves album memberships for multiple assets
   * More efficient than resolving one by one
   */
  static async batchResolveAssetAlbums(assetIds: string[]): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();

    try {
      const db = await getDatabase();

      // Check cache for all assets at once
      const placeholders = assetIds.map(() => '?').join(', ');
      const cached = await db.getAllAsync<AlbumMembership>(
        `SELECT * FROM album_memberships WHERE asset_id IN (${placeholders})`,
        assetIds
      );

      // Group cached results by asset_id
      const cachedMap = new Map<string, string[]>();
      for (const membership of cached) {
        if (!cachedMap.has(membership.asset_id)) {
          cachedMap.set(membership.asset_id, []);
        }
        cachedMap.get(membership.asset_id)!.push(membership.album_id);
      }

      // Find assets that need resolution
      const uncachedAssetIds = assetIds.filter((id) => !cachedMap.has(id));

      // Use cached results
      for (const [assetId, albumIds] of cachedMap) {
        result.set(assetId, albumIds);
      }

      // Resolve uncached assets (if any)
      if (uncachedAssetIds.length > 0) {
        logger.info(`Resolving album memberships for ${uncachedAssetIds.length} uncached assets`);

        // For efficiency, we'll do a simplified check rather than checking every album
        // We'll assume most photos are in "all-photos" and check a few common albums
        for (const assetId of uncachedAssetIds) {
          const albumIds = await this.resolveAssetAlbums(assetId);
          result.set(assetId, albumIds);
        }
      }

      return result;
    } catch (error) {
      logger.error('Failed to batch resolve asset albums:', error as Error);

      // Fallback: all assets belong to at least all-photos
      for (const assetId of assetIds) {
        result.set(assetId, ['all-photos']);
      }

      return result;
    }
  }

  /**
   * Clears the album membership cache for an asset
   */
  static async clearAssetCache(assetId: string): Promise<void> {
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM album_memberships WHERE asset_id = ?', [assetId]);
    } catch (error) {
      logger.error('Failed to clear asset cache:', error as Error);
    }
  }

  /**
   * Clears the entire album membership cache
   */
  static async clearAllCache(): Promise<void> {
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM album_memberships');
      logger.info('Cleared all album membership cache');
    } catch (error) {
      logger.error('Failed to clear album membership cache:', error as Error);
    }
  }

  /**
   * Pre-cache album memberships for upcoming assets in the deck
   * This runs in the background to improve performance
   */
  static async preCacheUpcomingAssets(assetIds: string[], maxToCache = 10): Promise<void> {
    try {
      const db = await getDatabase();

      // Check which assets are not cached
      const placeholders = assetIds
        .slice(0, maxToCache)
        .map(() => '?')
        .join(', ');
      const cached = await db.getAllAsync<{ asset_id: string }>(
        `SELECT DISTINCT asset_id FROM album_memberships WHERE asset_id IN (${placeholders})`,
        assetIds.slice(0, maxToCache)
      );

      const cachedSet = new Set(cached.map((c) => c.asset_id));
      const uncachedIds = assetIds.slice(0, maxToCache).filter((id) => !cachedSet.has(id));

      if (uncachedIds.length === 0) {
        logger.debug('All upcoming assets already cached');
        return;
      }

      logger.debug(`Pre-caching album memberships for ${uncachedIds.length} assets`);

      // Resolve memberships in background (don't await)
      setTimeout(async () => {
        for (const assetId of uncachedIds) {
          try {
            await this.resolveAssetAlbums(assetId);
          } catch (err) {
            logger.debug(`Failed to pre-cache asset ${assetId}`);
          }
        }
      }, 100); // Small delay to not block UI
    } catch (error) {
      logger.debug('Pre-caching failed:', error);
    }
  }
}
