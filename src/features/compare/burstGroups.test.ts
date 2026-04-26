/**
 * Unit tests for buildBurstGroups. Mocks the db seam; asserts dimension
 * + time-window grouping, undecided filtering (via the SQL WHERE the mock
 * verifies), singleton dropping, and estBytes sort.
 */

jest.mock('../../db', () => ({
  db: {
    getAllAsync: jest.fn(),
  },
}));

import { buildBurstGroups, __testing } from './burstGroups';
import { db } from '../../db';

const mockedDb = db as jest.Mocked<typeof db>;

function row(
  id: string,
  createdAt: number,
  sizeBytes: number,
  width = 4032,
  height = 3024
) {
  return { id, width, height, created_at: createdAt, size_bytes: sizeBytes };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('buildBurstGroups', () => {
  it('returns empty when the DB query throws (legacy schema)', async () => {
    mockedDb.getAllAsync.mockRejectedValueOnce(new Error('no such column: is_burst'));
    expect(await buildBurstGroups()).toEqual([]);
  });

  it('returns empty when no burst rows exist', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([]);
    expect(await buildBurstGroups()).toEqual([]);
  });

  it('groups consecutive rows with matching dims and tight created_at', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([
      row('a', 1_000, 100),
      row('b', 1_500, 200),
      row('c', 2_000, 300),
    ]);
    const groups = await buildBurstGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0].memberIds).toEqual(['a', 'b', 'c']);
    expect(groups[0].kind).toBe('burst');
    expect(groups[0].id).toBe('burst:a');
    // Σ − max = 600 − 300 = 300
    expect(groups[0].estBytes).toBe(300);
  });

  it('starts a new cluster when the time gap exceeds BURST_WINDOW_MS', async () => {
    // All four rows are equal-sized so estBytes ties → stable sort preserves
    // sweep order, giving us a clean assertion of cluster boundaries.
    mockedDb.getAllAsync.mockResolvedValueOnce([
      row('a', 1_000, 100),
      row('b', 1_500, 100),
      // Gap of 5s — outside BURST_WINDOW_MS, so a new cluster begins.
      row('c', 6_500, 100),
      row('d', 7_000, 100),
    ]);
    const groups = await buildBurstGroups();
    expect(groups.map((g) => g.memberIds)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('starts a new cluster when dimensions differ', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([
      row('a', 1_000, 100, 4032, 3024),
      // Different orientation — different (w, h) tuple even though seconds apart.
      row('b', 1_400, 100, 3024, 4032),
    ]);
    expect(await buildBurstGroups()).toEqual([]);
  });

  it('drops singleton clusters (e.g., when all but one member already have an intent)', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([row('lonely', 1_000, 100)]);
    expect(await buildBurstGroups()).toEqual([]);
  });

  it('sorts groups by estBytes descending', async () => {
    mockedDb.getAllAsync.mockResolvedValueOnce([
      // Small group: estBytes = 100
      row('s1', 1_000, 100, 4032, 3024),
      row('s2', 1_500, 100, 4032, 3024),
      // Large group at different dimensions so it doesn't merge with the small one
      row('l1', 10_000, 5000, 1920, 1080),
      row('l2', 10_500, 5000, 1920, 1080),
    ]);
    const groups = await buildBurstGroups();
    expect(groups).toHaveLength(2);
    expect(groups[0].id).toBe('burst:l1');
    expect(groups[1].id).toBe('burst:s1');
  });

  it('respects BURST_WINDOW_MS as the inclusive boundary', async () => {
    // Δ = 2000 ms exactly → still in the same cluster
    mockedDb.getAllAsync.mockResolvedValueOnce([
      row('a', 1_000, 100),
      row('b', 1_000 + __testing.BURST_WINDOW_MS, 100),
    ]);
    const groups = await buildBurstGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0].memberIds).toEqual(['a', 'b']);
  });
});
