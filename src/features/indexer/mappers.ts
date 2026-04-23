import * as MediaLibrary from 'expo-media-library';
import type { Asset } from '../../db/schema';

/**
 * Maps MediaLibrary assets to our internal Asset type
 */
export async function mapMediaLibraryAssets(mediaAssets: MediaLibrary.Asset[]): Promise<Asset[]> {
  return mediaAssets.map((mediaAsset) => ({
    id: mediaAsset.id,
    ml_id: mediaAsset.id,
    uri: mediaAsset.uri,
    filename: mediaAsset.filename,
    size_bytes: null, // MediaLibrary doesn't provide size directly
    width: mediaAsset.width,
    height: mediaAsset.height,
    created_at: mediaAsset.creationTime || Date.now(),
    is_screenshot: 0,
    is_blurry: 0,
    is_burst: 0,
    is_whatsapp: 0,
    is_video: mediaAsset.mediaType === MediaLibrary.MediaType.video ? 1 : 0,
    duration_ms: mediaAsset.duration ? Math.round(mediaAsset.duration * 1000) : undefined,
    mime_type: undefined,
    content_hash: undefined,
  }));
}

/**
 * Maps a single MediaLibrary asset to our internal Asset type
 */
export function mapMediaLibraryAsset(mediaAsset: MediaLibrary.Asset): Asset {
  return {
    id: mediaAsset.id,
    ml_id: mediaAsset.id,
    uri: mediaAsset.uri,
    filename: mediaAsset.filename,
    size_bytes: null,
    width: mediaAsset.width,
    height: mediaAsset.height,
    created_at: mediaAsset.creationTime || Date.now(),
    is_screenshot: 0,
    is_blurry: 0,
    is_burst: 0,
    is_whatsapp: 0,
    is_video: mediaAsset.mediaType === MediaLibrary.MediaType.video ? 1 : 0,
    duration_ms: mediaAsset.duration ? Math.round(mediaAsset.duration * 1000) : undefined,
    mime_type: undefined,
    content_hash: undefined,
  };
}
