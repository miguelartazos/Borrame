/**
 * Owns the compare-screen session: a queue of `CompareGroup`s, a paginated
 * cursor (max 4 surviving members per page), and the commit/skip actions.
 *
 * Per-tile overlay state lives in `useGroupOverlays`, mounted by the screen
 * with `key={page.id}` so it resets cleanly between pages without setState
 * inside an effect.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addIntent, markGroupSkipped, pruneOldSkips } from '../../db/helpers';
import { db } from '../../db';
import { usePendingStore } from '../../store/usePendingStore';
import { logger } from '../../lib/logger';
import type { Asset } from '../../db/schema';
import {
  buildCompareGroups,
  loadGroupAssets,
  revalidateUndecided,
  type CompareBundleKey,
  type CompareGroup,
} from './groups';
import { compareTelemetry } from './telemetry';

const PAGE_SIZE = 4;

export interface CompareSessionPage {
  /** Stable id for React keying: `<groupId>#<pageIndex>`. */
  id: string;
  parentGroupId: string;
  parentGroupKind: CompareGroup['kind'];
  /** ≤ PAGE_SIZE surviving (no-intent) member ids, in original order. */
  memberIds: string[];
}

export interface UseCompareSessionOptions {
  bundleKey: CompareBundleKey;
}

export interface UseCompareSessionResult {
  isLoading: boolean;
  /** Current page to render. `null` once the queue is exhausted. */
  page: CompareSessionPage | null;
  /** Hydrated asset rows for the current page, in member order. */
  assets: readonly Asset[];
  totalGroups: number;
  /** 1-based ordinal of the current group within the queue. */
  currentOrdinal: number;
  /** Atomically writes a 'delete' intent per id, batches the pending counter, advances. */
  commit: (deleteIds: readonly string[]) => Promise<{ committed: number }>;
  /** Records the current group as skipped and advances past all its pages. */
  skip: () => Promise<void>;
  /** Re-runs the queue builder from scratch and resets the cursor. */
  refresh: () => Promise<void>;
}

interface Cursor {
  groupIndex: number;
  pageStart: number;
}

const EMPTY_ASSETS: readonly Asset[] = Object.freeze([]);
const INITIAL_CURSOR: Cursor = { groupIndex: 0, pageStart: 0 };

export function useCompareSession({
  bundleKey,
}: UseCompareSessionOptions): UseCompareSessionResult {
  const [isLoading, setLoading] = useState(true);
  const [queue, setQueue] = useState<readonly CompareGroup[]>([]);
  const [cursor, setCursor] = useState<Cursor>(INITIAL_CURSOR);
  const [page, setPage] = useState<CompareSessionPage | null>(null);
  const [assets, setAssets] = useState<readonly Asset[]>(EMPTY_ASSETS);

  // Bumped on every queue rebuild + page hydration to discard stale async work.
  const generationRef = useRef(0);

  const loadQueue = useCallback(async () => {
    const gen = ++generationRef.current;
    setLoading(true);
    try {
      await pruneOldSkips().catch(() => {});
      const next = await buildCompareGroups(bundleKey);
      if (gen !== generationRef.current) return;
      setQueue(next);
      setCursor(INITIAL_CURSOR);
      compareTelemetry.opened(bundleKey, next.length);
    } catch (error) {
      logger.error('Failed to build compare queue', error as Error);
      if (gen === generationRef.current) setQueue([]);
    } finally {
      if (gen === generationRef.current) setLoading(false);
    }
  }, [bundleKey]);

  // Walk the cursor forward until we land on a page with ≥ 2 surviving
  // (no-intent) members. Pages whose survivors fell below 2 due to concurrent
  // decisions are silently skipped. Returns null when the queue is exhausted.
  const resolvePage = useCallback(
    async (start: Cursor): Promise<{ page: CompareSessionPage; landedAt: Cursor } | null> => {
      let { groupIndex, pageStart } = start;
      while (groupIndex < queue.length) {
        const group = queue[groupIndex];
        if (pageStart >= group.memberIds.length) {
          groupIndex += 1;
          pageStart = 0;
          continue;
        }
        const window = group.memberIds.slice(pageStart, pageStart + PAGE_SIZE);
        const surviving = await revalidateUndecided(window);
        if (surviving.length >= 2) {
          return {
            page: {
              id: `${group.id}#${pageStart}`,
              parentGroupId: group.id,
              parentGroupKind: group.kind,
              memberIds: surviving,
            },
            landedAt: { groupIndex, pageStart },
          };
        }
        pageStart += PAGE_SIZE;
      }
      return null;
    },
    [queue]
  );

  // Hydrate the current page when queue/cursor change. Race-safe via gen token.
  useEffect(() => {
    if (queue.length === 0) return;
    const gen = generationRef.current;
    let cancelled = false;
    (async () => {
      try {
        const resolved = await resolvePage(cursor);
        if (cancelled || gen !== generationRef.current) return;
        if (!resolved) {
          setPage(null);
          setAssets(EMPTY_ASSETS);
          return;
        }
        const rows = await loadGroupAssets(resolved.page.memberIds);
        if (cancelled || gen !== generationRef.current) return;
        // If hydration dropped further (an asset row vanished entirely), fall
        // through to the next page rather than rendering a 1-tile compare.
        if (rows.length < 2) {
          setCursor({
            groupIndex: resolved.landedAt.groupIndex,
            pageStart: resolved.landedAt.pageStart + PAGE_SIZE,
          });
          return;
        }
        setPage(resolved.page);
        setAssets(rows);
      } catch (error) {
        logger.error('Failed to hydrate compare page', error as Error);
        if (!cancelled && gen === generationRef.current) {
          setPage(null);
          setAssets(EMPTY_ASSETS);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queue, cursor, resolvePage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount; setLoading(true) is the spinner trigger
    loadQueue();
  }, [loadQueue]);

  const advancePage = useCallback(() => {
    setCursor((prev) => ({
      groupIndex: prev.groupIndex,
      pageStart: prev.pageStart + PAGE_SIZE,
    }));
  }, []);

  const advanceGroup = useCallback(() => {
    setCursor((prev) => ({ groupIndex: prev.groupIndex + 1, pageStart: 0 }));
  }, []);

  const skip = useCallback(async () => {
    if (!page) return;
    try {
      await markGroupSkipped(page.parentGroupId);
    } catch (error) {
      logger.warn('Failed to record skip — advancing anyway', error as Error);
    }
    advanceGroup();
  }, [page, advanceGroup]);

  const commit = useCallback(
    async (deleteIds: readonly string[]): Promise<{ committed: number }> => {
      if (!page || deleteIds.length === 0) return { committed: 0 };

      try {
        await db.withTransactionAsync(async () => {
          for (const id of deleteIds) {
            await addIntent(id, 'delete');
          }
        });
      } catch (error) {
        logger.error('Failed to commit compare page', error as Error);
        throw error;
      }

      // Single batched pending update — avoids the per-call refreshSpaceEstimate
      // storm that the previous loop-based implementation triggered.
      const store = usePendingStore.getState();
      store.setPendingCount(store.pendingCount + deleteIds.length);
      await store.refreshSpaceEstimate();

      advancePage();
      return { committed: deleteIds.length };
    },
    [page, advancePage]
  );

  const exposedAssets = page ? assets : EMPTY_ASSETS;
  const totalGroups = queue.length;
  const currentOrdinal = useMemo(
    () => Math.min(cursor.groupIndex + 1, Math.max(totalGroups, 1)),
    [cursor.groupIndex, totalGroups]
  );

  return {
    isLoading,
    page,
    assets: exposedAssets,
    totalGroups,
    currentOrdinal,
    commit,
    skip,
    refresh: loadQueue,
  };
}
