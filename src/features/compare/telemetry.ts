/**
 * Thin wrapper over the project's analytics surface so compare-screen
 * call-sites stay readable and the sampling for `compare_chunk_perf` is in
 * one place. The wrapper itself is sync — the analytics class already
 * gates on opt-in and uses a noop transport when off.
 */

import { analytics } from '../../lib/analytics';

const CHUNK_PERF_SAMPLE_RATE = 0.1; // 10 % of measurements

export const compareTelemetry = {
  opened(bundleKey: string, totalGroups: number): void {
    analytics.track('compare_opened', { bundleKey, totalGroups });
  },

  pageCommitted(args: {
    bundleKey: string;
    pageMemberCount: number;
    deleteCount: number;
    usedAutoKeeper: boolean;
    wallTimeMs: number;
  }): void {
    analytics.track('compare_page_committed', args);
  },

  pageSkipped(args: {
    bundleKey: string;
    pageMemberCount: number;
    wallTimeMs: number;
  }): void {
    analytics.track('compare_page_skipped', args);
  },

  undo(bundleKey: string, restoredCount: number): void {
    analytics.track('compare_undo', { bundleKey, restoredCount });
  },

  chunkPerf(entryCount: number, wallTimeMs: number, randomFn: () => number = Math.random): void {
    if (randomFn() >= CHUNK_PERF_SAMPLE_RATE) return;
    analytics.track('compare_chunk_perf', { entryCount, wallTimeMs });
  },
};

export const __testing = {
  CHUNK_PERF_SAMPLE_RATE,
};
