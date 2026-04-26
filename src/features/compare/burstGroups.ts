/**
 * Burst-group builder for the compare screen.
 *
 * `is_burst = 1` is a per-row flag set by `detectBursts` — it tells us a row
 * belongs to *some* burst, but not which other rows are in the same burst.
 * We materialise the groups here by sweeping the burst-flagged, undecided
 * rows in (width, height, created_at) order and clustering rows that share
 * dimensions with a sub-window time delta.
 *
 * Output shape matches `CompareGroup` so the rest of the compare pipeline
 * can consume burst groups without branching.
 */

import { db } from '../../db';
import type { CompareGroup } from './groups';
import { BURST_WINDOW_MS } from '../indexer/burstDetector';

interface BurstRow {
  id: string;
  width: number | null;
  height: number | null;
  created_at: number;
  size_bytes: number | null;
}

function estBytes(members: readonly BurstRow[]): number {
  let total = 0;
  let max = 0;
  for (const m of members) {
    const s = m.size_bytes ?? 0;
    total += s;
    if (s > max) max = s;
  }
  return Math.max(0, total - max);
}

function flushCluster(cluster: BurstRow[], out: CompareGroup[]): void {
  if (cluster.length < 2) return;
  out.push({
    id: `burst:${cluster[0].id}`,
    kind: 'burst',
    memberIds: cluster.map((r) => r.id),
    estBytes: estBytes(cluster),
  });
}

/**
 * Returns burst groups (≥ 2 surviving members), each a `CompareGroup`.
 * Singleton bursts (e.g. all but one member already have intents) are
 * dropped. Sorted by `estBytes` desc so the highest-impact group is first.
 */
export async function buildBurstGroups(): Promise<CompareGroup[]> {
  let rows: BurstRow[];
  try {
    rows = await db.getAllAsync<BurstRow>(
      `SELECT a.id, a.width, a.height, a.created_at, a.size_bytes
       FROM assets a
       LEFT JOIN intents i ON i.asset_id = a.id
       WHERE a.is_burst = 1
         AND i.id IS NULL
         AND (a.is_video IS NULL OR a.is_video = 0)
       ORDER BY a.width ASC, a.height ASC, a.created_at ASC`
    );
  } catch {
    // is_burst column may be missing on legacy schemas.
    return [];
  }

  const out: CompareGroup[] = [];
  let cluster: BurstRow[] = [];

  for (const row of rows) {
    if (cluster.length === 0) {
      cluster.push(row);
      continue;
    }
    const prev = cluster[cluster.length - 1];
    const sameDims =
      prev.width !== null &&
      prev.height !== null &&
      prev.width === row.width &&
      prev.height === row.height;
    const tightTime = row.created_at - prev.created_at <= BURST_WINDOW_MS;
    if (sameDims && tightTime) {
      cluster.push(row);
    } else {
      flushCluster(cluster, out);
      cluster = [row];
    }
  }
  flushCluster(cluster, out);

  out.sort((a, b) => b.estBytes - a.estBytes);
  return out;
}

export const __testing = {
  BURST_WINDOW_MS,
  estBytes,
};
