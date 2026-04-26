import * as MediaLibrary from 'expo-media-library';
import * as ImageManipulator from 'expo-image-manipulator';
import { Skia } from '@shopify/react-native-skia';
import {
  getAssetsMissingBlurScan,
  updateBlurScores,
} from '../../db/helpers';
import { startBlurScan } from './blurScanner';

jest.mock('expo-media-library');
jest.mock('../../db/helpers');

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: 'jpeg' },
}));

jest.mock('@shopify/react-native-skia', () => ({
  Skia: {
    Data: { fromBase64: jest.fn((b64: string) => ({ __b64: b64 })) },
    Image: { MakeImageFromEncoded: jest.fn() },
  },
}));

jest.mock('react-native', () => ({
  InteractionManager: {
    runAfterInteractions: (cb: () => void) => {
      cb();
      return { cancel: jest.fn() };
    },
  },
  AppState: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
}));

jest.mock('../../lib/logger', () => ({
  logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const mockGetAssetInfo = MediaLibrary.getAssetInfoAsync as jest.Mock;
const mockManipulate = ImageManipulator.manipulateAsync as jest.Mock;
const mockMakeImage = Skia.Image.MakeImageFromEncoded as jest.Mock;
const mockGetMissing = getAssetsMissingBlurScan as jest.Mock;
const mockUpdateScores = updateBlurScores as jest.Mock;

const SHARP_WIDTH = 6;
const SHARP_HEIGHT = 6;

// RGBA checkerboard — each interior pixel is surrounded by its opposite,
// producing large-magnitude Laplacian values with high variance.
function sharpPixels(): Uint8Array {
  const pixels = new Uint8Array(SHARP_WIDTH * SHARP_HEIGHT * 4);
  for (let y = 0; y < SHARP_HEIGHT; y++) {
    for (let x = 0; x < SHARP_WIDTH; x++) {
      const base = (y * SHARP_WIDTH + x) * 4;
      const v = (x + y) % 2 === 0 ? 0 : 255;
      pixels[base] = v;
      pixels[base + 1] = v;
      pixels[base + 2] = v;
      pixels[base + 3] = 255;
    }
  }
  return pixels;
}

// Flat gray: Laplacian variance is exactly 0.
function flatPixels(): Uint8Array {
  const pixels = new Uint8Array(SHARP_WIDTH * SHARP_HEIGHT * 4);
  pixels.fill(128);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255; // alpha
  return pixels;
}

function mockImageFor(pixels: Uint8Array): unknown {
  return {
    width: () => SHARP_WIDTH,
    height: () => SHARP_HEIGHT,
    readPixels: () => pixels,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('startBlurScan', () => {
  it('scores rows and flags the ones below threshold as blurry', async () => {
    mockGetAssetInfo.mockImplementation(async (mlId: string) => ({
      localUri: `file:///p/${mlId}.jpg`,
    }));
    mockManipulate.mockResolvedValue({ base64: 'BASE64' });
    mockMakeImage
      .mockReturnValueOnce(mockImageFor(sharpPixels()))
      .mockReturnValueOnce(mockImageFor(flatPixels()));
    mockGetMissing
      .mockResolvedValueOnce([
        { id: 'db1', ml_id: 'a', uri: 'ph://a' },
        { id: 'db2', ml_id: 'b', uri: 'ph://b' },
      ])
      .mockResolvedValueOnce([]);

    const control = startBlurScan({ batchSize: 10, blurThreshold: 100 });
    const summary = await control.done;

    expect(summary.cancelled).toBe(false);
    expect(summary.scored).toBe(2);
    expect(summary.skipped).toBe(0);
    expect(mockUpdateScores).toHaveBeenCalledTimes(1);

    const payload = mockUpdateScores.mock.calls[0][0] as Array<{
      id: string;
      blur_score: number;
      is_blurry: 0 | 1;
    }>;
    expect(payload).toHaveLength(2);
    const [sharp, flat] = payload;
    expect(sharp.id).toBe('db1');
    expect(sharp.blur_score).toBeGreaterThan(100);
    expect(sharp.is_blurry).toBe(0);
    expect(flat.id).toBe('db2');
    expect(flat.blur_score).toBe(0);
    expect(flat.is_blurry).toBe(1);
  });

  it('skips rows whose Skia decode returns null', async () => {
    mockGetAssetInfo.mockResolvedValue({ localUri: 'file:///p/x.jpg' });
    mockManipulate.mockResolvedValue({ base64: 'BASE64' });
    mockMakeImage.mockReturnValue(null);
    mockGetMissing.mockResolvedValueOnce([
      { id: 'db1', ml_id: 'x', uri: 'ph://x' },
    ]);

    const control = startBlurScan({ batchSize: 1 });
    const summary = await control.done;

    expect(summary).toMatchObject({ scored: 0, skipped: 1, cancelled: false });
    expect(mockUpdateScores).not.toHaveBeenCalled();
  });

  it('skips rows whose base64 thumbnail is empty', async () => {
    mockGetAssetInfo.mockResolvedValue({ localUri: 'file:///p/x.jpg' });
    mockManipulate.mockResolvedValue({ base64: undefined });
    mockGetMissing.mockResolvedValueOnce([
      { id: 'db1', ml_id: 'x', uri: 'ph://x' },
    ]);

    const summary = await startBlurScan({ batchSize: 1 }).done;
    expect(summary).toMatchObject({ scored: 0, skipped: 1 });
  });

  it('cancels between batches', async () => {
    mockGetAssetInfo.mockResolvedValue({ localUri: 'file:///p/x.jpg' });
    mockManipulate.mockResolvedValue({ base64: 'BASE64' });
    mockMakeImage.mockReturnValue(mockImageFor(sharpPixels()));

    let call = 0;
    mockGetMissing.mockImplementation(async () => {
      call++;
      return call === 1 ? [{ id: 'db1', ml_id: 'a', uri: 'ph://a' }] : [];
    });

    const control = startBlurScan({ batchSize: 1 });
    queueMicrotask(() => control.cancel());
    const summary = await control.done;

    expect(summary.cancelled).toBe(true);
    // First batch may still have completed before cancel was observed;
    // we only require that no additional pages were requested.
    expect(call).toBeLessThanOrEqual(2);
  });
});
