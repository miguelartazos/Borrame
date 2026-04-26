/**
 * Picks the asset id that should be pre-suggested as the keeper when the
 * user opens a compare page. Heuristic: largest by `size_bytes` — for
 * similars this is typically the highest-resolution / least-compressed
 * shot; for exact duplicates it's a tie-broken arbitrary keeper.
 *
 * Returns `null` when auto-suggest is disabled, when there are fewer than
 * two candidates, or when every candidate has zero/NULL size (in which case
 * the user gets a clean none-state and can pick manually).
 */

import type { Asset } from '../../db/schema';

export function selectAutoKeeper(
  assets: readonly Asset[],
  enabled: boolean
): string | null {
  if (!enabled || assets.length < 2) return null;
  let bestId: string | null = null;
  let bestSize = -1;
  for (const a of assets) {
    const s = a.size_bytes ?? 0;
    if (s > bestSize) {
      bestSize = s;
      bestId = a.id;
    }
  }
  return bestSize > 0 ? bestId : null;
}
