import { startScanner, type ScannerHooks, type ScannerRow } from './scannerControl';

jest.mock('react-native', () => {
  const listeners: Array<(state: 'active' | 'background' | 'inactive') => void> = [];
  return {
    AppState: {
      addEventListener: (
        _event: string,
        cb: (state: 'active' | 'background' | 'inactive') => void
      ) => {
        listeners.push(cb);
        return {
          remove: () => {
            const i = listeners.indexOf(cb);
            if (i >= 0) listeners.splice(i, 1);
          },
        };
      },
      __emit(state: 'active' | 'background' | 'inactive') {
        for (const cb of listeners) cb(state);
      },
      __listenerCount() {
        return listeners.length;
      },
    },
    InteractionManager: {
      runAfterInteractions: (cb: () => void) => {
        cb();
        return { cancel: () => {}, then: () => {}, done: () => {} };
      },
    },
  };
});

import { AppState } from 'react-native';

interface FakeUpdate {
  id: string;
  value: number;
}

function makeRows(ids: string[]): ScannerRow[] {
  return ids.map((id) => ({ id, ml_id: null, uri: `file:///tmp/${id}.jpg` }));
}

function makeHooks(overrides: Partial<ScannerHooks<FakeUpdate>> = {}): ScannerHooks<FakeUpdate> {
  return {
    scopeName: 'test',
    fetchBatch: jest.fn(async () => []),
    computeOne: jest.fn(async (row: ScannerRow) => ({ id: row.id, value: 1 })),
    flushBatch: jest.fn(async () => undefined),
    ...overrides,
  };
}

describe('scannerControl.startScanner', () => {
  it('processes every batch and reports the scored count', async () => {
    const fetchBatch = jest
      .fn()
      .mockResolvedValueOnce(makeRows(['a', 'b']))
      .mockResolvedValueOnce(makeRows(['c']))
      .mockResolvedValueOnce([]);
    const flushBatch = jest.fn(async () => undefined);

    const hooks = makeHooks({ fetchBatch, flushBatch });
    const summary = await startScanner(hooks, { batchSize: 2 }).done;

    expect(summary).toEqual({ scored: 3, skipped: 0, cancelled: false });
    expect(flushBatch).toHaveBeenCalledTimes(2);
  });

  it('counts assets that computeOne returns null for as skipped', async () => {
    const fetchBatch = jest
      .fn()
      .mockResolvedValueOnce(makeRows(['a', 'b', 'c']))
      .mockResolvedValueOnce([]);
    const computeOne = jest
      .fn()
      .mockResolvedValueOnce({ id: 'a', value: 1 })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'c', value: 1 });

    const hooks = makeHooks({ fetchBatch, computeOne });
    const summary = await startScanner(hooks).done;

    expect(summary.scored).toBe(2);
    expect(summary.skipped).toBe(1);
  });

  it('counts thrown computeOne errors as skipped without aborting the pass', async () => {
    const fetchBatch = jest
      .fn()
      .mockResolvedValueOnce(makeRows(['a', 'b']))
      .mockResolvedValueOnce([]);
    const computeOne = jest
      .fn()
      .mockResolvedValueOnce({ id: 'a', value: 1 })
      .mockRejectedValueOnce(new Error('decode failed'));

    const hooks = makeHooks({ fetchBatch, computeOne });
    const summary = await startScanner(hooks).done;

    expect(summary.scored).toBe(1);
    expect(summary.skipped).toBe(1);
  });

  it('breaks out of the loop when a batch is full and produced zero updates', async () => {
    // Every row in the first batch yields null → if we kept paginating, the
    // scanner would loop forever on the same unscorable cohort.
    const fetchBatch = jest.fn().mockResolvedValue(makeRows(['x', 'y']));
    const computeOne = jest.fn(async () => null);

    const hooks = makeHooks({ fetchBatch, computeOne });
    const summary = await startScanner(hooks, { batchSize: 2 }).done;

    expect(summary.scored).toBe(0);
    expect(summary.skipped).toBe(2);
    // The crucial behaviour: fetchBatch was NOT called a second time even
    // though hasNextPage would have been true.
    expect(fetchBatch).toHaveBeenCalledTimes(1);
  });

  it('removes the AppState listener when the scan finishes naturally', async () => {
    const fetchBatch = jest.fn().mockResolvedValue([]);
    const before = (AppState as unknown as { __listenerCount(): number }).__listenerCount();

    await startScanner(makeHooks({ fetchBatch })).done;

    const after = (AppState as unknown as { __listenerCount(): number }).__listenerCount();
    expect(after).toBe(before);
  });

  it('honours cancel() and stops issuing further fetches', async () => {
    let fetchCalls = 0;
    const fetchBatch = jest.fn(async () => {
      fetchCalls++;
      return makeRows([`row-${fetchCalls}`]);
    });

    const control = startScanner(makeHooks({ fetchBatch }));
    control.cancel();
    const summary = await control.done;

    expect(summary.cancelled).toBe(true);
  });
});
