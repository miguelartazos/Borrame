/**
 * Unit tests for the extracted per-page overlay state hook.
 * No DB seam — pure local state — so no mocks beyond renderHook.
 */

import { act, renderHook } from '@testing-library/react-native';
import { useGroupOverlays } from './useGroupOverlays';

const MEMBERS = ['a', 'b', 'c', 'd'];

describe('useGroupOverlays', () => {
  it('initialises every member to overlay "none" with zero deletes', () => {
    const { result } = renderHook(() => useGroupOverlays(MEMBERS));
    expect(result.current.overlays).toEqual({ a: 'none', b: 'none', c: 'none', d: 'none' });
    expect(result.current.deleteIds).toEqual([]);
    expect(result.current.markedCount).toBe(0);
  });

  it('toggleDelete flips none ↔ delete and updates deleteIds + count', () => {
    const { result } = renderHook(() => useGroupOverlays(MEMBERS));

    act(() => result.current.toggleDelete('b'));
    expect(result.current.overlays.b).toBe('delete');
    expect(result.current.deleteIds).toEqual(['b']);
    expect(result.current.markedCount).toBe(1);

    act(() => result.current.toggleDelete('b'));
    expect(result.current.overlays.b).toBe('none');
    expect(result.current.markedCount).toBe(0);
  });

  it('toggleDelete on an unknown id is a no-op (returns the same object reference)', () => {
    const { result } = renderHook(() => useGroupOverlays(MEMBERS));
    const before = result.current.overlays;
    act(() => result.current.toggleDelete('nonexistent'));
    expect(result.current.overlays).toBe(before);
  });

  it('markKeeper sets the target as keeper and the rest as delete', () => {
    const { result } = renderHook(() => useGroupOverlays(MEMBERS));
    act(() => result.current.markKeeper('a'));
    expect(result.current.overlays).toEqual({
      a: 'keeper',
      b: 'delete',
      c: 'delete',
      d: 'delete',
    });
    expect(result.current.markedCount).toBe(3);
  });

  it('markKeeper on the existing keeper resets the whole page to none', () => {
    const { result } = renderHook(() => useGroupOverlays(MEMBERS));
    act(() => result.current.markKeeper('a'));
    act(() => result.current.markKeeper('a'));
    expect(result.current.overlays).toEqual({ a: 'none', b: 'none', c: 'none', d: 'none' });
    expect(result.current.markedCount).toBe(0);
  });

  it('toggleDelete while a keeper is active resets to a fresh single-delete state', () => {
    const { result } = renderHook(() => useGroupOverlays(MEMBERS));
    act(() => result.current.markKeeper('a'));
    act(() => result.current.toggleDelete('c'));
    expect(result.current.overlays).toEqual({
      a: 'none',
      b: 'none',
      c: 'delete',
      d: 'none',
    });
  });

  it('handles a 2-member page (the smallest valid compare page)', () => {
    const { result } = renderHook(() => useGroupOverlays(['x', 'y']));
    act(() => result.current.markKeeper('x'));
    expect(result.current.overlays).toEqual({ x: 'keeper', y: 'delete' });
    expect(result.current.deleteIds).toEqual(['y']);
  });

  it('seeds keeper + delete when initialKeeperId is a member of the page', () => {
    const { result } = renderHook(() =>
      useGroupOverlays(MEMBERS, { initialKeeperId: 'b' })
    );
    expect(result.current.overlays).toEqual({
      a: 'delete',
      b: 'keeper',
      c: 'delete',
      d: 'delete',
    });
    expect(result.current.deleteIds).toEqual(['a', 'c', 'd']);
    expect(result.current.markedCount).toBe(3);
  });

  it('falls back to all-none when initialKeeperId is not in the page', () => {
    const { result } = renderHook(() =>
      useGroupOverlays(MEMBERS, { initialKeeperId: 'not_a_member' })
    );
    expect(result.current.overlays).toEqual({ a: 'none', b: 'none', c: 'none', d: 'none' });
  });

  it('falls back to all-none when initialKeeperId is null', () => {
    const { result } = renderHook(() =>
      useGroupOverlays(MEMBERS, { initialKeeperId: null })
    );
    expect(result.current.overlays).toEqual({ a: 'none', b: 'none', c: 'none', d: 'none' });
  });

  it('still allows the user to override the auto-suggested keeper via long-press', () => {
    const { result } = renderHook(() =>
      useGroupOverlays(MEMBERS, { initialKeeperId: 'a' })
    );
    act(() => result.current.markKeeper('c'));
    expect(result.current.overlays).toEqual({
      a: 'delete',
      b: 'delete',
      c: 'keeper',
      d: 'delete',
    });
  });
});
