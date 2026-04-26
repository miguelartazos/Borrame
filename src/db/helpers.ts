import { getDatabase } from './migrate';
import type { Asset, Intent } from './schema';
import { logger } from '../lib/logger';

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

export async function insertAssets(assets: Omit<Asset, 'id'>[]): Promise<void> {
  if (assets.length === 0) return;

  const db = await getDatabase();

  // Wrap in transaction for rollback safety
  await db.runAsync('BEGIN TRANSACTION');

  try {
    const placeholders = assets
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .join(', ');
    const values = assets.flatMap((asset) => [
      generateId(),
      (asset as any).ml_id ?? null,
      asset.uri,
      asset.filename,
      asset.size_bytes,
      asset.width,
      asset.height,
      asset.created_at,
      asset.is_screenshot,
      asset.is_blurry ?? 0,
      asset.is_burst ?? 0,
      asset.is_whatsapp ?? 0,
      asset.is_video ?? 0,
      asset.duration_ms ?? null,
      asset.mime_type ?? null,
      asset.content_hash ?? null,
    ]);

    const sql = `
      INSERT OR IGNORE INTO assets (
        id, ml_id, uri, filename, size_bytes, width, height, created_at, is_screenshot,
        is_blurry, is_burst, is_whatsapp, is_video, duration_ms, mime_type, content_hash
      )
      VALUES ${placeholders}
    `;

    await db.runAsync(sql, values);
    await db.runAsync('COMMIT');
  } catch (error) {
    await db.runAsync('ROLLBACK');
    logger.error('Failed to insert assets batch', error);
    throw error;
  }
}

export async function upsertAsset(asset: Omit<Asset, 'id'>, id?: string): Promise<string> {
  const db = await getDatabase();
  const assetId = id || generateId();

  await db.runAsync(
    `INSERT OR REPLACE INTO assets (
       id, ml_id, uri, filename, size_bytes, width, height, created_at, is_screenshot,
       is_blurry, is_burst, is_whatsapp, is_video, duration_ms, mime_type, content_hash
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      assetId,
      (asset as any).ml_id ?? null,
      asset.uri,
      asset.filename,
      asset.size_bytes,
      asset.width,
      asset.height,
      asset.created_at,
      asset.is_screenshot,
      asset.is_blurry ?? 0,
      asset.is_burst ?? 0,
      asset.is_whatsapp ?? 0,
      asset.is_video ?? 0,
      asset.duration_ms ?? null,
      asset.mime_type ?? null,
      asset.content_hash ?? null,
    ]
  );

  return assetId;
}

export async function backfillMlIds(
  rows: Array<{ uri: string; ml_id?: string | null }>
): Promise<void> {
  if (!rows.length) return;
  const db = await getDatabase();
  // Use transaction for batch update
  await db.runAsync('BEGIN TRANSACTION');
  try {
    for (const row of rows) {
      if (row.ml_id) {
        await db.runAsync(
          `UPDATE assets SET ml_id = ? WHERE uri = ? AND (ml_id IS NULL OR ml_id = '')`,
          [row.ml_id, row.uri]
        );
      }
    }
    await db.runAsync('COMMIT');
  } catch (error) {
    await db.runAsync('ROLLBACK');
    logger.error('Failed to backfill ml_id values', error);
    throw error;
  }
}

export async function updateAssetSizes(
  updates: Array<{ id: string; size_bytes: number }>
): Promise<void> {
  if (updates.length === 0) return;
  const db = await getDatabase();
  await db.runAsync('BEGIN TRANSACTION');
  try {
    for (const { id, size_bytes } of updates) {
      await db.runAsync('UPDATE assets SET size_bytes = ? WHERE id = ?', [size_bytes, id]);
    }
    await db.runAsync('COMMIT');
  } catch (error) {
    await db.runAsync('ROLLBACK');
    logger.error('Failed to update asset sizes batch', error);
    throw error;
  }
}

export interface BlurScanUpdate {
  id: string;
  blur_score: number;
  is_blurry: 0 | 1;
}

export async function updateBlurScores(
  updates: BlurScanUpdate[],
  scannedAt: number = Date.now()
): Promise<void> {
  if (updates.length === 0) return;
  const db = await getDatabase();
  await db.runAsync('BEGIN TRANSACTION');
  try {
    for (const { id, blur_score, is_blurry } of updates) {
      await db.runAsync(
        'UPDATE assets SET blur_score = ?, blur_scanned_at = ?, is_blurry = ? WHERE id = ?',
        [blur_score, scannedAt, is_blurry, id]
      );
    }
    await db.runAsync('COMMIT');
  } catch (error) {
    await db.runAsync('ROLLBACK');
    logger.error('Failed to update blur scores batch', error);
    throw error;
  }
}

export async function getAssetsMissingBlurScan(
  limit: number
): Promise<Array<{ id: string; ml_id: string | null; uri: string }>> {
  const db = await getDatabase();
  return db.getAllAsync<{ id: string; ml_id: string | null; uri: string }>(
    `SELECT id, ml_id, uri FROM assets
     WHERE blur_scanned_at IS NULL AND (is_video IS NULL OR is_video = 0)
     ORDER BY created_at DESC
     LIMIT ?`,
    [limit]
  );
}

export interface PhashUpdate {
  id: string;
  phash: string;
}

export async function updatePhashes(
  updates: PhashUpdate[],
  scannedAt: number = Date.now()
): Promise<void> {
  if (updates.length === 0) return;
  const db = await getDatabase();
  await db.runAsync('BEGIN TRANSACTION');
  try {
    for (const { id, phash } of updates) {
      await db.runAsync('UPDATE assets SET phash = ?, phash_scanned_at = ? WHERE id = ?', [
        phash,
        scannedAt,
        id,
      ]);
    }
    await db.runAsync('COMMIT');
  } catch (error) {
    await db.runAsync('ROLLBACK');
    logger.error('Failed to update perceptual hashes batch', error);
    throw error;
  }
}

export async function getAssetsMissingPhash(
  limit: number
): Promise<Array<{ id: string; ml_id: string | null; uri: string }>> {
  const db = await getDatabase();
  return db.getAllAsync<{ id: string; ml_id: string | null; uri: string }>(
    `SELECT id, ml_id, uri FROM assets
     WHERE phash_scanned_at IS NULL AND (is_video IS NULL OR is_video = 0)
     ORDER BY created_at DESC
     LIMIT ?`,
    [limit]
  );
}

export async function getAllPhashesOrderedByCreated(): Promise<
  Array<{ id: string; phash: string }>
> {
  const db = await getDatabase();
  return db.getAllAsync<{ id: string; phash: string }>(
    `SELECT id, phash FROM assets
     WHERE phash IS NOT NULL
     ORDER BY created_at ASC`
  );
}

export async function countAssetsWithPhash(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM assets WHERE phash IS NOT NULL'
  );
  return row?.count ?? 0;
}

export async function getAssetsMissingSize(
  limit: number
): Promise<Array<{ id: string; ml_id: string | null; uri: string }>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    ml_id: string | null;
    uri: string;
  }>(
    `SELECT id, ml_id, uri FROM assets
     WHERE size_bytes IS NULL
     ORDER BY created_at DESC
     LIMIT ?`,
    [limit]
  );
  return rows;
}

export async function addIntent(assetId: string, action: 'keep' | 'delete'): Promise<void> {
  try {
    const db = await getDatabase();
    const intentId = `intent_${generateId()}`;
    const createdAt = Date.now();

    await db.runAsync(
      `INSERT OR REPLACE INTO intents (id, asset_id, action, created_at)
       VALUES (?, ?, ?, ?)`,
      [intentId, assetId, action, createdAt]
    );

    logger.debug(`Added intent: ${assetId} -> ${action}`);
  } catch (error) {
    logger.error('Failed to add intent', error);
    throw error;
  }
}

export async function removeIntent(assetId: string): Promise<void> {
  try {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM intents WHERE asset_id = ?', [assetId]);
    logger.debug(`Removed intent for: ${assetId}`);
  } catch (error) {
    logger.error('Failed to remove intent', error);
    throw error;
  }
}

export async function listIntents(action?: 'keep' | 'delete'): Promise<Intent[]> {
  const db = await getDatabase();

  const sql = action
    ? 'SELECT * FROM intents WHERE action = ? ORDER BY created_at DESC'
    : 'SELECT * FROM intents ORDER BY created_at DESC';

  const params = action ? [action] : [];
  const result = await db.getAllAsync<Intent>(sql, params);

  return result;
}

export async function listPendingDelete(): Promise<Array<Asset & { intent_id: string }>> {
  const db = await getDatabase();

  const sql = `
    SELECT 
      a.*,
      i.id as intent_id
    FROM assets a
    INNER JOIN intents i ON a.id = i.asset_id
    WHERE i.action = 'delete'
    ORDER BY i.created_at DESC
  `;

  const result = await db.getAllAsync<Asset & { intent_id: string }>(sql);
  return result;
}

export async function getSpaceEstimateForPending(): Promise<{ count: number; bytes: number }> {
  const db = await getDatabase();

  const sql = `
    SELECT 
      COUNT(*) as count,
      COALESCE(SUM(a.size_bytes), 0) as bytes
    FROM assets a
    INNER JOIN intents i ON a.id = i.asset_id
    WHERE i.action = 'delete'
  `;

  const result = await db.getFirstAsync<{ count: number; bytes: number }>(sql);

  return result || { count: 0, bytes: 0 };
}

export async function getAssetsByIds(assetIds: string[]): Promise<Asset[]> {
  if (assetIds.length === 0) return [];

  const db = await getDatabase();
  const placeholders = assetIds.map(() => '?').join(', ');

  const sql = `SELECT * FROM assets WHERE id IN (${placeholders})`;
  const result = await db.getAllAsync<Asset>(sql, assetIds);

  return result;
}

/**
 * Resolves an asset by either its DB id or its MediaLibrary id (ml_id).
 * Returns both ids if found; otherwise null.
 */
export async function getAssetIdPairByAnyId(
  idOrMlId: string
): Promise<{ dbId: string; mlId: string | null } | null> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ id: string; ml_id: string | null }>(
      'SELECT id, ml_id FROM assets WHERE id = ? OR ml_id = ? LIMIT 1',
      [idOrMlId, idOrMlId]
    );
    if (!row) return null;
    return { dbId: row.id, mlId: row.ml_id ?? null };
  } catch (error) {
    logger.error('Failed to resolve asset id pair', error);
    return null;
  }
}

export async function getDbIdByMlId(mlId: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM assets WHERE ml_id = ? LIMIT 1',
    [mlId]
  );
  return row?.id ?? null;
}

export async function getMlIdByDbId(dbId: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ ml_id: string | null }>(
    'SELECT ml_id FROM assets WHERE id = ? LIMIT 1',
    [dbId]
  );
  return row?.ml_id ?? null;
}

/**
 * Batch-resolves DB asset ids for a list of MediaLibrary ids.
 * Returns a map of ml_id -> db id.
 */
export async function getDbIdsByMlIds(mlIds: string[]): Promise<Map<string, string>> {
  const mapping = new Map<string, string>();
  if (mlIds.length === 0) return mapping;
  const db = await getDatabase();
  const chunkSize = 500;
  for (let i = 0; i < mlIds.length; i += chunkSize) {
    const chunk = mlIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = await db.getAllAsync<{ id: string; ml_id: string }>(
      `SELECT id, ml_id FROM assets WHERE ml_id IN (${placeholders})`,
      chunk
    );
    for (const row of rows) {
      if (row.ml_id) mapping.set(String(row.ml_id), row.id);
    }
  }
  return mapping;
}

export async function getUnprocessedAssets(limit: number = 100): Promise<Asset[]> {
  const db = await getDatabase();

  const sql = `
    SELECT a.*
    FROM assets a
    LEFT JOIN intents i ON a.id = i.asset_id
    WHERE i.id IS NULL
    ORDER BY a.created_at DESC
    LIMIT ?
  `;

  const result = await db.getAllAsync<Asset>(sql, [limit]);
  return result;
}

export async function getAssetCount(): Promise<number> {
  const db = await getDatabase();

  const result = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM assets');

  return result?.count || 0;
}

export async function getLatestAssetTimestamp(): Promise<number> {
  const db = await getDatabase();
  const result = await db.getFirstAsync<{ max: number | null }>(
    'SELECT MAX(created_at) as max FROM assets'
  );
  return result?.max ?? 0;
}

export async function getProcessedCount(): Promise<{ kept: number; deleted: number }> {
  const db = await getDatabase();

  const result = await db.getAllAsync<{ action: string; count: number }>(
    `SELECT action, COUNT(*) as count 
     FROM intents 
     GROUP BY action`
  );

  const counts = { kept: 0, deleted: 0 };

  for (const row of result) {
    if (row.action === 'keep') counts.kept = row.count;
    if (row.action === 'delete') counts.deleted = row.count;
  }

  return counts;
}

// Compare-screen skip memory. A "group_id" is opaque to the helpers; callers
// build it as 'sim:<representativeId>' or 'dup:<content_hash>' so the same id
// space can hold both kinds without colliding.
export async function markGroupSkipped(groupId: string): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    'INSERT OR REPLACE INTO compare_skips (group_id, skipped_at) VALUES (?, ?)',
    [groupId, Date.now()]
  );
}

export async function getSkippedGroupIds(): Promise<Set<string>> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<{ group_id: string }>(
    'SELECT group_id FROM compare_skips'
  );
  return new Set(rows.map((r) => r.group_id));
}

// Drop skips older than ttlMs (default 24h). Called on bundle re-entry so the
// table never grows unbounded.
export async function pruneOldSkips(ttlMs: number = 24 * 60 * 60 * 1000): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM compare_skips WHERE skipped_at < ?', [Date.now() - ttlMs]);
}

// Wipe everything. Kept for the rare global reset (e.g., a "reset compare
// state" debug action). Day-to-day code should prefer `clearSkipsForBundle`
// so opening one bundle doesn't wipe another bundle's session memory.
export async function clearAllSkips(): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM compare_skips');
}

/**
 * Clears compare-skip rows whose `group_id` starts with the given prefix.
 * `prefix` MUST be the bare scheme tag — `'sim'`, `'dup'`, or `'burst'` —
 * never user input. We append `':%'` and use a parameterised LIKE.
 */
export async function clearSkipsForBundle(prefix: 'sim' | 'dup' | 'burst'): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM compare_skips WHERE group_id LIKE ?', [`${prefix}:%`]);
}

// Local favorites (app-scoped)
export async function addFavorite(assetId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('INSERT OR REPLACE INTO favorites (asset_id, created_at) VALUES (?, ?)', [
    assetId,
    Date.now(),
  ]);
}

export async function removeFavorite(assetId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM favorites WHERE asset_id = ?', [assetId]);
}

export async function isFavorite(assetId: string): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ asset_id: string }>(
    'SELECT asset_id FROM favorites WHERE asset_id = ?',
    [assetId]
  );
  return !!row;
}

export async function listFavorites(limit = 200, offset = 0): Promise<Asset[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Asset>(
    `SELECT a.*
     FROM favorites f
     INNER JOIN assets a ON a.id = f.asset_id
     ORDER BY f.created_at DESC
     LIMIT ? OFFSET ?`,
    [limit, offset]
  );
  return rows;
}
