import * as MediaLibrary from 'expo-media-library';
import { getDatabase } from '../db/migrate';
import { logger } from '../lib/logger';

export class AlbumSessionService {
  private static initInProgress = new Set<string>();
  static async initializeAlbumSession(
    albumId: string,
    onProgress?: (scanned: number, total: number) => void
  ): Promise<{ undecidedCount: number; totalCount: number }> {
    try {
      const db = await getDatabase();
      const now = Date.now();

      // Check if we have a recent session (within 5 minutes)
      const recentSession = await db.getFirstAsync<{ created_at: number; count: number }>(
        `SELECT created_at, COUNT(*) as count FROM undecided_assets 
         WHERE album_id = ? AND created_at > ? 
         GROUP BY created_at ORDER BY created_at DESC LIMIT 1`,
        [albumId, now - 5 * 60 * 1000]
      );

      if (recentSession && recentSession.count > 0) {
        logger.info(`Using recent session for album ${albumId}`);
        const totalResult = await db.getFirstAsync<{ count: number }>(
          'SELECT COUNT(DISTINCT asset_id) as count FROM undecided_assets WHERE album_id = ?',
          [albumId]
        );
        return { undecidedCount: recentSession.count, totalCount: totalResult?.count || 0 };
      }

      // Prevent concurrent initializations for the same album (avoids nested transactions)
      if (AlbumSessionService.initInProgress.has(albumId)) {
        logger.warn(`Concurrent initialization detected for album ${albumId}, skipping`);
        // Return empty to avoid blocking - caller can retry if needed
        return { undecidedCount: 0, totalCount: 0 };
      }

      AlbumSessionService.initInProgress.add(albumId);

      // Fetch album object BEFORE transaction to avoid blocking
      let albumQuery: { album?: MediaLibrary.Album | MediaLibrary.AlbumRef } = {};
      if (albumId !== 'all-photos') {
        try {
          const albumObj = await MediaLibrary.getAlbumAsync(albumId);
          if (albumObj) {
            albumQuery = { album: albumObj };
          } else {
            logger.warn(`Album ${albumId} not found`);
            return { undecidedCount: 0, totalCount: 0 };
          }
        } catch (error) {
          logger.warn(
            `Failed to fetch album ${albumId}, cannot initialize session`,
            error as Error
          );
          return { undecidedCount: 0, totalCount: 0 };
        }
      }

      // Start a transaction to ensure atomicity
      await db.runAsync('BEGIN TRANSACTION');
      try {
        // Clear old undecided list for this album
        await db.runAsync('DELETE FROM undecided_assets WHERE album_id = ?', [albumId]);

        // Get already decided assets as MediaLibrary ids to compare with MediaLibrary pages
        const decidedMlRows = await db.getAllAsync<{ ml_id: string | null }>(
          `SELECT a.ml_id FROM asset_decisions d 
           INNER JOIN assets a ON a.id = d.asset_id
           WHERE d.album_id = ?`,
          [albumId]
        );
        const decidedMlIds = new Set(
          decidedMlRows.map((r) => (r.ml_id ? String(r.ml_id) : '')).filter((v) => v)
        );
        let position = 0;
        let after: string | undefined;
        let hasNextPage = true;
        let totalScanned = 0;
        let undecidedCount = 0;
        let skippedMissingId = 0;
        const seenAssetIds = new Set<string>();
        const batchInserts: Array<[string, string, number, string, number]> = [];

        while (hasNextPage) {
          const page = await MediaLibrary.getAssetsAsync({
            ...albumQuery,
            first: 500,
            after,
            sortBy: MediaLibrary.SortBy.creationTime,
            mediaType: MediaLibrary.MediaType.photo,
          });

          for (const asset of page.assets) {
            // Guard against assets that may lack stable IDs or URIs
            const id = (asset as unknown as { id?: string }).id;
            const uri = asset.uri;
            if (!id || typeof id !== 'string' || id.trim() === '' || !uri) {
              skippedMissingId++;
              continue;
            }
            if (decidedMlIds.has(id) || seenAssetIds.has(id)) {
              continue;
            }

            // Track as seen to avoid duplicates within this session
            seenAssetIds.add(id);
            if (!decidedMlIds.has(id)) {
              batchInserts.push([id, albumId, position++, uri, now]);
              undecidedCount++;
            }
          }

          totalScanned += page.assets.length;
          hasNextPage = page.hasNextPage;
          after = page.endCursor;

          // Report progress
          if (onProgress) {
            onProgress(totalScanned, page.totalCount || totalScanned);
          }

          // Batch insert every 1000 items
          if (batchInserts.length >= 1000) {
            const valid = batchInserts.filter((row) => row[0] && row[3]);
            if (valid.length > 0) {
              const beforeCount = await db.getFirstAsync<{ count: number }>(
                'SELECT COUNT(*) as count FROM undecided_assets WHERE album_id = ?',
                [albumId]
              );

              await db.runAsync(
                `INSERT OR IGNORE INTO undecided_assets (asset_id, album_id, position, uri, created_at) VALUES ${valid
                  .map(() => '(?, ?, ?, ?, ?)')
                  .join(', ')}`,
                valid.flat()
              );

              const afterCount = await db.getFirstAsync<{ count: number }>(
                'SELECT COUNT(*) as count FROM undecided_assets WHERE album_id = ?',
                [albumId]
              );

              const duplicates =
                valid.length - ((afterCount?.count || 0) - (beforeCount?.count || 0));
              if (duplicates > 0) {
                logger.debug(
                  `Ignored ${duplicates} duplicate assets during batch insert for album ${albumId}`
                );
              }
            }
            batchInserts.length = 0;
          }
        }

        // Insert remaining items
        if (batchInserts.length > 0) {
          const valid = batchInserts.filter((row) => row[0] && row[3]);
          if (valid.length > 0) {
            const beforeCount = await db.getFirstAsync<{ count: number }>(
              'SELECT COUNT(*) as count FROM undecided_assets WHERE album_id = ?',
              [albumId]
            );

            await db.runAsync(
              `INSERT OR IGNORE INTO undecided_assets (asset_id, album_id, position, uri, created_at) VALUES ${valid
                .map(() => '(?, ?, ?, ?, ?)')
                .join(', ')}`,
              valid.flat()
            );

            const afterCount = await db.getFirstAsync<{ count: number }>(
              'SELECT COUNT(*) as count FROM undecided_assets WHERE album_id = ?',
              [albumId]
            );

            const duplicates =
              valid.length - ((afterCount?.count || 0) - (beforeCount?.count || 0));
            if (duplicates > 0) {
              logger.debug(
                `Ignored ${duplicates} duplicate assets in final batch for album ${albumId}`
              );
            }
          }
        }

        // Commit the transaction
        await db.runAsync('COMMIT');

        logger.info(
          `Album session initialized for ${albumId}: ${undecidedCount} undecided out of ${totalScanned} (skipped ${skippedMissingId} without id)`
        );
        return { undecidedCount, totalCount: totalScanned };
      } catch (innerError) {
        try {
          await db.runAsync('ROLLBACK');
        } catch {
          // Ignore rollback errors
        }
        throw innerError;
      }
    } catch (error) {
      logger.error('Failed to initialize album session:', error as Error);
      throw error;
    } finally {
      AlbumSessionService.initInProgress.delete(albumId);
    }
  }

  static async getUndecidedAssetsFromSession(
    albumId: string,
    limit: number = 100,
    offset: number = 0
  ): Promise<{ assets: MediaLibrary.Asset[]; hasMore: boolean; totalUndecided: number }> {
    try {
      const db = await getDatabase();

      // Get undecided assets from pre-computed list
      const undecidedList = await db.getAllAsync<{ asset_id: string; uri: string }>(
        `SELECT asset_id, uri FROM undecided_assets 
         WHERE album_id = ? 
         ORDER BY position 
         LIMIT ? OFFSET ?`,
        [albumId, limit, offset]
      );

      if (undecidedList.length === 0) {
        return { assets: [], hasMore: false, totalUndecided: 0 };
      }

      // Fetch full asset info for the undecided assets
      const assets: MediaLibrary.Asset[] = [];
      for (const item of undecidedList) {
        try {
          const assetInfo = await MediaLibrary.getAssetInfoAsync(
            item.asset_id as unknown as MediaLibrary.AssetRef
          );
          assets.push(assetInfo as MediaLibrary.Asset);
        } catch (error) {
          // Asset might have been deleted, remove from list
          logger.warn(`Failed to fetch asset ${item.asset_id}, removing from list:`, error);
          await db.runAsync('DELETE FROM undecided_assets WHERE asset_id = ? AND album_id = ?', [
            item.asset_id,
            albumId,
          ]);
        }
      }

      // Get total count
      const totalResult = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM undecided_assets WHERE album_id = ?',
        [albumId]
      );

      return {
        assets,
        hasMore: undecidedList.length === limit,
        totalUndecided: totalResult?.count || 0,
      };
    } catch (error) {
      logger.error('Failed to get undecided assets from session:', error as Error);
      throw error;
    }
  }

  static async removeFromUndecidedList(assetId: string, albumId: string): Promise<void> {
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM undecided_assets WHERE asset_id = ? AND album_id = ?', [
        assetId,
        albumId,
      ]);
    } catch (error) {
      logger.error('Failed to remove from undecided list:', error as Error);
    }
  }

  static async clearAlbumSession(albumId: string): Promise<void> {
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM undecided_assets WHERE album_id = ?', [albumId]);
      logger.info(`Cleared session for album ${albumId}`);
    } catch (error) {
      logger.error('Failed to clear album session:', error as Error);
    }
  }

  static async hasRecentSession(albumId: string, maxAgeMinutes: number = 5): Promise<boolean> {
    try {
      const db = await getDatabase();
      const cutoff = Date.now() - maxAgeMinutes * 60 * 1000;

      const result = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM undecided_assets WHERE album_id = ? AND created_at > ?',
        [albumId, cutoff]
      );

      return (result?.count || 0) > 0;
    } catch (error) {
      logger.error('Failed to check session:', error as Error);
      return false;
    }
  }
}
