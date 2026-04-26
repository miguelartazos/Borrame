/**
 * Owns the per-tile overlay state for ONE compare page (≤ 4 members).
 *
 * The screen mounts this hook with `key={pageId}` so React tears it down
 * cleanly between pages — no setState-in-effect dance, no stale state leaking
 * across boundaries.
 */

import { useCallback, useMemo, useState } from 'react';

export type TileOverlay = 'none' | 'delete' | 'keeper';
export type OverlayMap = Readonly<Record<string, TileOverlay>>;

export interface UseGroupOverlaysResult {
  overlays: OverlayMap;
  /** Tap handler: flip none ↔ delete. If a keeper is set, reset to a fresh single-delete. */
  toggleDelete: (assetId: string) => void;
  /**
   * Long-press handler: this tile becomes the keeper, every other in-page
   * tile flips to delete. Long-pressing the existing keeper resets to none.
   */
  markKeeper: (assetId: string) => void;
  /** Asset ids currently marked for delete, in insertion order. */
  deleteIds: string[];
  /** Cardinality of `deleteIds`. */
  markedCount: number;
}

function buildInitial(
  memberIds: readonly string[],
  initialKeeperId: string | null
): Record<string, TileOverlay> {
  const out: Record<string, TileOverlay> = {};
  // If a keeper is suggested AND it's a member of this page, seed the same
  // shape as a manual long-press: keeper on the suggested id, delete on
  // every other member. The user can override with another long-press or
  // tap-toggle without any extra plumbing.
  const useKeeper = initialKeeperId !== null && memberIds.includes(initialKeeperId);
  for (const id of memberIds) {
    if (useKeeper) {
      out[id] = id === initialKeeperId ? 'keeper' : 'delete';
    } else {
      out[id] = 'none';
    }
  }
  return out;
}

function hasKeeper(overlays: Record<string, TileOverlay>): boolean {
  for (const id in overlays) if (overlays[id] === 'keeper') return true;
  return false;
}

export interface UseGroupOverlaysOptions {
  /** When set + present in `memberIds`, this id starts as keeper and others as delete. */
  initialKeeperId?: string | null;
}

export function useGroupOverlays(
  memberIds: readonly string[],
  options: UseGroupOverlaysOptions = {}
): UseGroupOverlaysResult {
  // Initial-state initializer runs ONCE per mount — and the consumer remounts
  // by passing key={pageId} on the consuming component, so memberIds change
  // implies a fresh mount, no useEffect reset needed.
  const [overlays, setOverlays] = useState<Record<string, TileOverlay>>(() =>
    buildInitial(memberIds, options.initialKeeperId ?? null)
  );

  const toggleDelete = useCallback((assetId: string) => {
    setOverlays((prev) => {
      if (!(assetId in prev)) return prev;
      const next: Record<string, TileOverlay> = { ...prev };
      if (hasKeeper(prev)) {
        for (const id in next) next[id] = 'none';
        next[assetId] = 'delete';
        return next;
      }
      next[assetId] = prev[assetId] === 'delete' ? 'none' : 'delete';
      return next;
    });
  }, []);

  const markKeeper = useCallback((assetId: string) => {
    setOverlays((prev) => {
      if (!(assetId in prev)) return prev;
      const next: Record<string, TileOverlay> = { ...prev };
      if (prev[assetId] === 'keeper') {
        for (const id in next) next[id] = 'none';
        return next;
      }
      for (const id in next) next[id] = id === assetId ? 'keeper' : 'delete';
      return next;
    });
  }, []);

  const deleteIds = useMemo(() => {
    const out: string[] = [];
    for (const id in overlays) if (overlays[id] === 'delete') out.push(id);
    return out;
  }, [overlays]);

  return {
    overlays,
    toggleDelete,
    markKeeper,
    deleteIds,
    markedCount: deleteIds.length,
  };
}
