import {
  DEFAULT_SIMILAR_HAMMING,
  DHASH_GRID_HEIGHT,
  DHASH_GRID_WIDTH,
  DHASH_HEX_LENGTH,
  dhashFromGrayscale9x8,
  dhashFromRgba9x8,
  groupSimilarPhashes,
  hammingDistance,
  type SimilarPhashEntry,
} from './dhash';

const GRID_SIZE = DHASH_GRID_WIDTH * DHASH_GRID_HEIGHT;

function gradientLeftToRight(): Uint8Array {
  // Row pattern that's strictly increasing left→right: every comparison
  // (left > right) is false, yielding all-zero bits → "0000000000000000".
  const grid = new Uint8Array(GRID_SIZE);
  for (let y = 0; y < DHASH_GRID_HEIGHT; y++) {
    for (let x = 0; x < DHASH_GRID_WIDTH; x++) {
      grid[y * DHASH_GRID_WIDTH + x] = x * 28; // 0, 28, 56, ..., 224
    }
  }
  return grid;
}

function gradientRightToLeft(): Uint8Array {
  // Strictly decreasing left→right: every comparison true → all 1 bits →
  // "ffffffffffffffff".
  const grid = new Uint8Array(GRID_SIZE);
  for (let y = 0; y < DHASH_GRID_HEIGHT; y++) {
    for (let x = 0; x < DHASH_GRID_WIDTH; x++) {
      grid[y * DHASH_GRID_WIDTH + x] = 224 - x * 28;
    }
  }
  return grid;
}

describe('dhashFromGrayscale9x8', () => {
  it('emits a 16-character lowercase hex string', () => {
    const hash = dhashFromGrayscale9x8(gradientLeftToRight());
    expect(hash).toHaveLength(DHASH_HEX_LENGTH);
    expect(hash).toMatch(/^[0-9a-f]+$/);
  });

  it('returns all-zero bits for a strictly increasing left-to-right gradient', () => {
    expect(dhashFromGrayscale9x8(gradientLeftToRight())).toBe('0000000000000000');
  });

  it('returns all-one bits for a strictly decreasing left-to-right gradient', () => {
    expect(dhashFromGrayscale9x8(gradientRightToLeft())).toBe('ffffffffffffffff');
  });

  it('rejects inputs that are not exactly width*height bytes', () => {
    const tooShort = new Uint8Array(GRID_SIZE - 1);
    expect(() => dhashFromGrayscale9x8(tooShort)).toThrow(/expected/);
  });

  it('produces deterministic output for the same input', () => {
    const grid = gradientLeftToRight();
    expect(dhashFromGrayscale9x8(grid)).toBe(dhashFromGrayscale9x8(grid));
  });
});

describe('dhashFromRgba9x8', () => {
  it('matches the grayscale path for a flat magenta image', () => {
    const expectedSize = GRID_SIZE * 4;
    const rgba = new Uint8Array(expectedSize);
    for (let i = 0; i < GRID_SIZE; i++) {
      rgba[i * 4] = 255; // R
      rgba[i * 4 + 1] = 0; // G
      rgba[i * 4 + 2] = 255; // B
      rgba[i * 4 + 3] = 255; // A
    }
    // Flat luma → every adjacent comparison is equal (left > right is false)
    // → all-zero bits.
    expect(dhashFromRgba9x8(rgba)).toBe('0000000000000000');
  });

  it('rejects RGBA buffers of the wrong length', () => {
    expect(() => dhashFromRgba9x8(new Uint8Array(GRID_SIZE * 4 - 1))).toThrow(/expected/);
  });
});

describe('hammingDistance', () => {
  it('reports zero for identical fingerprints', () => {
    expect(hammingDistance('0123456789abcdef', '0123456789abcdef')).toBe(0);
  });

  it('reports 64 for complementary fingerprints', () => {
    expect(hammingDistance('0000000000000000', 'ffffffffffffffff')).toBe(64);
  });

  it('counts a single bit flip as distance 1', () => {
    expect(hammingDistance('0000000000000000', '0000000000000001')).toBe(1);
  });

  it('is case-insensitive', () => {
    expect(hammingDistance('ABCDEF0123456789', 'abcdef0123456789')).toBe(0);
  });

  it('rejects non-16-char inputs', () => {
    expect(() => hammingDistance('abc', 'def')).toThrow(/16 hex/);
  });

  it('rejects invalid hex characters', () => {
    expect(() => hammingDistance('0000000000000000', 'zzzzzzzzzzzzzzzz')).toThrow(/invalid hex/);
  });

  it('is symmetric', () => {
    const a = '0a1b2c3d4e5f6789';
    const b = 'a0b1c2d3e4f56789';
    expect(hammingDistance(a, b)).toBe(hammingDistance(b, a));
  });
});

describe('groupSimilarPhashes', () => {
  function entry(id: string, phash: string): SimilarPhashEntry {
    return { id, phash };
  }

  it('returns no groups for an empty list', () => {
    expect(groupSimilarPhashes([])).toEqual([]);
  });

  it('returns no groups when no two phashes are within the threshold', () => {
    const entries = [
      entry('a', '0000000000000000'),
      entry('b', 'ffffffffffffffff'),
      entry('c', '0f0f0f0f0f0f0f0f'),
    ];
    expect(groupSimilarPhashes(entries, { threshold: 4 })).toEqual([]);
  });

  it('groups two near-identical phashes within the threshold', () => {
    const entries = [
      entry('a', '0000000000000000'),
      entry('b', '0000000000000003'), // distance 2
    ];
    const groups = groupSimilarPhashes(entries, { threshold: DEFAULT_SIMILAR_HAMMING });
    expect(groups).toHaveLength(1);
    expect(groups[0].representativeId).toBe('a');
    expect(groups[0].memberIds.sort()).toEqual(['a', 'b']);
  });

  it('keeps each asset in at most one group (greedy assignment)', () => {
    const entries = [
      entry('a', '0000000000000000'),
      entry('b', '0000000000000001'), // dist 1 from a
      entry('c', '0000000000000003'), // dist 2 from a, dist 1 from b — same cluster
    ];
    const groups = groupSimilarPhashes(entries, { threshold: 4 });
    expect(groups).toHaveLength(1);
    expect(new Set(groups[0].memberIds)).toEqual(new Set(['a', 'b', 'c']));
  });

  it('respects the sliding window — distant entries do not collapse into one group', () => {
    // Six identical phashes with windowSize=2 means each starting entry
    // sees its next two neighbors. Greedy assignment then groups them as
    // {0,1,2} and {3,4,5} — never one mega-group spanning the entire list.
    const entries: SimilarPhashEntry[] = Array.from({ length: 6 }, (_, i) =>
      entry(`id-${i}`, '0000000000000000')
    );

    const groups = groupSimilarPhashes(entries, { windowSize: 2, threshold: 0 });
    expect(groups).toHaveLength(2);
    expect(new Set(groups[0].memberIds)).toEqual(new Set(['id-0', 'id-1', 'id-2']));
    expect(new Set(groups[1].memberIds)).toEqual(new Set(['id-3', 'id-4', 'id-5']));
  });

  it('skips identifiers that are already grouped without re-pairing them', () => {
    const entries = [
      entry('a', '0000000000000000'),
      entry('b', '0000000000000001'),
      entry('c', 'ffffffffffffffff'),
      entry('d', 'ffffffffffffffff'),
    ];
    const groups = groupSimilarPhashes(entries, { threshold: 1 });

    expect(groups).toHaveLength(2);
    const memberSets = groups.map((g) => new Set(g.memberIds));
    expect(memberSets[0]).toEqual(new Set(['a', 'b']));
    expect(memberSets[1]).toEqual(new Set(['c', 'd']));
  });

  it('uses the default threshold when none is provided', () => {
    const entries = [
      entry('a', '0000000000000000'),
      entry('b', '0000000000000007'), // popcount(7) = 3 → within default threshold of 6
    ];
    const groups = groupSimilarPhashes(entries);
    expect(groups).toHaveLength(1);
  });
});
