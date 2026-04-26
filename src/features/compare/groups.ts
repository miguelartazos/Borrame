/**
 * Compare-screen group builders.
 *
 * Produces ordered queues of `CompareGroup`s for the duplicate/similar bundles.
 * Pure async functions over the DB seam — no React, no UI state. Filters out
 * members with an existing intent (already decided in the deck or pending bin)
 * so the user only sees actionable groups.
 */

import { db } from '../../db';
import {
  getAllPhashesOrderedByCreated,
  getAssetsByIds,
  getSkippedGroupIds,
} from '../../db/helpers';
import {
  DEFAULT_SIMILAR_HAMMING,
  groupSimilarPhashes,
  type SimilarGroup,
  type SimilarPhashEntry,
} from '../../lib/dhash';
import type { Asset } from '../../db/schema';
import { buildBurstGroups } from './burstGroups';
import { compareTelemetry } from './telemetry';

export type CompareGroupKind = 'similar' | 'duplicate' | 'burst';

export interface CompareGroup {
  /** Stable id: `sim:<representativeId>` or `dup:<content_hash>`. */
  id: string;
  kind: CompareGroupKind;
  /** ≥ 2 undecided asset ids. Order is build-stable. */
  memberIds: string[];
  /**
   * Bytes the user would free by keeping only the largest member.
   * `Σ size_bytes(members) − max(size_bytes)`. NULL sizes count as 0.
   * Used to sort the queue: the highest-impact group goes first.
   */
  estBytes: number;
}

interface AssetSizeRow {
  id: string;
  size_bytes: number | null;
}

interface DuplicateGroupRow {
  content_hash: string;
  ids: string; // GROUP_CONCAT'd
  total_bytes: number | null;
  max_bytes: number | null;
  member_count: number;
}

// ---------------------------------------------------------------------------
// Cooperative-chunked similar grouping
// ---------------------------------------------------------------------------

// Sliding-window size used by `groupSimilarPhashes`. Slices that we feed to
// the chunked runner overlap by this amount so groups straddling a boundary
// are not lost.
const SIMILAR_WINDOW = 50;
const CHUNK_SIZE = 5000;

interface SimilarCacheEntry {
  fingerprint: string;
  groups: SimilarGroup[];
}

let similarCache: SimilarCacheEntry | null = null;

function fingerprintEntries(entries: readonly SimilarPhashEntry[]): string {
  if (entries.length === 0) return '0:::';
  const first = entries[0];
  const last = entries[entries.length - 1];
  return `${entries.length}:${first.id}:${last.id}:${last.phash}`;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof setImmediate === 'function') {
      setImmediate(resolve);
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Async wrapper around `groupSimilarPhashes` that yields the JS thread every
 * CHUNK_SIZE entries so spinners/gestures stay responsive on libraries with
 * tens of thousands of phashed photos. Caches the result for the session.
 */
export async function groupSimilarChunked(
  entries: readonly SimilarPhashEntry[]
): Promise<SimilarGroup[]> {
  if (entries.length < 2) return [];

  const fingerprint = fingerprintEntries(entries);
  if (similarCache && similarCache.fingerprint === fingerprint) {
    return similarCache.groups;
  }

  const out: SimilarGroup[] = [];
  const seen = new Set<string>();
  const startedAt = Date.now();

  for (let start = 0; start < entries.length; start += CHUNK_SIZE) {
    // Yield first so the spinner gets a frame even on the very first chunk.
    await yieldToEventLoop();
    // Overlap slices by SIMILAR_WINDOW so groups crossing a boundary are
    // detected from the earlier slice's tail.
    const sliceStart = Math.max(0, start - SIMILAR_WINDOW);
    const slice = entries.slice(sliceStart, start + CHUNK_SIZE);
    const partial = groupSimilarPhashes(slice, {
      windowSize: SIMILAR_WINDOW,
      threshold: DEFAULT_SIMILAR_HAMMING,
    });
    for (const g of partial) {
      // De-dupe by representative: a group fully inside a previous slice
      // is reported again when slices overlap. Drop duplicates by checking
      // if any member has already been claimed.
      let already = false;
      for (const id of g.memberIds) {
        if (seen.has(id)) {
          already = true;
          break;
        }
      }
      if (already) continue;
      out.push(g);
      for (const id of g.memberIds) seen.add(id);
    }
  }

  similarCache = { fingerprint, groups: out };
  compareTelemetry.chunkPerf(entries.length, Date.now() - startedAt);
  return out;
}

/** Test/host hook: clears the in-memory cache. */
export function clearSimilarCache(): void {
  similarCache = null;
}

// ---------------------------------------------------------------------------
// Re-validation: drop members that gained an intent since the queue was built
// ---------------------------------------------------------------------------

/**
 * Returns the subset of `assetIds` whose row has NO intent. Cheap single
 * query; called when a compare page becomes "current" so we never render
 * a tile for an asset the deck (or another concurrent flow) just decided.
 */
export async function revalidateUndecided(
  assetIds: readonly string[]
): Promise<string[]> {
  if (assetIds.length === 0) return [];
  const placeholders = assetIds.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT a.id AS id
     FROM assets a
     LEFT JOIN intents i ON i.asset_id = a.id
     WHERE a.id IN (${placeholders}) AND i.id IS NULL`,
    Array.from(assetIds)
  );
  // Preserve input order so paginated views remain stable.
  const surviving = new Set(rows.map((r) => r.id));
  return assetIds.filter((id) => surviving.has(id));
}

// ---------------------------------------------------------------------------
// Group builders
// ---------------------------------------------------------------------------

function rowsByIdMap(rows: readonly AssetSizeRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) map.set(r.id, r.size_bytes ?? 0);
  return map;
}

function computeEstBytes(memberIds: readonly string[], sizes: ReadonlyMap<string, number>): number {
  let total = 0;
  let max = 0;
  for (const id of memberIds) {
    const s = sizes.get(id) ?? 0;
    total += s;
    if (s > max) max = s;
  }
  return Math.max(0, total - max);
}

/**
 * Similar (perceptual-hash) groups, restricted to members with no intent and
 * size ≥ 2 after that filter. Result is sorted by `estBytes` desc.
 */
export async function buildSimilarGroups(): Promise<CompareGroup[]> {
  let entries: readonly SimilarPhashEntry[];
  try {
    entries = await getAllPhashesOrderedByCreated();
  } catch {
    // phash column missing on legacy schemas; treat as no groups.
    return [];
  }
  if (entries.length < 2) return [];

  const rawGroups = await groupSimilarChunked(entries);
  if (rawGroups.length === 0) return [];

  // Single round-trip: assets ⨝ intents, restricted to candidate ids.
  const candidateIds = new Set<string>();
  for (const g of rawGroups) for (const id of g.memberIds) candidateIds.add(id);
  if (candidateIds.size === 0) return [];

  const candidateList = Array.from(candidateIds);
  const undecidedSizes = await fetchUndecidedSizes(candidateList);

  const out: CompareGroup[] = [];
  for (const g of rawGroups) {
    const surviving = g.memberIds.filter((id) => undecidedSizes.has(id));
    if (surviving.length < 2) continue;
    out.push({
      id: `sim:${g.representativeId}`,
      kind: 'similar',
      memberIds: surviving,
      estBytes: computeEstBytes(surviving, undecidedSizes),
    });
  }

  out.sort(sortByEstBytesDesc);
  return out;
}

/**
 * Exact `content_hash` duplicates (images + videos), restricted to members
 * with no intent and size ≥ 2 after that filter.
 */
export async function buildDuplicateGroups(): Promise<CompareGroup[]> {
  let rows: DuplicateGroupRow[];
  try {
    rows = await db.getAllAsync<DuplicateGroupRow>(
      `SELECT
         a.content_hash AS content_hash,
         GROUP_CONCAT(a.id) AS ids,
         SUM(COALESCE(a.size_bytes, 0)) AS total_bytes,
         MAX(COALESCE(a.size_bytes, 0)) AS max_bytes,
         COUNT(*) AS member_count
       FROM assets a
       LEFT JOIN intents i ON i.asset_id = a.id
       WHERE a.content_hash IS NOT NULL AND i.id IS NULL
       GROUP BY a.content_hash
       HAVING COUNT(*) > 1`
    );
  } catch {
    return [];
  }

  const out: CompareGroup[] = [];
  for (const row of rows) {
    if (!row.ids) continue;
    const memberIds = row.ids.split(',').filter(Boolean);
    if (memberIds.length < 2) continue;
    out.push({
      id: `dup:${row.content_hash}`,
      kind: 'duplicate',
      memberIds,
      estBytes: Math.max(0, (row.total_bytes ?? 0) - (row.max_bytes ?? 0)),
    });
  }
  out.sort(sortByEstBytesDesc);
  return out;
}

export type CompareBundleKey = 'duplicados' | 'similares' | 'rafaga' | 'all';

/**
 * Compose a queue for a given bundle. Skipped groups (per `compare_skips`) are
 * filtered out. For `'all'`, duplicates → bursts → similars: byte-identical
 * dups are highest-confidence; bursts are next (camera intent matches user
 * intent); phash similars are last.
 */
export async function buildCompareGroups(
  bundleKey: CompareBundleKey
): Promise<CompareGroup[]> {
  const wantsDups = bundleKey === 'duplicados' || bundleKey === 'all';
  const wantsBursts = bundleKey === 'rafaga' || bundleKey === 'all';
  const wantsSims = bundleKey === 'similares' || bundleKey === 'all';

  const [skipped, dups, bursts, sims] = await Promise.all([
    getSkippedGroupIds().catch(() => new Set<string>()),
    wantsDups ? buildDuplicateGroups() : Promise.resolve<CompareGroup[]>([]),
    wantsBursts ? buildBurstGroups() : Promise.resolve<CompareGroup[]>([]),
    wantsSims ? buildSimilarGroups() : Promise.resolve<CompareGroup[]>([]),
  ]);

  const filteredDups = dups.filter((g) => !skipped.has(g.id));
  const filteredBursts = bursts.filter((g) => !skipped.has(g.id));
  const filteredSims = sims.filter((g) => !skipped.has(g.id));

  if (bundleKey === 'duplicados') return filteredDups;
  if (bundleKey === 'rafaga') return filteredBursts;
  if (bundleKey === 'similares') return filteredSims;
  return [...filteredDups, ...filteredBursts, ...filteredSims];
}

/** Hydrate a group's asset rows preserving `memberIds` order. */
export async function loadGroupAssets(memberIds: readonly string[]): Promise<Asset[]> {
  const rows = await getAssetsByIds(Array.from(memberIds));
  const byId = new Map(rows.map((a) => [a.id, a]));
  const ordered: Asset[] = [];
  for (const id of memberIds) {
    const a = byId.get(id);
    if (a) ordered.push(a);
  }
  return ordered;
}

async function fetchUndecidedSizes(candidateIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const chunkSize = 500;
  for (let i = 0; i < candidateIds.length; i += chunkSize) {
    const chunk = candidateIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = await db.getAllAsync<AssetSizeRow>(
      `SELECT a.id AS id, a.size_bytes AS size_bytes
       FROM assets a
       LEFT JOIN intents i ON i.asset_id = a.id
       WHERE a.id IN (${placeholders}) AND i.id IS NULL`,
      chunk
    );
    for (const [id, size] of rowsByIdMap(rows)) map.set(id, size);
  }
  return map;
}

function sortByEstBytesDesc(a: CompareGroup, b: CompareGroup): number {
  return b.estBytes - a.estBytes;
}

// Test-only seam.
export const __testing = {
  computeEstBytes,
  fingerprintEntries,
  CHUNK_SIZE,
  SIMILAR_WINDOW,
};
