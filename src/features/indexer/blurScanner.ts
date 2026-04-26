import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Skia } from '@shopify/react-native-skia';
import { getAssetsMissingBlurScan, updateBlurScores, type BlurScanUpdate } from '../../db/helpers';
import { laplacianVariance, rgbaToGrayscale } from '../../lib/laplacian';
import { startScanner, type ScannerControl, type ScannerSummary } from './scannerControl';

const THUMB_SIZE = 128;
const JPEG_QUALITY = 0.6;

// Empirical default — Laplacian variance of a 128px grayscale downsample.
// Callers can override via startBlurScan({ blurThreshold }).
const DEFAULT_BLUR_THRESHOLD = 100;

export type BlurScanControl = ScannerControl;
export type BlurScanSummary = ScannerSummary;

async function scoreSingleAsset(localUri: string): Promise<number | null> {
  // Downsample first — a 12MP JPEG would decode to ~48MB of RGBA on device.
  const manipulated = await manipulateAsync(localUri, [{ resize: { width: THUMB_SIZE } }], {
    compress: JPEG_QUALITY,
    format: SaveFormat.JPEG,
    base64: true,
  });
  if (!manipulated.base64) return null;

  const data = Skia.Data.fromBase64(manipulated.base64);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) return null;

  const width = image.width();
  const height = image.height();
  const pixels = image.readPixels();
  if (!pixels || !(pixels instanceof Uint8Array)) return null;

  const gray = rgbaToGrayscale(pixels);
  return laplacianVariance(gray, width, height);
}

export function startBlurScan(
  options: { batchSize?: number; blurThreshold?: number } = {}
): BlurScanControl {
  const threshold = options.blurThreshold ?? DEFAULT_BLUR_THRESHOLD;
  return startScanner<BlurScanUpdate>(
    {
      scopeName: 'blur scan',
      fetchBatch: getAssetsMissingBlurScan,
      async computeOne(row, localUri) {
        const score = await scoreSingleAsset(localUri);
        if (score === null) return null;
        return {
          id: row.id,
          blur_score: score,
          is_blurry: score < threshold ? 1 : 0,
        };
      },
      flushBatch: updateBlurScores,
    },
    { batchSize: options.batchSize }
  );
}
