import * as MediaLibrary from 'expo-media-library';
import { getDatabase } from '../db/migrate';
import { logger } from '../lib/logger';
import { AlbumMembershipService } from './AlbumMembershipService';
import type { AlbumProgress } from '../db/schema';
// duplicate import removed
import { getAssetIdPairByAnyId } from '../db/helpers';

export type AlbumType = 'all' | 'smart' | 'user';

export interface Album {
  id: string;
  title: string;
  type: AlbumType;
  assetCount: number;
  thumbnailUri?: string;
}

export interface AlbumWithProgress extends Album {
  progress: {
    decidedCount: number;
    percentage: number;
    lastDecidedAt: number | null;
    lastDecidedAssetId: string | null;
  };
}

// We no longer remap smart album IDs. Using real MediaLibrary IDs avoids locale bugs
// and ensures deck filtering can resolve the album reliably across sessions.

export class AlbumService {
  // Simple cache to avoid repeated API calls
  private static albumCache = new Map<string, MediaLibrary.Album>();
  private static cacheTimestamp = 0;
  private static CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  static async getCachedAlbum(albumId: string): Promise<MediaLibrary.Album | null> {
    // Check if cache is still valid
    if (Date.now() - this.cacheTimestamp > this.CACHE_TTL) {
      this.albumCache.clear();
      this.cacheTimestamp = Date.now();
    }

    // Return cached if available
    if (this.albumCache.has(albumId)) {
      return this.albumCache.get(albumId)!;
    }

    // Fetch and cache
    try {
      const album = await MediaLibrary.getAlbumAsync(albumId);
      if (album) {
        this.albumCache.set(albumId, album);
        this.cacheTimestamp = Date.now();
      }
      return album;
    } catch (error) {
      logger.warn(`Failed to fetch album ${albumId}:`, error as Error);
      return null;
    }
  }

  static clearAlbumCache(): void {
    this.albumCache.clear();
    this.cacheTimestamp = 0;
  }
  static async fetchAlbums(): Promise<Album[]> {
    try {
      const albums: Album[] = [];

      // Add "All Photos" as the primary album
      const allPhotosCount = await this.getTotalAssetsCount();
      albums.push({
        id: 'all-photos',
        title: 'All Photos',
        type: 'all',
        assetCount: allPhotosCount,
      });

      // Fetch ALL albums (includes both smart and user albums)
      const [smartAlbumsResult, userAlbumsResult] = await Promise.all([
        MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true }),
        MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false }),
      ]);

      // Process smart albums from the system list (keep all useful ones)
      for (const album of smartAlbumsResult) {
        // Exclude only non-reviewable/system maintenance albums
        if (
          ['Recently Deleted', 'Hidden', 'Recently Added', 'Unable to Upload'].includes(album.title)
        ) {
          continue;
        }

        if (!album.assetCount || album.assetCount === 0) {
          continue;
        }

        albums.push({
          id: String(album.id),
          title: album.title,
          type: 'smart',
          assetCount: album.assetCount,
        });
      }

      // Process user albums. Include all reviewable albums, even third‑party ones.
      for (const album of userAlbumsResult) {
        // Avoid duplicates by ID
        if (albums.some((a) => a.id === String(album.id))) {
          continue;
        }
        if (!album.assetCount || album.assetCount === 0) {
          continue;
        }
        albums.push({
          id: String(album.id),
          title: album.title,
          type: 'user',
          assetCount: album.assetCount,
        });
      }

      // Get thumbnails for albums
      await this.loadAlbumThumbnails(albums);

      return albums;
    } catch (error) {
      logger.error('Failed to fetch albums:', error as Error);
      throw error;
    }
  }

  static async loadAlbumThumbnails(albums: Album[]): Promise<void> {
    try {
      // Process albums sequentially to avoid overwhelming the system
      for (const album of albums) {
        try {
          // Efficient approach: Get a reasonable batch and pick the last one
          const batchSize = 50; // Balance between performance and getting recent photos

          if (album.id === 'all-photos') {
            // For All Photos, get the most recent photos
            const assets = await MediaLibrary.getAssetsAsync({
              first: batchSize,
              sortBy: [MediaLibrary.SortBy.creationTime, false], // newest first
              mediaType: MediaLibrary.MediaType.photo,
            });

            if (assets.assets.length > 0) {
              // Use the first photo from the batch (most recent photo)
              album.thumbnailUri = assets.assets[0].uri;
            }
          } else {
            // For specific albums - use cached fetch
            const albumObj = await this.getCachedAlbum(album.id);

            if (!albumObj) {
              logger.warn(`Album ${album.id} not accessible, skipping thumbnail`);
              continue; // Skip this album if we can't fetch it
            }

            const assets = await MediaLibrary.getAssetsAsync({
              album: albumObj,
              first: batchSize,
              sortBy: [MediaLibrary.SortBy.creationTime, false], // newest first
              mediaType: MediaLibrary.MediaType.photo,
            });

            if (assets.assets.length > 0) {
              // Use the first photo (most recent) as thumbnail
              album.thumbnailUri = assets.assets[0].uri;
            }
          }
        } catch (albumError) {
          logger.warn(`Failed to load thumbnail for album ${album.title}:`, albumError as Error);
        }
      }
    } catch (error) {
      logger.warn('Failed to load album thumbnails:', error as Error);
    }
  }

  static async getTotalAssetsCount(): Promise<number> {
    try {
      const assets = await MediaLibrary.getAssetsAsync({
        first: 1,
      });
      return assets.totalCount || 0;
    } catch (error) {
      logger.error('Failed to get total assets count:', error as Error);
      return 0;
    }
  }

  static async getAlbumProgress(albumId: string): Promise<AlbumProgress | null> {
    try {
      const db = await getDatabase();
      const result = await db.getFirstAsync<AlbumProgress>(
        'SELECT * FROM album_progress WHERE album_id = ?',
        [albumId]
      );
      return result || null;
    } catch (error) {
      logger.error('Failed to get album progress:', error as Error);
      return null;
    }
  }

  static async updateAlbumProgress(
    albumId: string,
    albumTitle: string,
    albumType: AlbumType,
    totalAssets: number
  ): Promise<void> {
    try {
      const db = await getDatabase();
      const now = Date.now();

      // Get current decided count
      const decidedCount = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM asset_decisions WHERE album_id = ?',
        [albumId]
      );

      // Get last decided asset
      const lastDecided = await db.getFirstAsync<{
        asset_id: string;
        decided_at: number;
      }>(
        'SELECT asset_id, decided_at FROM asset_decisions WHERE album_id = ? ORDER BY decided_at DESC LIMIT 1',
        [albumId]
      );

      await db.runAsync(
        `INSERT OR REPLACE INTO album_progress 
         (album_id, album_title, album_type, total_assets, decided_assets, last_decided_asset_id, last_decided_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          albumId,
          albumTitle,
          albumType,
          totalAssets,
          decidedCount?.count || 0,
          lastDecided?.asset_id || null,
          lastDecided?.decided_at || null,
          now,
        ]
      );
    } catch (error) {
      logger.error('Failed to update album progress:', error as Error);
    }
  }

  static async recordAssetDecision(
    assetIdOrMlId: string,
    primaryAlbumId: string | null,
    decision: 'keep' | 'delete'
  ): Promise<void> {
    try {
      const db = await getDatabase();
      const now = Date.now();

      // Resolve DB id and ML id for this asset (input may be either)
      const idPair = await getAssetIdPairByAnyId(assetIdOrMlId);
      const dbAssetId = idPair?.dbId ?? assetIdOrMlId; // fallback to input
      const mlAssetId = idPair?.mlId ?? assetIdOrMlId; // fallback to input

      // Try to read album memberships from DB (fast path, no MediaLibrary calls)
      const cachedMemberships = await db.getAllAsync<{ album_id: string }>(
        'SELECT album_id FROM album_memberships WHERE asset_id = ?',
        [dbAssetId]
      );

      let albumIds = (cachedMemberships ?? []).map((r) => r.album_id);

      // If cache is missing, minimally include all-photos and primary album (if provided)
      if (albumIds.length === 0) {
        albumIds = ['all-photos'];
        if (primaryAlbumId) {
          albumIds.push(primaryAlbumId);
        }
        // Kick off background membership resolution to improve future decisions
        setTimeout(() => {
          AlbumMembershipService.resolveAssetAlbums(mlAssetId)
            .then(async (resolvedAlbumIds) => {
              try {
                // Update progress for any newly discovered albums
                await AlbumService.batchUpdateAlbumProgress(resolvedAlbumIds);
                // Trigger UI refresh
                const { useAlbumProgressStore } = await import('../store/useAlbumProgressStore');
                useAlbumProgressStore.getState().triggerProgressRefresh();
              } catch {
                // ignore
              }
            })
            .catch(() => void 0);
        }, 0);
      } else if (primaryAlbumId && !albumIds.includes(primaryAlbumId)) {
        albumIds.push(primaryAlbumId);
      }

      logger.info(
        `Recording ${decision} decision for asset ${dbAssetId} in ${albumIds.length} albums`
      );

      // Record decision for each album using DB asset id
      for (const albumId of albumIds) {
        const id = `${dbAssetId}-${albumId}-${now}`;

        await db.runAsync(
          `INSERT OR REPLACE INTO asset_decisions 
           (id, asset_id, album_id, decision, decided_at)
           VALUES (?, ?, ?, ?, ?)`,
          [id, dbAssetId, albumId, decision, now]
        );

        // Remove from undecided list (uses ML asset id) - non-blocking for loop
        try {
          const { AlbumSessionService } = await import('./albumSessionService');
          await AlbumSessionService.removeFromUndecidedList(mlAssetId, albumId);
        } catch (e) {
          logger.debug('removeFromUndecidedList failed', e as Error);
        }
      }

      // Batch update album progress for all affected albums
      await this.batchUpdateAlbumProgress(albumIds);
    } catch (error) {
      logger.error('Failed to record asset decision:', error as Error);
    }
  }

  static async getAlbumsWithProgress(): Promise<AlbumWithProgress[]> {
    try {
      const albums = await this.fetchAlbums();
      const albumsWithProgress: AlbumWithProgress[] = [];

      for (const album of albums) {
        const progress = await this.getAlbumProgress(album.id);

        albumsWithProgress.push({
          ...album,
          progress: {
            decidedCount: progress?.decided_assets || 0,
            percentage:
              album.assetCount > 0 ? ((progress?.decided_assets || 0) / album.assetCount) * 100 : 0,
            lastDecidedAt: progress?.last_decided_at || null,
            lastDecidedAssetId: progress?.last_decided_asset_id || null,
          },
        });
      }

      return albumsWithProgress;
    } catch (error) {
      logger.error('Failed to get albums with progress:', error as Error);
      throw error;
    }
  }

  static async getUndecidedAssetsForAlbum(
    albumId: string,
    limit: number = 100,
    offset: number = 0
  ): Promise<{ assets: MediaLibrary.Asset[]; hasMore: boolean; totalUndecided: number }> {
    try {
      // Import session service
      const { AlbumSessionService } = await import('./albumSessionService');

      // First try to use pre-computed session
      const hasSession = await AlbumSessionService.hasRecentSession(albumId);

      if (hasSession) {
        return await AlbumSessionService.getUndecidedAssetsFromSession(albumId, limit, offset);
      }

      // No session, fallback to old scanning method
      logger.info('No pre-computed session, using fallback method');
      const db = await getDatabase();

      // Compare decided assets using MediaLibrary ids for accurate filtering
      const decidedMlRows = await db.getAllAsync<{ ml_id: string | null }>(
        `SELECT a.ml_id FROM asset_decisions d 
         INNER JOIN assets a ON a.id = d.asset_id
         WHERE d.album_id = ?`,
        [albumId]
      );
      const decidedMlIds = new Set(
        decidedMlRows.map((r) => (r.ml_id ? String(r.ml_id) : '')).filter((v) => v)
      );

      // Use cached album fetch for better performance
      let albumQuery: { album?: MediaLibrary.Album | MediaLibrary.AlbumRef } = {};
      if (albumId !== 'all-photos') {
        const albumObj = await this.getCachedAlbum(albumId);
        if (albumObj) {
          albumQuery = { album: albumObj };
        } else {
          // Fallback: try using the ID as AlbumRef
          logger.warn(`Album ${albumId} not found in cache, using ID as fallback`);
          albumQuery = { album: albumId as unknown as MediaLibrary.AlbumRef };
        }
      }
      let undecidedAssets: MediaLibrary.Asset[] = [];
      let after: string | undefined;
      let hasNextPage = true;
      const MAX_SCAN = 2000;
      let totalScanned = 0;

      while (undecidedAssets.length < offset + limit && hasNextPage && totalScanned < MAX_SCAN) {
        const page = await MediaLibrary.getAssetsAsync({
          ...albumQuery,
          first: 100,
          after,
          sortBy: [MediaLibrary.SortBy.creationTime, false], // newest first
          mediaType: MediaLibrary.MediaType.photo,
        });

        // Filter missing IDs and already decided
        const batchUndecided = page.assets.filter((asset) => {
          const assetId = (asset as unknown as { id?: string }).id;
          return !!assetId && !decidedMlIds.has(assetId);
        });
        undecidedAssets = undecidedAssets.concat(batchUndecided);
        totalScanned += page.assets.length;
        hasNextPage = page.hasNextPage;
        after = page.endCursor;

        // Early exit if hit rate is too low
        if (totalScanned > 500 && undecidedAssets.length / totalScanned < 0.05) {
          logger.warn('Hit rate too low, stopping scan early');
          break;
        }
      }

      return {
        assets: undecidedAssets.slice(offset, offset + limit),
        hasMore: undecidedAssets.length > offset + limit || hasNextPage,
        totalUndecided: undecidedAssets.length,
      };
    } catch (error) {
      logger.error('Failed to get undecided assets for album:', error as Error);
      throw error;
    }
  }

  private static determineAlbumType(albumTitle: string): AlbumType {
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
    ];

    if (albumTitle === 'All Photos') return 'all';
    if (smartAlbumTitles.includes(albumTitle)) return 'smart';
    return 'user';
  }

  /**
   * Removes asset decision from all albums (used for undo)
   */
  static async removeAssetDecision(assetIdOrMlId: string): Promise<void> {
    try {
      const db = await getDatabase();

      // Resolve DB id and ML id
      const idPair = await getAssetIdPairByAnyId(assetIdOrMlId);
      const dbAssetId = idPair?.dbId ?? assetIdOrMlId;
      const mlAssetId = idPair?.mlId ?? assetIdOrMlId;

      // Get all albums that had a decision for this asset
      const affectedAlbums = await db.getAllAsync<{ album_id: string }>(
        'SELECT DISTINCT album_id FROM asset_decisions WHERE asset_id = ?',
        [dbAssetId]
      );

      // Remove all decisions for this asset
      await db.runAsync('DELETE FROM asset_decisions WHERE asset_id = ?', [dbAssetId]);

      // Clear the cached album memberships for this asset (expects DB id)
      await AlbumMembershipService.clearAssetCache(dbAssetId);

      // Also ensure asset removed from any precomputed undecided lists
      for (const row of affectedAlbums) {
        const { AlbumSessionService } = await import('./albumSessionService');
        await AlbumSessionService.removeFromUndecidedList(mlAssetId, row.album_id);
      }

      // Update progress for all affected albums
      const albumIds = affectedAlbums.map((a) => a.album_id);
      if (albumIds.length > 0) {
        await this.batchUpdateAlbumProgress(albumIds);
      }

      logger.info(`Removed decisions for asset ${dbAssetId} from ${albumIds.length} albums`);
    } catch (error) {
      logger.error('Failed to remove asset decision:', error as Error);
    }
  }

  /**
   * Batch update progress for multiple albums at once
   */
  static async batchUpdateAlbumProgress(albumIds: string[]): Promise<void> {
    try {
      const db = await getDatabase();
      const now = Date.now();

      for (const albumId of albumIds) {
        // Get album info
        let albumTitle: string;
        let albumType: AlbumType;
        let totalAssets: number;

        if (albumId === 'all-photos') {
          albumTitle = 'All Photos';
          albumType = 'all';
          totalAssets = await this.getTotalAssetsCount();
        } else if (albumId === 'favourites_album') {
          // Handle app-scoped favourites
          const { AppAlbumService } = await import('./AppAlbumService');
          const appAlbum = await AppAlbumService.getAlbum(albumId);
          if (!appAlbum) continue;
          albumTitle = appAlbum.title;
          albumType = 'smart';
          totalAssets = await AppAlbumService.countAssets(albumId);
        } else {
          // MediaLibrary album - use cache
          const album = await this.getCachedAlbum(albumId);
          if (!album) {
            logger.warn(`Could not fetch album ${albumId} for progress update`);
            continue;
          }
          albumTitle = album.title;
          albumType = this.determineAlbumType(album.title);
          totalAssets = album.assetCount || 0;
        }

        // Get current decided count for this album
        const decidedCount = await db.getFirstAsync<{ count: number }>(
          'SELECT COUNT(*) as count FROM asset_decisions WHERE album_id = ?',
          [albumId]
        );

        // Get last decided asset info
        const lastDecided = await db.getFirstAsync<{
          asset_id: string;
          decided_at: number;
        }>(
          'SELECT asset_id, decided_at FROM asset_decisions WHERE album_id = ? ORDER BY decided_at DESC LIMIT 1',
          [albumId]
        );

        // Update album progress
        await db.runAsync(
          `INSERT OR REPLACE INTO album_progress 
           (album_id, album_title, album_type, total_assets, decided_assets, last_decided_asset_id, last_decided_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            albumId,
            albumTitle,
            albumType,
            totalAssets,
            decidedCount?.count || 0,
            lastDecided?.asset_id || null,
            lastDecided?.decided_at || null,
            now,
          ]
        );
      }
    } catch (error) {
      logger.error('Failed to batch update album progress:', error as Error);
    }
  }
}
