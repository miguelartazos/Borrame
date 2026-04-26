import { getDatabase } from '../../db/migrate';
import { logger } from '../../lib/logger';

/**
 * Time window that defines a "burst": consecutive photos sharing dimensions
 * whose `created_at` deltas fall within this many milliseconds. Exported so
 * the compare-screen burst grouper (`features/compare/burstGroups.ts`) can
 * use the same threshold and keep "marked as burst" and "actually grouped
 * as a burst" semantically aligned.
 */
export const BURST_WINDOW_MS = 2000;

export interface BurstDetectionSummary {
  marked: number;
}

// Marks every photo that shares both its dimensions and a tight timestamp
// window (default 2 s) with at least one other photo. Videos are excluded —
// MediaLibrary already surfaces them separately. Runs as a single SQL pass,
// so callers can await it without pause/resume orchestration.
export async function detectBursts(
  options: { windowMs?: number } = {}
): Promise<BurstDetectionSummary> {
  const windowMs = options.windowMs ?? BURST_WINDOW_MS;
  const db = await getDatabase();
  try {
    const result = await db.runAsync(
      `UPDATE assets
       SET is_burst = 1
       WHERE id IN (
         SELECT DISTINCT a.id FROM assets a
         INNER JOIN assets b
           ON a.id != b.id
          AND a.width IS NOT NULL AND a.height IS NOT NULL
          AND a.width = b.width
          AND a.height = b.height
          AND ABS(a.created_at - b.created_at) <= ?
          AND (a.is_video IS NULL OR a.is_video = 0)
          AND (b.is_video IS NULL OR b.is_video = 0)
       )
       AND (is_burst IS NULL OR is_burst = 0)`,
      [windowMs]
    );
    return { marked: result.changes ?? 0 };
  } catch (error) {
    logger.warn('detectBursts failed', error);
    return { marked: 0 };
  }
}
