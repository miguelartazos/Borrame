import { AppState, InteractionManager } from 'react-native';
import type { AppStateStatus } from 'react-native';
import * as MediaLibrary from 'expo-media-library';
import { logger } from '../../lib/logger';

/**
 * Background-scanner orchestration: pause/resume on AppState transitions,
 * cooperative cancellation, batch-by-batch DB read → per-asset compute →
 * batched DB write, with a yield to the UI thread between batches.
 *
 * Used by every "scan the whole library and persist a derived field" pass —
 * blur scoring, perceptual hashing, size backfill, etc. The hooks own the
 * SQL + per-asset math; this module owns the loop.
 */

export interface ScannerSummary {
  scored: number;
  skipped: number;
  cancelled: boolean;
}

export interface ScannerControl {
  cancel(): void;
  pause(): void;
  resume(): void;
  readonly done: Promise<ScannerSummary>;
}

export interface ScannerRow {
  id: string;
  ml_id: string | null;
  uri: string;
}

export interface ScannerHooks<TUpdate> {
  /** Display name used in debug logs (e.g. "blur scan", "phash scan"). */
  scopeName: string;
  /** SELECT the next batch of assets that still need processing. */
  fetchBatch(limit: number): Promise<ScannerRow[]>;
  /**
   * Compute the per-asset update record. Return `null` to skip this asset
   * (e.g. corrupted decode, unsupported format). Throws are caught and
   * counted as skipped — they don't abort the whole pass.
   */
  computeOne(row: ScannerRow, localUri: string): Promise<TUpdate | null>;
  /** Persist the batch's updates atomically. */
  flushBatch(updates: TUpdate[]): Promise<void>;
}

export interface ScannerOptions {
  batchSize?: number;
}

const DEFAULT_BATCH_SIZE = 50;

interface InternalState {
  cancelled: boolean;
  paused: boolean;
  pauseWaiters: Array<() => void>;
}

function waitWhilePaused(state: InternalState): Promise<void> {
  if (!state.paused) return Promise.resolve();
  return new Promise<void>((resolve) => {
    state.pauseWaiters.push(resolve);
  });
}

function resolvePauseWaiters(state: InternalState): void {
  const waiters = state.pauseWaiters;
  state.pauseWaiters = [];
  for (const w of waiters) w();
}

/**
 * Shared helper: resolve a row to a `file://` URI we can hand to
 * expo-image-manipulator. Falls back to the row's own URI when the asset
 * isn't backed by a MediaLibrary id.
 */
export async function resolveLocalUri(
  row: { ml_id: string | null; uri: string },
  scopeName: string
): Promise<string | null> {
  if (row.ml_id) {
    try {
      const info = await MediaLibrary.getAssetInfoAsync(row.ml_id);
      const localUri = (info as { localUri?: string }).localUri;
      if (localUri) return localUri;
    } catch (error) {
      logger.debug(`getAssetInfoAsync failed in ${scopeName}`, error);
    }
  }
  return row.uri.startsWith('file://') ? row.uri : null;
}

async function processBatch<TUpdate>(
  rows: ScannerRow[],
  state: InternalState,
  hooks: ScannerHooks<TUpdate>
): Promise<{ updates: TUpdate[]; skipped: number }> {
  const updates: TUpdate[] = [];
  let skipped = 0;
  for (const row of rows) {
    if (state.cancelled) break;
    await waitWhilePaused(state);

    const localUri = await resolveLocalUri(row, hooks.scopeName);
    if (!localUri) {
      skipped++;
      continue;
    }
    try {
      const update = await hooks.computeOne(row, localUri);
      if (update === null) {
        skipped++;
        continue;
      }
      updates.push(update);
    } catch (error) {
      logger.debug(`${hooks.scopeName} failed for asset`, { id: row.id, error });
      skipped++;
    }
  }
  return { updates, skipped };
}

export function startScanner<TUpdate>(
  hooks: ScannerHooks<TUpdate>,
  options: ScannerOptions = {}
): ScannerControl {
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const state: InternalState = {
    cancelled: false,
    paused: false,
    pauseWaiters: [],
  };

  const appStateSub = AppState.addEventListener('change', (next: AppStateStatus) => {
    if (next === 'active') {
      state.paused = false;
      resolvePauseWaiters(state);
    } else if (next === 'background' || next === 'inactive') {
      state.paused = true;
    }
  });

  const done = (async (): Promise<ScannerSummary> => {
    let scored = 0;
    let skipped = 0;
    try {
      while (!state.cancelled) {
        await waitWhilePaused(state);
        const rows = await hooks.fetchBatch(batchSize);
        if (rows.length === 0) break;

        const { updates, skipped: batchSkipped } = await processBatch(rows, state, hooks);
        if (updates.length > 0) {
          await hooks.flushBatch(updates);
          scored += updates.length;
        }
        skipped += batchSkipped;

        // A batch that produced no updates AND the row count equals the page
        // size means we're stuck on an unscorable cohort — break to avoid
        // looping forever without making progress.
        if (updates.length === 0 && rows.length === batchSize) break;

        await new Promise<void>((resolve) =>
          InteractionManager.runAfterInteractions(() => resolve())
        );
      }
    } finally {
      appStateSub.remove();
      resolvePauseWaiters(state);
    }
    return { scored, skipped, cancelled: state.cancelled };
  })();

  return {
    cancel(): void {
      state.cancelled = true;
      resolvePauseWaiters(state);
    },
    pause(): void {
      state.paused = true;
    },
    resume(): void {
      state.paused = false;
      resolvePauseWaiters(state);
    },
    done,
  };
}
