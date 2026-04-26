import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Skia } from '@shopify/react-native-skia';
import { getAssetsMissingPhash, updatePhashes, type PhashUpdate } from '../../db/helpers';
import { dhashFromRgba9x8, DHASH_GRID_HEIGHT, DHASH_GRID_WIDTH } from '../../lib/dhash';
import { startScanner, type ScannerControl, type ScannerSummary } from './scannerControl';

// Render at the dHash grid size directly so Skia hands us exactly the pixel
// matrix we hash. expo-image-manipulator preserves aspect ratio when only
// width is given, so we resize twice (width then height) to lock the shape.
const THUMB_WIDTH = DHASH_GRID_WIDTH;
const THUMB_HEIGHT = DHASH_GRID_HEIGHT;
const JPEG_QUALITY = 0.6;

export type PhashScanControl = ScannerControl;
export type PhashScanSummary = ScannerSummary;

async function hashSingleAsset(localUri: string): Promise<string | null> {
  // Two-step resize: first lock the width, then lock the height so we end
  // up with an exact 9x8 source regardless of the original aspect ratio.
  const manipulated = await manipulateAsync(
    localUri,
    [{ resize: { width: THUMB_WIDTH } }, { resize: { height: THUMB_HEIGHT } }],
    { compress: JPEG_QUALITY, format: SaveFormat.JPEG, base64: true }
  );
  if (!manipulated.base64) return null;

  const data = Skia.Data.fromBase64(manipulated.base64);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) return null;

  const width = image.width();
  const height = image.height();
  const pixels = image.readPixels();
  if (!pixels || !(pixels instanceof Uint8Array)) return null;

  // The downsampled image may not land exactly on 9x8 due to JPEG metadata or
  // odd source dimensions — bail rather than hash a wrong-shape buffer.
  if (width !== THUMB_WIDTH || height !== THUMB_HEIGHT) return null;
  if (pixels.length !== THUMB_WIDTH * THUMB_HEIGHT * 4) return null;

  return dhashFromRgba9x8(pixels);
}

export function startPhashScan(options: { batchSize?: number } = {}): PhashScanControl {
  return startScanner<PhashUpdate>(
    {
      scopeName: 'phash scan',
      fetchBatch: getAssetsMissingPhash,
      async computeOne(row, localUri) {
        const phash = await hashSingleAsset(localUri);
        if (phash === null) return null;
        return { id: row.id, phash };
      },
      flushBatch: updatePhashes,
    },
    { batchSize: options.batchSize }
  );
}
