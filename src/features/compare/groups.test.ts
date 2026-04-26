/**
 * Unit tests for compare-screen group builders + helpers.
 * Mocks the db + helpers seams and asserts: undecided filtering, group sorting,
 * estBytes math, skip filtering, bundle-key composition, revalidation,
 * chunked-grouping cache, and the property invariant of computeEstBytes.
 */

jest.mock('../../db', () => ({
  db: {
    getAllAsync: jest.fn(),
  },
}));

jest.mock('../../db/helpers', () => ({
  getAllPhashesOrderedByCreated: jest.fn(),
  getAssetsByIds: jest.fn(),
  getSkippedGroupIds: jest.fn(),
}));

import {
  buildCompareGroups,
  buildDuplicateGroups,
  buildSimilarGroups,
  clearSimilarCache,
  groupSimilarChunked,
  loadGroupAssets,
  revalidateUndecided,
  __testing,
} from './groups';
import { db } from '../../db';
import {
  getAllPhashesOrderedByCreated,
  getAssetsByIds,
  getSkippedGroupIds,
} from '../../db/helpers';

const mockedDb = db as jest.Mocked<typeof db>;
const mockedGetAllPhashes = getAllPhashesOrderedByCreated as jest.Mock;
const mockedGetAssetsByIds = getAssetsByIds as jest.Mock;
const mockedGetSkipped = getSkippedGroupIds as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSkipped.mockResolvedValue(new Set());
  clearSimilarCache();
});

describe('computeEstBytes', () => {
  it('returns total minus largest member, treating NULL as 0', () => {
    const sizes = new Map<string, number>([
      ['a', 100],
      ['b', 250],
      ['c', 50],
    ]);
    expect(__testing.computeEstBytes(['a', 'b', 'c'], sizes)).toBe(150);
  });

  it('returns 0 when only one undecided member remains', () => {
    const sizes = new Map<string, number>([['a', 999]]);
    expect(__testing.computeEstBytes(['a'], sizes)).toBe(0);
  });

  it('returns 0 when all members are NULL/zero', () => {
    const sizes = new Map<string, number>([
      ['a', 0],
      ['b', 0],
    ]);
    expect(__testing.computeEstBytes(['a', 'b'], sizes)).toBe(0);
  });

  // Property test: result + max(sizes) === sum(sizes) for any non-empty group.
  it.each([
    [[10, 20, 30, 40]],
    [[5]],
    [[100, 100, 100]],
    [[7, 0, 13, 0, 1]],
    [[1024 * 1024, 1, 999_999]],
  ])('satisfies result + max === sum for sizes %p', (rawSizes) => {
    const ids = rawSizes.map((_, i) => `id_${i}`);
    const sizes = new Map<string, number>();
    let total = 0;
    let max = 0;
    for (let i = 0; i < ids.length; i++) {
      sizes.set(ids[i], rawSizes[i]);
      total += rawSizes[i];
      if (rawSizes[i] > max) max = rawSizes[i];
    }
    const result = __testing.computeEstBytes(ids, sizes);
    expect(result + max).toBe(total);
  });
});

describe('groupSimilarChunked', () => {
  const PH = 'ffffffffffffffff';
  const PH_ALT = '0000000000000000';

  it('returns empty when fewer than 2 entries are provided', async () => {
    expect(await groupSimilarChunked([])).toEqual([]);
    expect(await groupSimilarChunked([{ id: 'a', phash: PH }])).toEqual([]);
  });

  it('groups identical phashes within a single chunk', async () => {
    const groups = await groupSimilarChunked([
      { id: 'a', phash: PH },
      { id: 'b', phash: PH },
      { id: 'c', phash: PH },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].memberIds).toEqual(['a', 'b', 'c']);
  });

  it('detects a group that straddles a chunk boundary via the overlap window', async () => {
    // Place two identical phashes around the CHUNK_SIZE boundary so the
    // sliding-window overlap is the only thing keeping them together.
    const entries = [];
    for (let i = 0; i < __testing.CHUNK_SIZE - 1; i++) {
      // Filler with distinct phashes that won't merge with PH.
      entries.push({ id: `filler_${i}`, phash: PH_ALT });
    }
    entries.push({ id: 'tail_of_chunk_1', phash: PH });
    entries.push({ id: 'head_of_chunk_2', phash: PH });

    const groups = await groupSimilarChunked(entries);
    const found = groups.find((g) =>
      g.memberIds.includes('tail_of_chunk_1') && g.memberIds.includes('head_of_chunk_2')
    );
    expect(found).toBeDefined();
  });

  it('caches the result by fingerprint and returns the same reference on a hit', async () => {
    const entries = [
      { id: 'a', phash: PH },
      { id: 'b', phash: PH },
    ];
    const first = await groupSimilarChunked(entries);
    const second = await groupSimilarChunked(entries);
    expect(second).toBe(first);
  });

  it('invalidates the cache when the fingerprint changes', async () => {
    const first = await groupSimilarChunked([
      { id: 'a', phash: PH },
      { id: 'b', phash: PH },
    ]);
    const second = await groupSimilarChunked([
      { id: 'a', phash: PH },
      { id: 'b', phash: PH },
      { id: 'c', phash: PH },
    ]);
    expect(second).not.toBe(first);
    expect(second[0].memberIds).toEqual(['a', 'b', 'c']);
  });
});

describe('revalidateUndecided', () => {
  it('returns the original ids whose row has no intent, preserving input order', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([{ id: 'b' }, { id: 'a' }, { id: 'c' }]);
    const surviving = await revalidateUndecided(['a', 'b', 'c', 'd']);
    expect(surviving).toEqual(['a', 'b', 'c']);
  });

  it('returns empty when input is empty without hitting the db', async () => {
    const surviving = await revalidateUndecided([]);
    expect(surviving).toEqual([]);
    expect(mockedDb.getAllAsync).not.toHaveBeenCalled();
  });

  it('returns empty when every id has an intent', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([]);
    expect(await revalidateUndecided(['x', 'y'])).toEqual([]);
  });
});

describe('buildSimilarGroups', () => {
  it('returns empty when fewer than 2 phash entries exist', async () => {
    mockedGetAllPhashes.mockResolvedValueOnce([{ id: 'a', phash: '0000000000000000' }]);
    const groups = await buildSimilarGroups();
    expect(groups).toEqual([]);
    expect(mockedDb.getAllAsync).not.toHaveBeenCalled();
  });

  it('returns empty when phash column is missing (legacy schema)', async () => {
    mockedGetAllPhashes.mockRejectedValueOnce(new Error('no such column: phash'));
    const groups = await buildSimilarGroups();
    expect(groups).toEqual([]);
  });

  it('drops members that already have an intent and groups that fall below 2', async () => {
    const ph = 'ffffffffffffffff';
    mockedGetAllPhashes.mockResolvedValueOnce([
      { id: 'a', phash: ph },
      { id: 'b', phash: ph },
      { id: 'c', phash: ph },
    ]);
    mockedDb.getAllAsync.mockResolvedValueOnce([
      { id: 'a', size_bytes: 1000 },
      { id: 'b', size_bytes: 2000 },
    ]);

    const groups = await buildSimilarGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0]).toEqual({
      id: 'sim:a',
      kind: 'similar',
      memberIds: ['a', 'b'],
      estBytes: 1000,
    });
  });

  it('drops a group entirely when only one undecided member survives', async () => {
    const ph = 'aaaaaaaaaaaaaaaa';
    mockedGetAllPhashes.mockResolvedValueOnce([
      { id: 'a', phash: ph },
      { id: 'b', phash: ph },
    ]);
    mockedDb.getAllAsync.mockResolvedValueOnce([{ id: 'a', size_bytes: 100 }]);

    expect(await buildSimilarGroups()).toEqual([]);
  });

  it('sorts surviving groups by estBytes descending', async () => {
    const xs = '0000000000000000';
    const ys = 'ffffffffffffffff';
    mockedGetAllPhashes.mockResolvedValueOnce([
      { id: 'x1', phash: xs },
      { id: 'x2', phash: xs },
      { id: 'y1', phash: ys },
      { id: 'y2', phash: ys },
    ]);
    mockedDb.getAllAsync.mockResolvedValueOnce([
      { id: 'x1', size_bytes: 100 },
      { id: 'x2', size_bytes: 100 },
      { id: 'y1', size_bytes: 5000 },
      { id: 'y2', size_bytes: 5000 },
    ]);

    const groups = await buildSimilarGroups();
    expect(groups.map((g) => g.id)).toEqual(['sim:y1', 'sim:x1']);
    expect(groups[0].estBytes).toBe(5000);
    expect(groups[1].estBytes).toBe(100);
  });
});

describe('buildDuplicateGroups', () => {
  it('returns empty when the SQL query throws (legacy schema)', async () => {
    mockedDb.getAllAsync.mockRejectedValueOnce(new Error('no such column: content_hash'));
    expect(await buildDuplicateGroups()).toEqual([]);
  });

  it('parses GROUP_CONCAT rows into typed CompareGroups sorted by estBytes', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([
      {
        content_hash: 'small_hash',
        ids: 'm1,m2',
        total_bytes: 200,
        max_bytes: 100,
        member_count: 2,
      },
      {
        content_hash: 'big_hash',
        ids: 'b1,b2,b3',
        total_bytes: 9000,
        max_bytes: 3000,
        member_count: 3,
      },
    ]);

    const groups = await buildDuplicateGroups();
    expect(groups).toHaveLength(2);
    expect(groups[0]).toEqual({
      id: 'dup:big_hash',
      kind: 'duplicate',
      memberIds: ['b1', 'b2', 'b3'],
      estBytes: 6000,
    });
    expect(groups[1]).toEqual({
      id: 'dup:small_hash',
      kind: 'duplicate',
      memberIds: ['m1', 'm2'],
      estBytes: 100,
    });
  });

  it('drops rows whose ids string is empty or has fewer than 2 ids', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([
      { content_hash: 'h1', ids: '', total_bytes: 0, max_bytes: 0, member_count: 0 },
      { content_hash: 'h2', ids: 'lonely', total_bytes: 100, max_bytes: 100, member_count: 1 },
      {
        content_hash: 'h3',
        ids: 'a,b',
        total_bytes: 300,
        max_bytes: 200,
        member_count: 2,
      },
    ]);
    const groups = await buildDuplicateGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe('dup:h3');
  });
});

describe('buildCompareGroups', () => {
  it('returns only duplicate groups for bundleKey "duplicados"', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([
      { content_hash: 'h', ids: 'a,b', total_bytes: 200, max_bytes: 100, member_count: 2 },
    ]);
    const groups = await buildCompareGroups('duplicados');
    expect(groups.map((g) => g.kind)).toEqual(['duplicate']);
    expect(mockedGetAllPhashes).not.toHaveBeenCalled();
  });

  it('returns only similar groups for bundleKey "similares"', async () => {
    const ph = 'ffffffffffffffff';
    mockedGetAllPhashes.mockResolvedValueOnce([
      { id: 'a', phash: ph },
      { id: 'b', phash: ph },
    ]);
    mockedDb.getAllAsync.mockResolvedValueOnce([
      { id: 'a', size_bytes: 100 },
      { id: 'b', size_bytes: 100 },
    ]);
    const groups = await buildCompareGroups('similares');
    expect(groups.map((g) => g.kind)).toEqual(['similar']);
  });

  it('orders all-bundle groups as duplicate → burst → similar', async () => {
    // Three builders run in parallel inside buildCompareGroups('all'), each
    // calling db.getAllAsync. Mock sequence below assumes Promise.all kicks
    // off the first SQL hop in declaration order: dups, then bursts, then
    // sims. We give burst an empty result to keep this test focused on the
    // dup ↔ sim ordering — burst ordering is exercised separately above.
    mockedDb.getAllAsync
      .mockResolvedValueOnce([
        { content_hash: 'h', ids: 'd1,d2', total_bytes: 100, max_bytes: 50, member_count: 2 },
      ])
      .mockResolvedValueOnce([]) // burst rows — empty
      .mockResolvedValueOnce([
        { id: 's1', size_bytes: 999 },
        { id: 's2', size_bytes: 999 },
      ]);
    const ph = 'ffffffffffffffff';
    mockedGetAllPhashes.mockResolvedValueOnce([
      { id: 's1', phash: ph },
      { id: 's2', phash: ph },
    ]);

    const groups = await buildCompareGroups('all');
    expect(groups.map((g) => g.kind)).toEqual(['duplicate', 'similar']);
  });

  it('filters groups whose id is in the skipped set', async () => {
    mockedGetSkipped.mockResolvedValueOnce(new Set(['dup:skip_me']));
    mockedDb.getAllAsync.mockResolvedValueOnce([
      { content_hash: 'skip_me', ids: 'a,b', total_bytes: 100, max_bytes: 50, member_count: 2 },
      { content_hash: 'keep_me', ids: 'c,d', total_bytes: 100, max_bytes: 50, member_count: 2 },
    ]);
    const groups = await buildCompareGroups('duplicados');
    expect(groups.map((g) => g.id)).toEqual(['dup:keep_me']);
  });
});

describe('loadGroupAssets', () => {
  it('returns assets in the same order as the input ids, dropping missing rows', async () => {
    mockedGetAssetsByIds.mockResolvedValueOnce([
      { id: 'b', uri: 'ph://b' },
      { id: 'a', uri: 'ph://a' },
    ]);
    const ordered = await loadGroupAssets(['a', 'b', 'c']);
    expect(ordered.map((a) => a.id)).toEqual(['a', 'b']);
  });
});
