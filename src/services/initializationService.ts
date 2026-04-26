import { migrate } from '../db/migrate';
import { runInitialIndex } from '../features/indexer/indexer';
import { indexAllAlbumMemberships } from '../features/indexer/albumMembershipIndexer';
import { AlbumSessionService } from './albumSessionService';
import { AlbumService } from './albumService';
import { logger } from '../lib/logger';
import { usePermissions } from '../store/usePermissions';

export interface InitializationProgress {
  step: string;
  progress: number;
  total: number;
  subProgress?: number;
  subTotal?: number;
}

interface InitializationControl {
  cancel: () => void;
}

const MAX_INIT_TIMEOUT = 30000; // 30 seconds max
const CHUNK_SIZE = 100; // Process photos in chunks for large libraries

/**
 * Initialize the app with all necessary data loading
 * This runs once when user taps Continue on welcome screen
 */
export async function initializeApp(
  onProgress?: (progress: InitializationProgress) => void
): Promise<InitializationControl> {
  let cancelled = false;
  let timeoutId: ReturnType<typeof setTimeout>;

  const control: InitializationControl = {
    cancel: () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    },
  };

  const checkCancelled = () => {
    if (cancelled) {
      throw new Error('Initialization cancelled');
    }
  };

  // Setup timeout
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      cancelled = true;
      reject(new Error('Initialization timeout'));
    }, MAX_INIT_TIMEOUT);
  });

  const initPromise = async () => {
    try {
      // Check permissions before starting
      const status = usePermissions.getState().status;
      if (status !== 'granted' && status !== 'limited') {
        throw new Error('Permissions not granted');
      }

      // Step 1: Database migration
      checkCancelled();
      onProgress?.({ step: 'database', progress: 0, total: 5 });
      await migrate();

      // Step 2 & 3: Parallelize photo and album indexing
      checkCancelled();
      onProgress?.({ step: 'indexing', progress: 1, total: 5 });

      const [photoResult, albumResult] = await Promise.allSettled([
        runInitialIndex(),
        indexAllAlbumMemberships({ pageSize: CHUNK_SIZE }),
      ]);

      // Log any failures but continue
      if (photoResult.status === 'rejected') {
        logger.warn('Photo indexing failed:', photoResult.reason);
      }
      if (albumResult.status === 'rejected') {
        logger.warn('Album indexing failed:', albumResult.reason);
      }

      // Step 4: Pre-warm top albums (parallelized)
      checkCancelled();
      onProgress?.({ step: 'preparing', progress: 3, total: 5 });
      await preloadTopAlbumsParallel();

      // Step 5: Clear caches and finalize
      checkCancelled();
      onProgress?.({ step: 'finalizing', progress: 4, total: 5 });
      AlbumService.clearAlbumCache();

      onProgress?.({ step: 'complete', progress: 5, total: 5 });
      logger.info('App initialization complete');
    } catch (error) {
      if (!cancelled) {
        logger.error('App initialization failed:', error as Error);
      }
      throw error;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };

  // Race between initialization and timeout
  Promise.race([initPromise(), timeoutPromise]).catch((error) => {
    logger.error('Initialization error:', error);
  });

  return control;
}

/**
 * Pre-load the most commonly used albums so they open instantly (parallelized)
 */
async function preloadTopAlbumsParallel(): Promise<void> {
  try {
    const priorityAlbums = ['all-photos', 'Screenshots', 'Selfies'];

    const albums = await AlbumService.fetchAlbums();
    const albumPromises: Promise<void>[] = [];

    for (const albumTitle of priorityAlbums) {
      let albumId: string | null = null;

      if (albumTitle === 'all-photos') {
        albumId = 'all-photos';
      } else {
        const album = albums.find((a) => a.title.toLowerCase() === albumTitle.toLowerCase());
        if (album) {
          albumId = album.id;
        }
      }

      if (albumId) {
        const promise = AlbumSessionService.initializeAlbumSession(albumId)
          .then(() => logger.info(`Pre-loaded album: ${albumTitle}`))
          .catch((error) => logger.debug(`Failed to preload album ${albumTitle}:`, error));
        albumPromises.push(promise);
      }
    }

    await Promise.allSettled(albumPromises);
    logger.info('Album pre-loading complete');
  } catch (error) {
    logger.warn('Album pre-loading failed:', error as Error);
  }
}

/**
 * Check if app has been initialized
 */
export async function isAppInitialized(): Promise<boolean> {
  try {
    // Check if we have indexed photos as a proxy for initialization
    const { getDatabase } = await import('../db/migrate');
    const db = await getDatabase();
    const result = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM assets'
    );
    return (result?.count || 0) > 0;
  } catch {
    return false;
  }
}
