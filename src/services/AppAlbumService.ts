import { getDatabase } from '../db/migrate';
import { logger } from '../lib/logger';

export interface AppAlbum {
  id: string;
  title: string;
  created_at: number;
}

const FAVOURITES_ALBUM_ID = 'favourites_album';
const DEFAULT_ALBUM_SUGGESTIONS = [
  'Amigos',
  'Trips',
  'Family',
  'Work',
  'Memes',
  'Screenshots',
  'Recipes',
  'Inspiration',
];

export class AppAlbumService {
  static getAlbumSuggestions(): string[] {
    return DEFAULT_ALBUM_SUGGESTIONS;
  }

  static validateAlbumName(name: string): string | null {
    const trimmed = name.trim();
    if (!trimmed) return 'Album name is required';
    if (trimmed.length > 50) return 'Album name too long (max 50 characters)';
    // Prevent SQL injection attempts
    if (trimmed.includes(';') || trimmed.includes('--') || trimmed.includes('/*')) {
      return 'Album name contains invalid characters';
    }
    return null;
  }

  static async isNameTaken(name: string): Promise<boolean> {
    const db = await getDatabase();
    const result = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM custom_albums WHERE LOWER(title) = LOWER(?)',
      [name.trim()]
    );
    return (result?.count || 0) > 0;
  }

  static async ensureFavouritesAlbum(): Promise<AppAlbum> {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<AppAlbum>(
      'SELECT id, title, created_at FROM custom_albums WHERE id = ?',
      [FAVOURITES_ALBUM_ID]
    );

    if (existing) {
      return existing;
    }

    const createdAt = Date.now();
    await db.runAsync('INSERT INTO custom_albums (id, title, created_at) VALUES (?, ?, ?)', [
      FAVOURITES_ALBUM_ID,
      'Favourites',
      createdAt,
    ]);
    logger.info('Created Favourites album');
    return { id: FAVOURITES_ALBUM_ID, title: 'Favourites', created_at: createdAt };
  }

  static async createAlbum(title: string): Promise<AppAlbum> {
    // Validate name first
    const validationError = this.validateAlbumName(title);
    if (validationError) {
      throw new Error(validationError);
    }

    // Check for duplicates
    const isTaken = await this.isNameTaken(title);
    if (isTaken) {
      throw new Error('An album with this name already exists');
    }

    const db = await getDatabase();
    const id = `app_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const createdAt = Date.now();
    await db.runAsync('INSERT INTO custom_albums (id, title, created_at) VALUES (?, ?, ?)', [
      id,
      title.trim(),
      createdAt,
    ]);
    logger.info('Created app album', { id, title: title.trim() });
    return { id, title: title.trim(), created_at: createdAt };
  }

  static async listAlbums(): Promise<AppAlbum[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<AppAlbum>(
      'SELECT id, title, created_at FROM custom_albums ORDER BY created_at DESC'
    );
    return rows;
  }

  static async getAlbum(albumId: string): Promise<AppAlbum | null> {
    const db = await getDatabase();
    const album = await db.getFirstAsync<AppAlbum>(
      'SELECT id, title, created_at FROM custom_albums WHERE id = ?',
      [albumId]
    );
    return album || null;
  }

  static async addAssetToAlbum(albumId: string, assetId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'INSERT OR IGNORE INTO custom_album_items (album_id, asset_id, created_at) VALUES (?, ?, ?)',
      [albumId, assetId, Date.now()]
    );

    // Also add to favorites table if this is the Favourites album
    if (albumId === FAVOURITES_ALBUM_ID) {
      await db.runAsync('INSERT OR IGNORE INTO favorites (asset_id, created_at) VALUES (?, ?)', [
        assetId,
        Date.now(),
      ]);
    }
  }

  static async removeAssetFromAlbum(albumId: string, assetId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM custom_album_items WHERE album_id = ? AND asset_id = ?', [
      albumId,
      assetId,
    ]);

    // Also remove from favorites table if this is the Favourites album
    if (albumId === FAVOURITES_ALBUM_ID) {
      await db.runAsync('DELETE FROM favorites WHERE asset_id = ?', [assetId]);
    }
  }

  static async listAssets(albumId: string, limit = 200, offset = 0): Promise<string[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{ asset_id: string }>(
      'SELECT asset_id FROM custom_album_items WHERE album_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
      [albumId, limit, offset]
    );
    return rows.map((r) => r.asset_id);
  }

  static async countAssets(albumId: string): Promise<number> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) as c FROM custom_album_items WHERE album_id = ?',
      [albumId]
    );
    return row?.c || 0;
  }

  static async isAssetInAlbum(albumId: string, assetId: string): Promise<boolean> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) as c FROM custom_album_items WHERE album_id = ? AND asset_id = ?',
      [albumId, assetId]
    );
    return (row?.c || 0) > 0;
  }
}
