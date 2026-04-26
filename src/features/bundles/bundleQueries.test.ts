/**
 * Tests for Bundle Query Functions
 * Uses mocked db module for isolation
 */

import { fetchBundleCounts, getDefaultCounts, __testing } from './bundleQueries';

// Mock the db module
jest.mock('../../db', () => ({
  db: {
    getFirstAsync: jest.fn(),
  },
}));

// Mock the helpers module so countSimilarPhotos has a controllable seam.
jest.mock('../../db/helpers', () => ({
  getAllPhashesOrderedByCreated: jest.fn(async () => []),
  countAssetsWithPhash: jest.fn(async () => 0),
}));

import { db } from '../../db';
import { countAssetsWithPhash, getAllPhashesOrderedByCreated } from '../../db/helpers';

describe('Bundle Queries', () => {
  const mockDb = db as jest.Mocked<typeof db>;
  const mockedGetAllPhashes = getAllPhashesOrderedByCreated as jest.Mock;
  const mockedCountAssetsWithPhash = countAssetsWithPhash as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetAllPhashes.mockResolvedValue([]);
    mockedCountAssetsWithPhash.mockResolvedValue(0);
    __testing.resetSimilarPhotosCache();
  });

  describe('fetchBundleCounts', () => {
    it('should return counts for all bundle types', async () => {
      // Mock successful responses for all SQL-backed queries (similar
      // photos uses the helpers mock above and is set to no-op → 0).
      mockDb.getFirstAsync
        .mockResolvedValueOnce({ count: 5 }) // duplicates
        .mockResolvedValueOnce({ count: 3 }) // blurry
        .mockResolvedValueOnce({ count: 20 }) // screenshots
        .mockResolvedValueOnce({ count: 8 }) // burst
        .mockResolvedValueOnce({ count: 15 }) // whatsapp
        .mockResolvedValueOnce({ count: 2 }) // long videos
        .mockResolvedValueOnce({ count: 7 }) // old videos
        .mockResolvedValueOnce({ count: 4 }) // large files
        .mockResolvedValueOnce({ count: 6 }); // documents

      const counts = await fetchBundleCounts();

      expect(counts).toEqual([
        { key: 'duplicados', count: 5, locked: true },
        { key: 'similares', count: 0, locked: false },
        { key: 'borrosas', count: 3, locked: false },
        { key: 'pantallazos', count: 20, locked: false },
        { key: 'rafaga', count: 8, locked: false },
        { key: 'whatsapp', count: 15, locked: false },
        { key: 'videos_largos', count: 2, locked: false },
        { key: 'videos_antiguos', count: 7, locked: false },
        { key: 'archivos_grandes', count: 4, locked: false },
        { key: 'recibos', count: 6, locked: false },
      ]);

      expect(mockDb.getFirstAsync).toHaveBeenCalledTimes(9);
    });

    it('should handle database errors gracefully', async () => {
      // Mock all queries to fail (simulating missing columns)
      mockDb.getFirstAsync.mockRejectedValue(new Error('no such column: content_hash'));

      const counts = await fetchBundleCounts();

      // Should return zeros for all bundles
      expect(counts).toEqual([
        { key: 'duplicados', count: 0, locked: true },
        { key: 'similares', count: 0, locked: false },
        { key: 'borrosas', count: 0, locked: false },
        { key: 'pantallazos', count: 0, locked: false },
        { key: 'rafaga', count: 0, locked: false },
        { key: 'whatsapp', count: 0, locked: false },
        { key: 'videos_largos', count: 0, locked: false },
        { key: 'videos_antiguos', count: 0, locked: false },
        { key: 'archivos_grandes', count: 0, locked: false },
        { key: 'recibos', count: 0, locked: false },
      ]);
    });

    it('should handle mixed success and failure', async () => {
      // Some queries succeed, some fail
      mockDb.getFirstAsync
        .mockRejectedValueOnce(new Error('no such column')) // duplicates fail
        .mockResolvedValueOnce({ count: 3 }) // blurry succeeds
        .mockResolvedValueOnce({ count: 20 }) // screenshots succeeds
        .mockRejectedValueOnce(new Error('no such column')) // burst fails
        .mockResolvedValueOnce({ count: 15 }) // whatsapp succeeds
        .mockRejectedValueOnce(new Error('no such column')) // long videos fail
        .mockResolvedValueOnce({ count: 7 }) // old videos succeed
        .mockRejectedValueOnce(new Error('no such column')) // large files fail
        .mockResolvedValueOnce({ count: 6 }); // documents succeeds

      const counts = await fetchBundleCounts();

      expect(counts).toEqual([
        { key: 'duplicados', count: 0, locked: true },
        { key: 'similares', count: 0, locked: false },
        { key: 'borrosas', count: 3, locked: false },
        { key: 'pantallazos', count: 20, locked: false },
        { key: 'rafaga', count: 0, locked: false },
        { key: 'whatsapp', count: 15, locked: false },
        { key: 'videos_largos', count: 0, locked: false },
        { key: 'videos_antiguos', count: 7, locked: false },
        { key: 'archivos_grandes', count: 0, locked: false },
        { key: 'recibos', count: 6, locked: false },
      ]);
    });

    it('should handle null results', async () => {
      // Mock queries returning null
      mockDb.getFirstAsync.mockResolvedValue(null);

      const counts = await fetchBundleCounts();

      // Should return zeros for all bundles
      expect(counts.every((bundle) => bundle.count === 0)).toBe(true);
    });
  });

  describe('getDefaultCounts', () => {
    it('should return all bundles with zero counts', () => {
      const counts = getDefaultCounts();

      expect(counts).toHaveLength(10);
      expect(counts.every((bundle) => bundle.count === 0)).toBe(true);

      // Check locked status
      const duplicados = counts.find((b) => b.key === 'duplicados');
      expect(duplicados?.locked).toBe(true);

      const borrosas = counts.find((b) => b.key === 'borrosas');
      expect(borrosas?.locked).toBe(false);
    });
  });

  describe('countSimilarPhotos', () => {
    it('returns 0 when fewer than two phashes are stored', async () => {
      mockedCountAssetsWithPhash.mockResolvedValueOnce(1);
      expect(await __testing.countSimilarPhotos()).toBe(0);
      expect(mockedGetAllPhashes).not.toHaveBeenCalled();
    });

    it('counts every member of every similar-group, not the group count', async () => {
      // Three near-identical phashes form one group of 3; one outlier stays
      // alone. Expected total: 3 (the outlier is excluded).
      mockedCountAssetsWithPhash.mockResolvedValueOnce(4);
      mockedGetAllPhashes.mockResolvedValueOnce([
        { id: 'a', phash: '0000000000000000' },
        { id: 'b', phash: '0000000000000001' },
        { id: 'c', phash: '0000000000000003' },
        { id: 'outlier', phash: 'ffffffffffffffff' },
      ]);
      expect(await __testing.countSimilarPhotos()).toBe(3);
    });

    it('returns 0 when the helper rejects (schema drift / migration in flight)', async () => {
      mockedCountAssetsWithPhash.mockRejectedValueOnce(new Error('no such column: phash'));
      expect(await __testing.countSimilarPhotos()).toBe(0);
    });

    it('reuses the cached result while the phashed-row count is unchanged', async () => {
      mockedCountAssetsWithPhash.mockResolvedValue(4);
      mockedGetAllPhashes.mockResolvedValue([
        { id: 'a', phash: '0000000000000000' },
        { id: 'b', phash: '0000000000000001' },
        { id: 'c', phash: '0000000000000003' },
        { id: 'outlier', phash: 'ffffffffffffffff' },
      ]);

      expect(await __testing.countSimilarPhotos()).toBe(3);
      expect(await __testing.countSimilarPhotos()).toBe(3);
      expect(await __testing.countSimilarPhotos()).toBe(3);

      // Cheap COUNT runs every call; the heavy load-all-phashes query only
      // ran once because the row count never changed.
      expect(mockedCountAssetsWithPhash).toHaveBeenCalledTimes(3);
      expect(mockedGetAllPhashes).toHaveBeenCalledTimes(1);
    });

    it('invalidates the cache when the phashed-row count changes', async () => {
      mockedCountAssetsWithPhash.mockResolvedValueOnce(4).mockResolvedValueOnce(5);
      mockedGetAllPhashes
        .mockResolvedValueOnce([
          { id: 'a', phash: '0000000000000000' },
          { id: 'b', phash: '0000000000000001' },
          { id: 'c', phash: '0000000000000003' },
          { id: 'outlier', phash: 'ffffffffffffffff' },
        ])
        .mockResolvedValueOnce([
          { id: 'a', phash: '0000000000000000' },
          { id: 'b', phash: '0000000000000001' },
          { id: 'c', phash: '0000000000000003' },
          { id: 'd', phash: '0000000000000007' },
          { id: 'outlier', phash: 'ffffffffffffffff' },
        ]);

      expect(await __testing.countSimilarPhotos()).toBe(3);
      expect(await __testing.countSimilarPhotos()).toBe(4);
      expect(mockedGetAllPhashes).toHaveBeenCalledTimes(2);
    });
  });

  describe('countOldVideos', () => {
    const NOW_MS = 1_700_000_000_000;
    const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

    it('queries videos older than (now - 365d) via a parameterized cutoff', async () => {
      mockDb.getFirstAsync.mockResolvedValue({ count: 4 });
      const count = await __testing.countOldVideos(NOW_MS);
      expect(count).toBe(4);
      const [sql, params] = mockDb.getFirstAsync.mock.calls[0];
      expect(sql).toMatch(/is_video\s*=\s*1/);
      expect(sql).toMatch(/created_at\s*<\s*\?/);
      expect(params).toEqual([NOW_MS - ONE_YEAR_MS]);
    });

    it('returns 0 when the underlying query throws (schema drift)', async () => {
      mockDb.getFirstAsync.mockRejectedValueOnce(new Error('no such column'));
      expect(await __testing.countOldVideos(NOW_MS)).toBe(0);
    });
  });

  describe('SQL injection safety', () => {
    it('should use parameterized queries for thresholds', async () => {
      mockDb.getFirstAsync.mockResolvedValue({ count: 0 });

      await fetchBundleCounts();

      // Check that large file query uses inline constant, not user input
      const largeFileCall = mockDb.getFirstAsync.mock.calls.find((call) =>
        call[0].includes('size_bytes')
      );
      expect(largeFileCall?.[0]).toContain('104857600'); // 100MB in bytes

      // Check that long video query uses inline constant
      const longVideoCall = mockDb.getFirstAsync.mock.calls.find((call) =>
        call[0].includes('duration_ms')
      );
      expect(longVideoCall?.[0]).toContain('300000'); // 5 minutes in ms
    });
  });
});
