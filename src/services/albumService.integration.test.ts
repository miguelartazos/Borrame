import { AlbumService } from './albumService';
import { AlbumMembershipService } from './AlbumMembershipService';
import { getDatabase } from '../db/migrate';
import * as MediaLibrary from 'expo-media-library';
import { logger } from '../lib/logger';

jest.mock('../db/migrate');
jest.mock('expo-media-library');
jest.mock('../lib/logger');
jest.mock('./albumSessionService', () => ({
  AlbumSessionService: {
    removeFromUndecidedList: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('../store/useAlbumProgressStore', () => ({
  useAlbumProgressStore: {
    getState: () => ({
      triggerProgressRefresh: jest.fn(),
    }),
  },
}));
jest.mock('./AppAlbumService', () => ({
  AppAlbumService: {
    getAlbum: jest.fn(),
    countAssets: jest.fn(),
  },
}));
jest.mock('../db/helpers', () => ({
  getAssetIdPairByAnyId: jest.fn(),
}));
jest.mock('./AlbumMembershipService', () => ({
  AlbumMembershipService: {
    clearAssetCache: jest.fn().mockResolvedValue(undefined),
    resolveAssetAlbums: jest.fn().mockResolvedValue(['all-photos']),
  },
}));

describe('AlbumService Integration Tests', () => {
  const mockDb = {
    getFirstAsync: jest.fn(),
    getAllAsync: jest.fn(),
    runAsync: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (getDatabase as jest.Mock).mockResolvedValue(mockDb);
    (MediaLibrary.getAlbumAsync as jest.Mock) = jest.fn();
    (MediaLibrary.getAlbumsAsync as jest.Mock) = jest.fn();
    (MediaLibrary.getAssetsAsync as jest.Mock) = jest.fn();
  });

  describe('Album Progress Tracking Flow', () => {
    it('should track decisions across multiple albums correctly', async () => {
      const assetId = 'test-asset-123';
      const primaryAlbumId = 'album-1';

      // Mock the ID pair resolution
      const { getAssetIdPairByAnyId } = require('../db/helpers');
      getAssetIdPairByAnyId.mockResolvedValue({ dbId: assetId, mlId: 'ml-' + assetId });

      // Mock asset is in multiple albums: all-photos, album-1, album-2
      mockDb.getAllAsync.mockResolvedValueOnce([
        { album_id: 'all-photos' },
        { album_id: 'album-1' },
        { album_id: 'album-2' },
      ]);

      // Mock album fetches for progress updates
      (MediaLibrary.getAssetsAsync as jest.Mock).mockResolvedValue({
        assets: [],
        totalCount: 1000,
      });

      // Mock getCachedAlbum calls
      jest
        .spyOn(AlbumService, 'getCachedAlbum')
        .mockResolvedValueOnce({ id: 'album-1', title: 'Album 1', assetCount: 100 } as any)
        .mockResolvedValueOnce({ id: 'album-2', title: 'Album 2', assetCount: 50 } as any);

      // Mock count queries for each album
      mockDb.getFirstAsync
        .mockResolvedValueOnce({ count: 10 }) // all-photos decided count
        .mockResolvedValueOnce({ asset_id: 'prev-asset', decided_at: 123456 }) // all-photos last decided
        .mockResolvedValueOnce({ count: 5 }) // album-1 decided count
        .mockResolvedValueOnce({ asset_id: 'prev-asset', decided_at: 123456 }) // album-1 last decided
        .mockResolvedValueOnce({ count: 3 }) // album-2 decided count
        .mockResolvedValueOnce({ asset_id: 'prev-asset', decided_at: 123456 }); // album-2 last decided

      // Record a decision
      await AlbumService.recordAssetDecision(assetId, primaryAlbumId, 'keep');

      // Verify decision was recorded for all albums
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([
          expect.any(String),
          assetId,
          'all-photos',
          'keep',
          expect.any(Number),
        ])
      );
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([expect.any(String), assetId, 'album-1', 'keep', expect.any(Number)])
      );
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([expect.any(String), assetId, 'album-2', 'keep', expect.any(Number)])
      );

      // Verify progress was updated for all albums
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO album_progress'),
        expect.arrayContaining(['all-photos', 'All Photos', 'all', expect.any(Number), 10])
      );
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO album_progress'),
        expect.arrayContaining(['album-1', 'Album 1', expect.any(String), 100, 5])
      );
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO album_progress'),
        expect.arrayContaining(['album-2', 'Album 2', expect.any(String), 50, 3])
      );
    });

    it('should handle assets with no cached album memberships', async () => {
      const assetId = 'test-asset-456';
      const primaryAlbumId = 'album-primary';

      // Mock the ID pair resolution
      const { getAssetIdPairByAnyId } = require('../db/helpers');
      getAssetIdPairByAnyId.mockResolvedValue({ dbId: assetId, mlId: 'ml-' + assetId });

      // No cached memberships
      mockDb.getAllAsync.mockResolvedValueOnce([]);

      // Mock album fetch for primary album
      (MediaLibrary.getAssetsAsync as jest.Mock).mockResolvedValue({
        assets: [],
        totalCount: 2000,
      });

      jest
        .spyOn(AlbumService, 'getCachedAlbum')
        .mockResolvedValue({ id: 'album-primary', title: 'Primary Album', assetCount: 200 } as any);

      // Mock count queries for fallback albums
      mockDb.getFirstAsync
        .mockResolvedValueOnce({ count: 15 }) // all-photos decided count
        .mockResolvedValueOnce(null) // all-photos no last decided
        .mockResolvedValueOnce({ count: 8 }) // primary album decided count
        .mockResolvedValueOnce(null); // primary album no last decided

      await AlbumService.recordAssetDecision(assetId, primaryAlbumId, 'delete');

      // Should record for at least all-photos and primary album
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([
          expect.any(String),
          assetId,
          'all-photos',
          'delete',
          expect.any(Number),
        ])
      );
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([
          expect.any(String),
          assetId,
          'album-primary',
          'delete',
          expect.any(Number),
        ])
      );

      // Verify AlbumMembershipService.resolveAssetAlbums is called in background
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('Recording delete decision for asset')
      );
    });

    it('should correctly calculate progress percentages', async () => {
      const mockAlbums = [
        { id: 'album-1', title: 'Album 1', type: 'user' as const, assetCount: 100 },
        { id: 'album-2', title: 'Album 2', type: 'smart' as const, assetCount: 200 },
        { id: 'album-3', title: 'Album 3', type: 'user' as const, assetCount: 50 },
      ];

      const mockProgress = [
        {
          album_id: 'album-1',
          decided_assets: 25,
          last_decided_at: null,
          last_decided_asset_id: null,
        },
        {
          album_id: 'album-2',
          decided_assets: 150,
          last_decided_at: 123456,
          last_decided_asset_id: 'asset-x',
        },
        {
          album_id: 'album-3',
          decided_assets: 50,
          last_decided_at: 123457,
          last_decided_asset_id: 'asset-y',
        },
      ];

      jest.spyOn(AlbumService, 'fetchAlbums').mockResolvedValue(mockAlbums);
      jest
        .spyOn(AlbumService, 'getAlbumProgress')
        .mockResolvedValueOnce(mockProgress[0] as any)
        .mockResolvedValueOnce(mockProgress[1] as any)
        .mockResolvedValueOnce(mockProgress[2] as any);

      const result = await AlbumService.getAlbumsWithProgress();

      expect(result).toHaveLength(3);

      // Check progress percentages
      expect(result[0].progress.percentage).toBe(25); // 25/100 = 25%
      expect(result[0].progress.decidedCount).toBe(25);

      expect(result[1].progress.percentage).toBe(75); // 150/200 = 75%
      expect(result[1].progress.decidedCount).toBe(150);

      expect(result[2].progress.percentage).toBe(100); // 50/50 = 100%
      expect(result[2].progress.decidedCount).toBe(50);
    });

    it('should handle undo operations correctly', async () => {
      const assetId = 'test-asset-789';

      // Mock the ID pair resolution
      const { getAssetIdPairByAnyId } = require('../db/helpers');
      getAssetIdPairByAnyId.mockResolvedValue({ dbId: assetId, mlId: 'ml-' + assetId });

      // Mock getting affected albums - this query happens BEFORE the delete
      // It's looking for existing decisions that need to be removed
      mockDb.getAllAsync.mockResolvedValueOnce([
        { album_id: 'all-photos' },
        { album_id: 'album-1' },
      ]);

      (MediaLibrary.getAssetsAsync as jest.Mock).mockResolvedValue({
        assets: [],
        totalCount: 1500,
      });

      jest
        .spyOn(AlbumService, 'getCachedAlbum')
        .mockResolvedValue({ id: 'album-1', title: 'Album 1', assetCount: 100 } as any);

      // Mock runAsync to return success
      mockDb.runAsync.mockResolvedValue({ changes: 1 });

      // Mock count queries after removal
      mockDb.getFirstAsync
        .mockResolvedValueOnce({ count: 9 }) // all-photos new count
        .mockResolvedValueOnce(null) // all-photos no last decided after undo
        .mockResolvedValueOnce({ count: 4 }) // album-1 new count
        .mockResolvedValueOnce(null); // album-1 no last decided after undo

      await AlbumService.removeAssetDecision(assetId);

      // Verify decisions were removed
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        'DELETE FROM asset_decisions WHERE asset_id = ?',
        [assetId]
      );

      // Check if logger.error was called - might help debug
      if ((logger.error as jest.Mock).mock.calls.length > 0) {
        console.log('Error logged:', (logger.error as jest.Mock).mock.calls);
      }

      // Verify progress was updated
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO album_progress'),
        expect.arrayContaining(['all-photos', 'All Photos', 'all', expect.any(Number), 9])
      );
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO album_progress'),
        expect.arrayContaining(['album-1', 'Album 1', expect.any(String), 100, 4])
      );
    });
  });

  describe('Edge Cases', () => {
    it('should handle assets in no albums gracefully', async () => {
      const assetId = 'orphan-asset';

      // Mock the ID pair resolution
      const { getAssetIdPairByAnyId } = require('../db/helpers');
      getAssetIdPairByAnyId.mockResolvedValue({ dbId: assetId, mlId: 'ml-' + assetId });

      // No cached memberships and no primary album
      mockDb.getAllAsync.mockResolvedValueOnce([]);

      mockDb.getFirstAsync.mockResolvedValueOnce({ count: 100 }).mockResolvedValueOnce(null);

      (MediaLibrary.getAssetsAsync as jest.Mock).mockResolvedValue({
        assets: [],
        totalCount: 3000,
      });

      await AlbumService.recordAssetDecision(assetId, null, 'keep');

      // Should at least record for all-photos
      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([
          expect.any(String),
          assetId,
          'all-photos',
          'keep',
          expect.any(Number),
        ])
      );
    });

    it('should handle database failures gracefully', async () => {
      const assetId = 'test-asset';
      const error = new Error('Database locked');

      // Mock the ID pair resolution
      const { getAssetIdPairByAnyId } = require('../db/helpers');
      getAssetIdPairByAnyId.mockResolvedValue({ dbId: assetId, mlId: 'ml-' + assetId });

      mockDb.getAllAsync.mockRejectedValue(error);

      await AlbumService.recordAssetDecision(assetId, 'album-1', 'delete');

      expect(logger.error).toHaveBeenCalledWith('Failed to record asset decision:', error);
    });
  });
});
