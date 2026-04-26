import * as MediaLibrary from 'expo-media-library';
import { getAssetsMissingSize, updateAssetSizes } from '../../db/helpers';
import { startSizeBackfill } from './sizeBackfiller';

jest.mock('expo-media-library');
jest.mock('../../db/helpers');

const sizesByUri: Record<string, number | null> = {};

jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get size(): number | null {
      return sizesByUri[this.uri] ?? null;
    }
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
const mockGetMissing = getAssetsMissingSize as jest.Mock;
const mockUpdateSizes = updateAssetSizes as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(sizesByUri)) delete sizesByUri[k];
});

describe('startSizeBackfill', () => {
  it('backfills sizes for every row with a resolvable local uri', async () => {
    sizesByUri['file:///photos/a.jpg'] = 1_000_000;
    sizesByUri['file:///photos/b.jpg'] = 2_500_000;
    mockGetAssetInfo.mockImplementation(async (mlId: string) => ({
      localUri: `file:///photos/${mlId}.jpg`,
    }));
    mockGetMissing
      .mockResolvedValueOnce([
        { id: 'db1', ml_id: 'a', uri: 'ph://a' },
        { id: 'db2', ml_id: 'b', uri: 'ph://b' },
      ])
      .mockResolvedValueOnce([]);

    const control = startSizeBackfill({ batchSize: 10 });
    const summary = await control.done;

    expect(summary).toEqual({ updated: 2, skipped: 0, cancelled: false });
    expect(mockUpdateSizes).toHaveBeenCalledWith([
      { id: 'db1', size_bytes: 1_000_000 },
      { id: 'db2', size_bytes: 2_500_000 },
    ]);
  });

  it('skips rows whose size cannot be resolved and stops if a whole batch is unresolvable', async () => {
    mockGetAssetInfo.mockResolvedValue({ localUri: undefined });
    mockGetMissing.mockResolvedValue([
      { id: 'db1', ml_id: 'x', uri: 'ph://x' },
      { id: 'db2', ml_id: 'y', uri: 'ph://y' },
    ]);

    const control = startSizeBackfill({ batchSize: 10 });
    const summary = await control.done;

    expect(summary).toEqual({ updated: 0, skipped: 2, cancelled: false });
    expect(mockUpdateSizes).not.toHaveBeenCalled();
  });

  it('falls back to the file:// uri when getAssetInfoAsync rejects', async () => {
    sizesByUri['file:///local/c.jpg'] = 777;
    mockGetAssetInfo.mockRejectedValue(new Error('nope'));
    mockGetMissing
      .mockResolvedValueOnce([
        { id: 'db3', ml_id: 'c', uri: 'file:///local/c.jpg' },
      ])
      .mockResolvedValueOnce([]);

    const control = startSizeBackfill({ batchSize: 10 });
    const summary = await control.done;

    expect(summary.updated).toBe(1);
    expect(mockUpdateSizes).toHaveBeenCalledWith([
      { id: 'db3', size_bytes: 777 },
    ]);
  });

  it('stops fetching when cancelled between batches', async () => {
    sizesByUri['file:///photos/a.jpg'] = 1000;
    mockGetAssetInfo.mockImplementation(async (mlId: string) => ({
      localUri: `file:///photos/${mlId}.jpg`,
    }));

    let call = 0;
    mockGetMissing.mockImplementation(async () => {
      call++;
      if (call === 1) return [{ id: 'db1', ml_id: 'a', uri: 'ph://a' }];
      // After the first batch, the cancel has fired — this should never run.
      return [{ id: 'db2', ml_id: 'a', uri: 'ph://a' }];
    });

    const control = startSizeBackfill({ batchSize: 1 });
    // Cancel after the first batch has been queued but before the next one.
    queueMicrotask(() => control.cancel());
    const summary = await control.done;

    expect(summary.cancelled).toBe(true);
    expect(call).toBeLessThanOrEqual(1);
  });
});
