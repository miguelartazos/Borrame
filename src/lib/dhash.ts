// Pure perceptual-hash math (dHash). Lives outside the worklet/native layer
// so it can be unit tested directly and dropped into a Worker Runtime via a
// thin `'worklet';` wrapper at the call site.
//
// dHash construction (9x8 grayscale):
//   1. Downsample the image to 9 columns × 8 rows in grayscale.
//   2. For each row, compare adjacent pixels (8 comparisons per row × 8 rows
//      = 64 bits): bit = 1 if left > right, 0 otherwise.
//   3. Pack the 64 bits, MSB-first, into a 16-char lowercase hex string.
//
// This produces a fingerprint that is robust to small intensity shifts,
// scale, and minor crops while still being cheap (~1 µs per hash compare).

import { rgbaToGrayscale } from './laplacian';

export const DHASH_HEX_LENGTH = 16;
export const DHASH_GRID_WIDTH = 9; // 9 columns yield 8 horizontal comparisons
export const DHASH_GRID_HEIGHT = 8;
export const DHASH_BIT_LENGTH = (DHASH_GRID_WIDTH - 1) * DHASH_GRID_HEIGHT; // 64

/**
 * Compute the 64-bit dHash of a 9x8 grayscale image, returned as a 16-char
 * lowercase hex string. Pure function — no IO, no worklet directives.
 */
export function dhashFromGrayscale9x8(grayscale9x8: Uint8Array): string {
  if (grayscale9x8.length !== DHASH_GRID_WIDTH * DHASH_GRID_HEIGHT) {
    throw new Error(
      `dhashFromGrayscale9x8: expected ${DHASH_GRID_WIDTH * DHASH_GRID_HEIGHT} bytes, got ${grayscale9x8.length}`
    );
  }

  let hex = '';
  for (let y = 0; y < DHASH_GRID_HEIGHT; y++) {
    let nibbleHi = 0;
    let nibbleLo = 0;
    const rowStart = y * DHASH_GRID_WIDTH;
    // High nibble: comparisons 0..3
    for (let i = 0; i < 4; i++) {
      const left = grayscale9x8[rowStart + i];
      const right = grayscale9x8[rowStart + i + 1];
      if (left > right) {
        nibbleHi |= 1 << (3 - i);
      }
    }
    // Low nibble: comparisons 4..7
    for (let i = 0; i < 4; i++) {
      const left = grayscale9x8[rowStart + 4 + i];
      const right = grayscale9x8[rowStart + 4 + i + 1];
      if (left > right) {
        nibbleLo |= 1 << (3 - i);
      }
    }
    hex += nibbleHi.toString(16) + nibbleLo.toString(16);
  }
  return hex;
}

/**
 * Convenience wrapper: take RGBA pixels of a 9x8 image, run them through
 * the Rec.601 luma converter shared with the blur scanner, then hash.
 */
export function dhashFromRgba9x8(rgba9x8: Uint8Array): string {
  const expected = DHASH_GRID_WIDTH * DHASH_GRID_HEIGHT * 4;
  if (rgba9x8.length !== expected) {
    throw new Error(
      `dhashFromRgba9x8: expected ${expected} bytes (RGBA at ${DHASH_GRID_WIDTH}x${DHASH_GRID_HEIGHT}), got ${rgba9x8.length}`
    );
  }
  const gray = rgbaToGrayscale(rgba9x8);
  return dhashFromGrayscale9x8(gray);
}

const HEX_CHAR_TO_VALUE: Record<string, number> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  a: 10,
  b: 11,
  c: 12,
  d: 13,
  e: 14,
  f: 15,
};

const POPCOUNT_NIBBLE = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

function nibbleValue(ch: string): number {
  const v = HEX_CHAR_TO_VALUE[ch.toLowerCase()];
  if (v === undefined) {
    throw new Error(`hammingDistance: invalid hex character "${ch}"`);
  }
  return v;
}

/**
 * Hamming distance between two 64-bit hex fingerprints. Both inputs must be
 * 16-character hex strings; case-insensitive. Returns 0..64.
 */
export function hammingDistance(hexA: string, hexB: string): number {
  if (hexA.length !== DHASH_HEX_LENGTH || hexB.length !== DHASH_HEX_LENGTH) {
    throw new Error(
      `hammingDistance: both inputs must be ${DHASH_HEX_LENGTH} hex chars, got ${hexA.length} and ${hexB.length}`
    );
  }
  let distance = 0;
  for (let i = 0; i < DHASH_HEX_LENGTH; i++) {
    const xor = nibbleValue(hexA[i]) ^ nibbleValue(hexB[i]);
    distance += POPCOUNT_NIBBLE[xor];
  }
  return distance;
}

/**
 * Default near-duplicate threshold. Hamming ≤ 6 over a 64-bit dHash is the
 * sweet spot for "looks the same to a human" without sweeping in unrelated
 * photos that happen to share a similar tonal layout. Tunable per-feature.
 */
export const DEFAULT_SIMILAR_HAMMING = 6;

/**
 * Group a sorted list of (id, phash) entries into clusters of similar photos
 * using a sliding window. Inputs are expected to be sorted by capture time —
 * near-duplicates are typically taken within seconds of each other, so the
 * O(n*window) scan stays cheap even on libraries of 10k+ photos.
 *
 * Each returned group has 2+ members; singletons are dropped. Each asset
 * appears in at most one group (greedy: first window-mate wins).
 */
export interface SimilarPhashEntry {
  id: string;
  phash: string;
}

export interface SimilarGroup {
  representativeId: string;
  memberIds: string[];
}

export function groupSimilarPhashes(
  entries: readonly SimilarPhashEntry[],
  options: { windowSize?: number; threshold?: number } = {}
): SimilarGroup[] {
  const windowSize = Math.max(1, options.windowSize ?? 50);
  const threshold = options.threshold ?? DEFAULT_SIMILAR_HAMMING;

  const groups: SimilarGroup[] = [];
  const groupIndexById = new Map<string, number>();

  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    if (groupIndexById.has(a.id)) continue;

    const upper = Math.min(entries.length, i + windowSize + 1);
    let groupIndex: number | null = null;
    for (let j = i + 1; j < upper; j++) {
      const b = entries[j];
      if (groupIndexById.has(b.id)) continue;
      if (hammingDistance(a.phash, b.phash) <= threshold) {
        if (groupIndex === null) {
          groupIndex = groups.length;
          groups.push({ representativeId: a.id, memberIds: [a.id] });
          groupIndexById.set(a.id, groupIndex);
        }
        groups[groupIndex].memberIds.push(b.id);
        groupIndexById.set(b.id, groupIndex);
      }
    }
  }

  return groups;
}
