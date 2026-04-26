jest.mock('../../lib/analytics', () => ({
  analytics: { track: jest.fn() },
}));

import { compareTelemetry, __testing } from './telemetry';
import { analytics } from '../../lib/analytics';

const mockedTrack = analytics.track as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('compareTelemetry', () => {
  it('forwards opened with bundleKey + totalGroups', () => {
    compareTelemetry.opened('similares', 12);
    expect(mockedTrack).toHaveBeenCalledWith('compare_opened', {
      bundleKey: 'similares',
      totalGroups: 12,
    });
  });

  it('forwards pageCommitted with full payload shape', () => {
    compareTelemetry.pageCommitted({
      bundleKey: 'duplicados',
      pageMemberCount: 4,
      deleteCount: 3,
      usedAutoKeeper: true,
      wallTimeMs: 1234,
    });
    expect(mockedTrack).toHaveBeenCalledWith('compare_page_committed', {
      bundleKey: 'duplicados',
      pageMemberCount: 4,
      deleteCount: 3,
      usedAutoKeeper: true,
      wallTimeMs: 1234,
    });
  });

  it('forwards pageSkipped with payload', () => {
    compareTelemetry.pageSkipped({ bundleKey: 'rafaga', pageMemberCount: 3, wallTimeMs: 800 });
    expect(mockedTrack).toHaveBeenCalledWith('compare_page_skipped', {
      bundleKey: 'rafaga',
      pageMemberCount: 3,
      wallTimeMs: 800,
    });
  });

  it('forwards undo', () => {
    compareTelemetry.undo('similares', 2);
    expect(mockedTrack).toHaveBeenCalledWith('compare_undo', {
      bundleKey: 'similares',
      restoredCount: 2,
    });
  });

  it('chunkPerf emits when the rng returns less than the sample rate', () => {
    const rng = () => 0.05; // < 0.1
    compareTelemetry.chunkPerf(50_000, 312, rng);
    expect(mockedTrack).toHaveBeenCalledWith('compare_chunk_perf', {
      entryCount: 50_000,
      wallTimeMs: 312,
    });
  });

  it('chunkPerf is dropped when the rng returns at or above the sample rate', () => {
    const rng = () => __testing.CHUNK_PERF_SAMPLE_RATE; // boundary
    compareTelemetry.chunkPerf(10, 5, rng);
    expect(mockedTrack).not.toHaveBeenCalled();
  });
});
