import * as MediaLibrary from 'expo-media-library';
import { getDatabase } from '../../db/migrate';
import { logger } from '../../lib/logger';
import { getDbIdsByMlIds } from '../../db/helpers';

interface IndexerOptions {
  pageSize?: number;
}

export async function indexAllAlbumMemberships(options: IndexerOptions = {}): Promise<void> {
  const pageSize = options.pageSize ?? 100; // Smaller chunks for better responsiveness
  const db = await getDatabase();
  const start = Date.now();
  try {
    const [smartAlbums, userAlbums] = await Promise.all([
      MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true }),
      MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false }),
    ]);

    // Merge unique albums by id, skip maintenance ones
    const skip = new Set(['Recently Deleted', 'Hidden', 'Recently Added', 'Unable to Upload']);
    const all = new Map<string, MediaLibrary.Album>();
    for (const a of [...smartAlbums, ...userAlbums]) {
      if (!a || !a.id || skip.has(a.title) || !a.assetCount) continue;
      all.set(String(a.id), a);
    }

    for (const album of all.values()) {
      const albumId = String(album.id);
      const t0 = Date.now();
      let after: string | undefined;
      let hasNext = true;
      let processed = 0;

      await db.runAsync('BEGIN TRANSACTION');
      try {
        // Clear old memberships for assets we will insert for this album by deleting nothing; we insert OR IGNORE
        while (hasNext) {
          const page = await MediaLibrary.getAssetsAsync({
            album,
            first: pageSize,
            after,
            sortBy: MediaLibrary.SortBy.creationTime,
            mediaType: MediaLibrary.MediaType.photo,
          });

          const mlIds = page.assets
            .map((a) => (a as unknown as { id?: string }).id)
            .filter((v): v is string => !!v);

          if (mlIds.length > 0) {
            const mlToDb = await getDbIdsByMlIds(mlIds);
            const values: Array<string | number> = [];
            for (const mlId of mlIds) {
              const dbId = mlToDb.get(mlId);
              if (!dbId) continue;
              values.push(dbId, albumId, Date.now());
            }
            if (values.length > 0) {
              const rows = values.length / 3;
              const placeholders = new Array(rows).fill('(?, ?, ?)').join(',');
              await db.runAsync(
                `INSERT OR IGNORE INTO album_memberships (asset_id, album_id, added_at) VALUES ${placeholders}`,
                values
              );
            }
          }

          processed += page.assets.length;
          hasNext = page.hasNextPage;
          after = page.endCursor;

          // Yield to UI between pages
          await new Promise<void>((r) => setTimeout(r, 0));
        }
        await db.runAsync('COMMIT');
        logger.info(
          `Indexed memberships for album ${album.title} (${albumId}) in ${Date.now() - t0}ms, processed ${processed}`
        );
      } catch (e) {
        try {
          await db.runAsync('ROLLBACK');
        } catch {}
        logger.warn(`Failed membership indexing for album ${album.title}:`, e as Error);
      }
    }

    logger.info(`Album membership full index done in ${Date.now() - start}ms`);
  } catch (error) {
    logger.error('Album membership index failed:', error as Error);
  }
}

export async function indexAlbumsIncremental(
  changedAlbumIds: string[],
  options: IndexerOptions = {}
): Promise<void> {
  const pageSize = options.pageSize ?? 400;
  const db = await getDatabase();
  for (const albumId of changedAlbumIds) {
    try {
      const album = await MediaLibrary.getAlbumAsync(albumId);
      if (!album) continue;

      let after: string | undefined;
      let hasNext = true;
      await db.runAsync('BEGIN TRANSACTION');
      try {
        while (hasNext) {
          const page = await MediaLibrary.getAssetsAsync({
            album,
            first: pageSize,
            after,
            sortBy: MediaLibrary.SortBy.creationTime,
            mediaType: MediaLibrary.MediaType.photo,
          });

          const mlIds = page.assets
            .map((a) => (a as unknown as { id?: string }).id)
            .filter((v): v is string => !!v);
          const mlToDb = await getDbIdsByMlIds(mlIds);
          const values: Array<string | number> = [];
          for (const mlId of mlIds) {
            const dbId = mlToDb.get(mlId);
            if (!dbId) continue;
            values.push(dbId, albumId, Date.now());
          }
          if (values.length > 0) {
            const rows = values.length / 3;
            const placeholders = new Array(rows).fill('(?, ?, ?)').join(',');
            await db.runAsync(
              `INSERT OR IGNORE INTO album_memberships (asset_id, album_id, added_at) VALUES ${placeholders}`,
              values
            );
          }

          hasNext = page.hasNextPage;
          after = page.endCursor;
          await new Promise<void>((r) => setTimeout(r, 0));
        }
        await db.runAsync('COMMIT');
      } catch (e) {
        try {
          await db.runAsync('ROLLBACK');
        } catch {}
        logger.warn(`Incremental membership index failed for ${albumId}:`, e as Error);
      }
    } catch (e) {
      logger.warn(`Could not load album ${albumId} for incremental index`);
    }
  }
}
