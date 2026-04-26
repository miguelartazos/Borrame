/**
 * Hook-level tests for useCompareSession.
 * Mocks the groups builder + DB seams; asserts queue load, pagination over
 * groups > 4, revalidation against intents on each page enter, batched
 * pending-count + single space-estimate refresh, and rollback semantics.
 */

import { act, renderHook, waitFor } from '@testing-library/react-native';

jest.mock('./groups', () => ({
  buildCompareGroups: jest.fn(),
  loadGroupAssets: jest.fn(),
  revalidateUndecided: jest.fn(),
}));

jest.mock('./telemetry', () => ({
  compareTelemetry: {
    opened: jest.fn(),
    pageCommitted: jest.fn(),
    pageSkipped: jest.fn(),
    undo: jest.fn(),
    chunkPerf: jest.fn(),
  },
}));

jest.mock('../../db', () => ({
  db: {
    withTransactionAsync: jest.fn(async (cb: () => Promise<void>) => {
      await cb();
    }),
  },
}));

jest.mock('../../db/helpers', () => ({
  addIntent: jest.fn(async () => undefined),
  markGroupSkipped: jest.fn(async () => undefined),
  pruneOldSkips: jest.fn(async () => undefined),
}));

import { useCompareSession } from './useCompareSession';
import { buildCompareGroups, loadGroupAssets, revalidateUndecided } from './groups';
import { compareTelemetry } from './telemetry';
import { db } from '../../db';
import { addIntent, markGroupSkipped } from '../../db/helpers';
import { usePendingStore } from '../../store/usePendingStore';

const mockedBuild = buildCompareGroups as jest.Mock;
const mockedLoadAssets = loadGroupAssets as jest.Mock;
const mockedRevalidate = revalidateUndecided as jest.Mock;
const mockedWithTx = db.withTransactionAsync as jest.Mock;
const mockedAddIntent = addIntent as jest.Mock;
const mockedMarkSkipped = markGroupSkipped as jest.Mock;

function asset(id: string, sizeBytes = 100) {
  return { id, uri: `ph://${id}`, size_bytes: sizeBytes, created_at: 1 };
}

const GROUP_2 = {
  id: 'sim:a',
  kind: 'similar' as const,
  memberIds: ['a', 'b'],
  estBytes: 0,
};

const GROUP_3 = {
  id: 'sim:p',
  kind: 'similar' as const,
  memberIds: ['p', 'q', 'r'],
  estBytes: 0,
};

// Six members so the screen splits into TWO pages of 4 + 2.
const GROUP_6 = {
  id: 'sim:big',
  kind: 'similar' as const,
  memberIds: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'],
  estBytes: 0,
};

beforeEach(() => {
  jest.clearAllMocks();
  // Pending store starts at zero so increment assertions are crisp.
  usePendingStore.setState({ pendingCount: 0, spaceEstimate: 0, lastUpdated: Date.now() });
  // Default revalidate: every input id survives.
  mockedRevalidate.mockImplementation(async (ids: string[]) => Array.from(ids));
});

describe('useCompareSession', () => {
  it('hydrates the first page of the first group on mount', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_2]);
    mockedLoadAssets.mockResolvedValueOnce([asset('a'), asset('b')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.assets.length).toBe(2));

    expect(result.current.page?.parentGroupId).toBe('sim:a');
    expect(result.current.page?.id).toBe('sim:a#0');
    expect(result.current.page?.memberIds).toEqual(['a', 'b']);
    expect(result.current.totalGroups).toBe(1);
    expect(result.current.currentOrdinal).toBe(1);
    expect(mockedRevalidate).toHaveBeenCalledWith(['a', 'b']);
  });

  it('emits compare_opened with bundleKey + queue length once the queue resolves', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_2, GROUP_3]);
    mockedLoadAssets.mockResolvedValueOnce([asset('a'), asset('b')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'duplicados' }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(compareTelemetry.opened).toHaveBeenCalledTimes(1);
    expect(compareTelemetry.opened).toHaveBeenCalledWith('duplicados', 2);
  });

  it('paginates a 6-member group into two pages of 4 + 2 across commits', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_6]);
    // Page 1 hydration (members 1..4).
    mockedLoadAssets.mockResolvedValueOnce([asset('m1'), asset('m2'), asset('m3'), asset('m4')]);
    // Page 2 hydration (members 5..6).
    mockedLoadAssets.mockResolvedValueOnce([asset('m5'), asset('m6')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));

    await waitFor(() => expect(result.current.page?.id).toBe('sim:big#0'));
    expect(result.current.page?.memberIds).toEqual(['m1', 'm2', 'm3', 'm4']);

    await act(async () => {
      await result.current.commit(['m2', 'm3']);
    });

    await waitFor(() => expect(result.current.page?.id).toBe('sim:big#4'));
    expect(result.current.page?.memberIds).toEqual(['m5', 'm6']);
    // Revalidate called once per page enter.
    expect(mockedRevalidate).toHaveBeenNthCalledWith(1, ['m1', 'm2', 'm3', 'm4']);
    expect(mockedRevalidate).toHaveBeenNthCalledWith(2, ['m5', 'm6']);
  });

  it('drops a page whose surviving members fell below 2 due to concurrent decisions', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_3, GROUP_2]);
    // First page revalidate returns only one survivor → page must auto-skip.
    mockedRevalidate
      .mockResolvedValueOnce(['p']) // GROUP_3 page 0 — drops to 1
      .mockResolvedValueOnce(['a', 'b']); // GROUP_2 page 0 — survives
    mockedLoadAssets.mockResolvedValueOnce([asset('a'), asset('b')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));

    await waitFor(() => expect(result.current.page?.parentGroupId).toBe('sim:a'));
    expect(result.current.page?.memberIds).toEqual(['a', 'b']);
  });

  it('commit writes one intent per delete-id inside withTransactionAsync and batches the pending counter', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_3]);
    mockedLoadAssets.mockResolvedValueOnce([asset('p'), asset('q'), asset('r')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));
    await waitFor(() => expect(result.current.assets.length).toBe(3));

    await act(async () => {
      const res = await result.current.commit(['q', 'r']);
      expect(res.committed).toBe(2);
    });

    expect(mockedWithTx).toHaveBeenCalledTimes(1);
    expect(mockedAddIntent).toHaveBeenCalledTimes(2);
    expect(mockedAddIntent).toHaveBeenCalledWith('q', 'delete');
    expect(mockedAddIntent).toHaveBeenCalledWith('r', 'delete');
    // Single batched setPendingCount: pendingCount went 0 → 2 in one assignment.
    expect(usePendingStore.getState().pendingCount).toBe(2);
  });

  it('commit with no delete ids is a no-op (no DB writes, no pending bump, no advance)', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_3, GROUP_2]);
    mockedLoadAssets.mockResolvedValueOnce([asset('p'), asset('q'), asset('r')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));
    await waitFor(() => expect(result.current.page?.parentGroupId).toBe('sim:p'));

    await act(async () => {
      const res = await result.current.commit([]);
      expect(res.committed).toBe(0);
    });

    expect(mockedWithTx).not.toHaveBeenCalled();
    expect(mockedAddIntent).not.toHaveBeenCalled();
    expect(usePendingStore.getState().pendingCount).toBe(0);
    expect(result.current.page?.parentGroupId).toBe('sim:p');
  });

  it('skip records the parent group id and advances past all remaining pages of that group', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_6, GROUP_2]);
    mockedLoadAssets
      .mockResolvedValueOnce([asset('m1'), asset('m2'), asset('m3'), asset('m4')])
      .mockResolvedValueOnce([asset('a'), asset('b')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));
    await waitFor(() => expect(result.current.page?.parentGroupId).toBe('sim:big'));

    await act(async () => {
      await result.current.skip();
    });

    expect(mockedMarkSkipped).toHaveBeenCalledWith('sim:big');
    await waitFor(() => expect(result.current.page?.parentGroupId).toBe('sim:a'));
    expect(result.current.currentOrdinal).toBe(2);
  });

  it('exposes page=null and empty assets once the queue is exhausted', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_2]);
    mockedLoadAssets.mockResolvedValueOnce([asset('a'), asset('b')]);

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));
    await waitFor(() => expect(result.current.page?.id).toBe('sim:a#0'));

    await act(async () => {
      await result.current.commit(['a']);
    });

    await waitFor(() => expect(result.current.page).toBeNull());
    expect(result.current.assets).toEqual([]);
    expect(result.current.totalGroups).toBe(1);
  });

  it('rolls back the transaction without bumping pending — and never reaches a "committed" state when addIntent throws', async () => {
    mockedBuild.mockResolvedValueOnce([GROUP_2]);
    mockedLoadAssets.mockResolvedValueOnce([asset('a'), asset('b')]);
    mockedAddIntent.mockRejectedValueOnce(new Error('disk full'));
    // Make withTransactionAsync surface the inner error like the real impl.
    mockedWithTx.mockImplementationOnce(async (cb: () => Promise<void>) => {
      await cb();
    });

    const { result } = renderHook(() => useCompareSession({ bundleKey: 'similares' }));
    await waitFor(() => expect(result.current.page?.id).toBe('sim:a#0'));

    await act(async () => {
      await expect(result.current.commit(['b'])).rejects.toThrow('disk full');
    });

    expect(usePendingStore.getState().pendingCount).toBe(0);
    // Page must NOT have advanced — we're still on the same page.
    expect(result.current.page?.id).toBe('sim:a#0');
  });
});
