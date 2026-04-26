import { AlbumService } from './albumService';
import { getDatabase } from '../db/migrate';
import * as MediaLibrary from 'expo-media-library';
import { logger } from '../lib/logger';

jest.mock('../db/migrate');
jest.mock('expo-media-library', () => ({
  getAlbumAsync: jest.fn(),
  getAlbumsAsync: jest.fn(),
  getAssetsAsync: jest.fn(),
}));
jest.mock('../lib/logger');

describe('AlbumService', () => {
  const mockDb = {
    getFirstAsync: jest.fn(),
    getAllAsync: jest.fn(),
    runAsync: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (getDatabase as jest.Mock).mockResolvedValue(mockDb);
  });

  describe('getAlbumProgress', () => {
    it('should return album progress from database', async () => {
      const mockProgress = {
        album_id: 'test-album',
        album_title: 'Test Album',
        album_type: 'user',
        total_assets: 100,
        decided_assets: 50,
        last_decided_asset_id: 'asset-123',
        last_decided_at: Date.now(),
        updated_at: Date.now(),
      };

      mockDb.getFirstAsync.mockResolvedValue(mockProgress);

      const result = await AlbumService.getAlbumProgress('test-album');

      expect(mockDb.getFirstAsync).toHaveBeenCalledWith(
        'SELECT * FROM album_progress WHERE album_id = ?',
        ['test-album']
      );
      expect(result).toEqual(mockProgress);
    });

    it('should return null if no progress exists', async () => {
      mockDb.getFirstAsync.mockResolvedValue(null);

      const result = await AlbumService.getAlbumProgress('non-existent');

      expect(result).toBeNull();
    });

    it('should handle database errors gracefully', async () => {
      const error = new Error('Database error');
      mockDb.getFirstAsync.mockRejectedValue(error);

      const result = await AlbumService.getAlbumProgress('test-album');

      expect(logger.error).toHaveBeenCalledWith('Failed to get album progress:', error);
      expect(result).toBeNull();
    });
  });

  describe('recordAssetDecision', () => {
    it('should record a keep decision', async () => {
      const assetId = 'asset-123';
      const albumId = 'album-456';
      const decision = 'keep';

      mockDb.runAsync.mockResolvedValue({});
      (MediaLibrary.getAlbumAsync as jest.Mock).mockResolvedValue({
        id: albumId,
        title: 'Test Album',
        assetCount: 100,
      });
      mockDb.getFirstAsync.mockResolvedValue({ count: 10 });

      await AlbumService.recordAssetDecision(assetId, albumId, decision);

      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([expect.any(String), assetId, albumId, decision, expect.any(Number)])
      );
    });

    it('should record a delete decision', async () => {
      const assetId = 'asset-789';
      const albumId = 'album-012';
      const decision = 'delete';

      mockDb.runAsync.mockResolvedValue({});
      (MediaLibrary.getAlbumAsync as jest.Mock).mockResolvedValue({
        id: albumId,
        title: 'Another Album',
        assetCount: 50,
      });
      mockDb.getFirstAsync.mockResolvedValue({ count: 5 });

      await AlbumService.recordAssetDecision(assetId, albumId, decision);

      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO asset_decisions'),
        expect.arrayContaining([expect.any(String), assetId, albumId, decision, expect.any(Number)])
      );
    });

    it('should handle errors gracefully', async () => {
      const error = new Error('Database error');
      mockDb.runAsync.mockRejectedValue(error);

      await AlbumService.recordAssetDecision('asset-123', 'album-456', 'keep');

      expect(logger.error).toHaveBeenCalledWith('Failed to record asset decision:', error);
    });
  });

  describe('updateAlbumProgress', () => {
    it('should update album progress with correct calculations', async () => {
      const albumId = 'test-album';
      const albumTitle = 'Test Album';
      const albumType = 'user';
      const totalAssets = 100;

      mockDb.getFirstAsync
        .mockResolvedValueOnce({ count: 25 }) // decided count
        .mockResolvedValueOnce({ asset_id: 'last-asset', decided_at: 1234567890 }); // last decided

      await AlbumService.updateAlbumProgress(albumId, albumTitle, albumType, totalAssets);

      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO album_progress'),
        expect.arrayContaining([
          albumId,
          albumTitle,
          albumType,
          totalAssets,
          25,
          'last-asset',
          1234567890,
          expect.any(Number),
        ])
      );
    });

    it('should handle albums with no decisions', async () => {
      mockDb.getFirstAsync.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce(null);

      await AlbumService.updateAlbumProgress('empty-album', 'Empty Album', 'smart', 50);

      expect(mockDb.runAsync).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO album_progress'),
        expect.arrayContaining([
          'empty-album',
          'Empty Album',
          'smart',
          50,
          0,
          null,
          null,
          expect.any(Number),
        ])
      );
    });
  });

  describe('getAlbumsWithProgress', () => {
    it('should calculate progress percentage correctly', async () => {
      const mockAlbums = [
        { id: 'album-1', title: 'Album 1', type: 'user' as const, assetCount: 100 },
        { id: 'album-2', title: 'Album 2', type: 'smart' as const, assetCount: 50 },
      ];

      const mockProgress1 = {
        album_id: 'album-1',
        decided_assets: 50,
        last_decided_at: 1234567890,
        last_decided_asset_id: 'asset-1',
      };

      const mockProgress2 = {
        album_id: 'album-2',
        decided_assets: 25,
        last_decided_at: 1234567891,
        last_decided_asset_id: 'asset-2',
      };

      jest.spyOn(AlbumService, 'fetchAlbums').mockResolvedValue(mockAlbums);
      jest
        .spyOn(AlbumService, 'getAlbumProgress')
        .mockResolvedValueOnce(mockProgress1 as any)
        .mockResolvedValueOnce(mockProgress2 as any);

      const result = await AlbumService.getAlbumsWithProgress();

      expect(result).toHaveLength(2);
      expect(result[0].progress.percentage).toBe(50); // 50/100 = 50%
      expect(result[1].progress.percentage).toBe(50); // 25/50 = 50%
      expect(result[0].progress.decidedCount).toBe(50);
      expect(result[1].progress.decidedCount).toBe(25);
    });

    it('should handle albums with zero assets', async () => {
      const mockAlbums = [
        { id: 'empty-album', title: 'Empty', type: 'user' as const, assetCount: 0 },
      ];

      jest.spyOn(AlbumService, 'fetchAlbums').mockResolvedValue(mockAlbums);
      jest.spyOn(AlbumService, 'getAlbumProgress').mockResolvedValue(null);

      const result = await AlbumService.getAlbumsWithProgress();

      expect(result[0].progress.percentage).toBe(0);
      expect(result[0].progress.decidedCount).toBe(0);
    });
  });

  describe('determineAlbumType', () => {
    it('should identify All Photos as "all" type', () => {
      const result = AlbumService.determineAlbumType('All Photos');
      expect(result).toBe('all');
    });

    it('should identify smart albums correctly', () => {
      const smartAlbums = ['Favorites', 'Selfies', 'Screenshots', 'Videos'];
      smartAlbums.forEach((title) => {
        const result = AlbumService.determineAlbumType(title);
        expect(result).toBe('smart');
      });
    });

    it('should identify user albums correctly', () => {
      const userAlbums = ['Vacation 2024', 'My Custom Album', 'Family Photos'];
      userAlbums.forEach((title) => {
        const result = AlbumService.determineAlbumType(title);
        expect(result).toBe('user');
      });
    });
  });
});
