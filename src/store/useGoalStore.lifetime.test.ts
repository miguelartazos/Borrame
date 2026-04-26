import { renderHook, act } from '@testing-library/react-native';
import { LIFETIME_MILESTONES_BYTES, useGoalStore } from './useGoalStore';

jest.mock('../lib/formatters', () => ({
  getTodayUTC: jest.fn(() => '2026-04-25'),
  getYesterdayUTC: jest.fn(() => '2026-04-24'),
  getWeekNumber: jest.fn(() => 17),
}));

const ONE_GB = 1024 * 1024 * 1024;

function resetStore() {
  useGoalStore.setState({
    minutesPerDay: 15,
    targetMB: 100,
    currentStreak: 0,
    lastActiveDate: null,
    lastWeekNumber: 17,
    weeklyActivity: [false, false, false, false, false, false, false],
    todayMinutes: 0,
    todayFreedMB: 0,
    sessionStartTime: null,
    lifetimeFreedBytes: 0,
    lifetimeDeletedCount: 0,
    lastMilestoneCelebratedBytes: 0,
    lastConfettiDate: null,
    lastError: undefined,
  });
}

describe('useGoalStore.recordLifetimeFreed', () => {
  beforeEach(() => {
    resetStore();
  });

  it('accumulates lifetime bytes and count across multiple commits', () => {
    const { result } = renderHook(() => useGoalStore());

    act(() => {
      result.current.recordLifetimeFreed(500 * 1024 * 1024, 12);
    });
    act(() => {
      result.current.recordLifetimeFreed(250 * 1024 * 1024, 7);
    });

    expect(result.current.lifetimeFreedBytes).toBe(750 * 1024 * 1024);
    expect(result.current.lifetimeDeletedCount).toBe(19);
  });

  it('returns crossed milestone when accumulator first crosses 1 GB', () => {
    const { result } = renderHook(() => useGoalStore());

    let outcome: { crossedMilestoneBytes: number | null } | undefined;
    act(() => {
      outcome = result.current.recordLifetimeFreed(ONE_GB + 1024, 50);
    });

    expect(outcome?.crossedMilestoneBytes).toBe(LIFETIME_MILESTONES_BYTES[0]);
    expect(result.current.lastMilestoneCelebratedBytes).toBe(LIFETIME_MILESTONES_BYTES[0]);
  });

  it('does not re-celebrate the same milestone on subsequent commits', () => {
    const { result } = renderHook(() => useGoalStore());

    act(() => {
      result.current.recordLifetimeFreed(ONE_GB, 25);
    });
    expect(result.current.lastMilestoneCelebratedBytes).toBe(ONE_GB);

    let outcome: { crossedMilestoneBytes: number | null } | undefined;
    act(() => {
      outcome = result.current.recordLifetimeFreed(100 * 1024 * 1024, 5);
    });

    expect(outcome?.crossedMilestoneBytes).toBeNull();
  });

  it('returns the highest milestone crossed when a single delete leaps multiple tiers', () => {
    const { result } = renderHook(() => useGoalStore());

    let outcome: { crossedMilestoneBytes: number | null } | undefined;
    act(() => {
      outcome = result.current.recordLifetimeFreed(7 * ONE_GB, 200);
    });

    expect(outcome?.crossedMilestoneBytes).toBe(5 * ONE_GB);
    expect(result.current.lastMilestoneCelebratedBytes).toBe(5 * ONE_GB);
  });

  it('ignores zero or negative inputs without mutating totals', () => {
    const { result } = renderHook(() => useGoalStore());

    act(() => {
      useGoalStore.setState({ lifetimeFreedBytes: 100, lifetimeDeletedCount: 1 });
    });

    let outcome: { crossedMilestoneBytes: number | null } | undefined;
    act(() => {
      outcome = result.current.recordLifetimeFreed(-100, -5);
    });

    expect(outcome?.crossedMilestoneBytes).toBeNull();
    expect(result.current.lifetimeFreedBytes).toBe(100);
    expect(result.current.lifetimeDeletedCount).toBe(1);
  });

  it('treats non-finite bytes as zero contribution', () => {
    const { result } = renderHook(() => useGoalStore());

    act(() => {
      result.current.recordLifetimeFreed(Number.NaN, 3);
    });

    expect(result.current.lifetimeFreedBytes).toBe(0);
    expect(result.current.lifetimeDeletedCount).toBe(3);
  });
});
