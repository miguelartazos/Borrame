import { File } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { AppState, InteractionManager } from 'react-native';
import type { AppStateStatus } from 'react-native';
import { getAssetsMissingSize, updateAssetSizes } from '../../db/helpers';
import { logger } from '../../lib/logger';

const DEFAULT_BATCH_SIZE = 50;

export interface SizeBackfillControl {
  cancel(): void;
  pause(): void;
  resume(): void;
  readonly done: Promise<SizeBackfillSummary>;
}

export interface SizeBackfillSummary {
  updated: number;
  skipped: number;
  cancelled: boolean;
}

type InternalState = {
  cancelled: boolean;
  paused: boolean;
  pauseWaiters: Array<() => void>;
};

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

async function resolveLocalUri(
  row: { id: string; ml_id: string | null; uri: string }
): Promise<string | null> {
  // MediaLibrary IDs resolve to a readable localUri; the `ph://` form that
  // MediaLibrary hands out on iOS is not acceptable to expo-file-system.
  if (row.ml_id) {
    try {
      const info = await MediaLibrary.getAssetInfoAsync(row.ml_id);
      const localUri = (info as { localUri?: string }).localUri;
      if (localUri) return localUri;
    } catch (error) {
      logger.debug('getAssetInfoAsync failed, falling back to uri', error);
    }
  }
  // Fallback for rows indexed from file:// sources or limited-access snapshots.
  return row.uri.startsWith('file://') ? row.uri : null;
}

function fileSize(localUri: string): number | null {
  try {
    const size = new File(localUri).size;
    return typeof size === 'number' && size > 0 ? size : null;
  } catch (error) {
    logger.debug('File().size failed', { localUri, error });
    return null;
  }
}

async function processBatch(
  rows: Array<{ id: string; ml_id: string | null; uri: string }>,
  state: InternalState
): Promise<{ updated: number; skipped: number }> {
  const updates: Array<{ id: string; size_bytes: number }> = [];
  let skipped = 0;
  for (const row of rows) {
    if (state.cancelled) break;
    await waitWhilePaused(state);

    const localUri = await resolveLocalUri(row);
    if (!localUri) {
      skipped++;
      continue;
    }
    const size = fileSize(localUri);
    if (size === null) {
      skipped++;
      continue;
    }
    updates.push({ id: row.id, size_bytes: size });
  }
  if (updates.length > 0) {
    await updateAssetSizes(updates);
  }
  return { updated: updates.length, skipped };
}

export function startSizeBackfill(
  options: { batchSize?: number } = {}
): SizeBackfillControl {
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const state: InternalState = {
    cancelled: false,
    paused: false,
    pauseWaiters: [],
  };

  const appStateSub = AppState.addEventListener(
    'change',
    (next: AppStateStatus) => {
      if (next === 'active') {
        state.paused = false;
        resolvePauseWaiters(state);
      } else if (next === 'background' || next === 'inactive') {
        state.paused = true;
      }
    }
  );

  const done = (async (): Promise<SizeBackfillSummary> => {
    let updated = 0;
    let skipped = 0;
    try {
      while (!state.cancelled) {
        await waitWhilePaused(state);
        const rows = await getAssetsMissingSize(batchSize);
        if (rows.length === 0) break;
        const result = await processBatch(rows, state);
        updated += result.updated;
        skipped += result.skipped;
        if (result.updated === 0 && result.skipped === rows.length) {
          // Nothing in this batch could be sized — stop to avoid looping on
          // the same rows forever.
          break;
        }
        await new Promise<void>((resolve) =>
          InteractionManager.runAfterInteractions(() => resolve())
        );
      }
    } finally {
      appStateSub.remove();
      resolvePauseWaiters(state);
    }
    return { updated, skipped, cancelled: state.cancelled };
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
