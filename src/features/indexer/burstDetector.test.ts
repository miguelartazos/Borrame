import { detectBursts } from './burstDetector';
import { getDatabase } from '../../db/migrate';

jest.mock('../../db/migrate', () => {
  const runAsync = jest.fn();
  return {
    getDatabase: jest.fn(async () => ({ runAsync })),
    // Expose the inner mock so tests can assert on its calls.
    __runAsync: runAsync,
  };
});

jest.mock('../../lib/logger', () => ({
  logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const runAsync = (
  jest.requireMock('../../db/migrate') as { __runAsync: jest.Mock }
).__runAsync;
// Keep the import referenced so the module is actually loaded under the mock.
void getDatabase;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('detectBursts', () => {
  it('uses the default 2 s window and reports rows marked', async () => {
    runAsync.mockResolvedValue({ changes: 7 });
    const summary = await detectBursts();
    expect(summary).toEqual({ marked: 7 });
    const [sql, params] = runAsync.mock.calls[0];
    expect(sql).toMatch(/UPDATE assets[\s\S]*SET is_burst = 1/);
    expect(sql).toMatch(/ABS\(a\.created_at - b\.created_at\) <= \?/);
    expect(params).toEqual([2000]);
  });

  it('honors a custom window', async () => {
    runAsync.mockResolvedValue({ changes: 2 });
    await detectBursts({ windowMs: 500 });
    expect(runAsync.mock.calls[0][1]).toEqual([500]);
  });

  it('excludes videos from the cluster join', async () => {
    runAsync.mockResolvedValue({ changes: 0 });
    await detectBursts();
    const sql = runAsync.mock.calls[0][0] as string;
    expect(sql).toMatch(/a\.is_video IS NULL OR a\.is_video = 0/);
    expect(sql).toMatch(/b\.is_video IS NULL OR b\.is_video = 0/);
  });

  it('avoids re-marking rows that are already flagged', async () => {
    runAsync.mockResolvedValue({ changes: 0 });
    await detectBursts();
    expect(runAsync.mock.calls[0][0]).toMatch(/is_burst IS NULL OR is_burst = 0/);
  });

  it('returns 0 and logs a warning when the UPDATE throws', async () => {
    runAsync.mockRejectedValue(new Error('no such column'));
    const summary = await detectBursts();
    expect(summary).toEqual({ marked: 0 });
  });

  it('reports 0 when the driver reports undefined changes', async () => {
    runAsync.mockResolvedValue({});
    const summary = await detectBursts();
    expect(summary).toEqual({ marked: 0 });
  });
});
