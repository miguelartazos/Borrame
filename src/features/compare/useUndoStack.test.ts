import { act, renderHook } from '@testing-library/react-native';
import { useUndoStack, type UndoEntry } from './useUndoStack';

const PUSHED = { bundleKey: 'similares', deleteIds: ['a', 'b'] };

describe('useUndoStack', () => {
  it('starts with pending=null', () => {
    const { result } = renderHook(() => useUndoStack());
    expect(result.current.pending).toBeNull();
  });

  it('push sets pending with the input shape and a fresh committedAt timestamp', () => {
    const before = Date.now();
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push(PUSHED));
    const after = Date.now();
    expect(result.current.pending).not.toBeNull();
    const pending = result.current.pending as UndoEntry;
    expect(pending.bundleKey).toBe(PUSHED.bundleKey);
    expect(pending.deleteIds).toEqual(PUSHED.deleteIds);
    expect(pending.committedAt).toBeGreaterThanOrEqual(before);
    expect(pending.committedAt).toBeLessThanOrEqual(after);
  });

  it('push overwrites the previous entry — single-slot semantics', () => {
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push({ bundleKey: 'similares', deleteIds: ['old'] }));
    act(() => result.current.push({ bundleKey: 'duplicados', deleteIds: ['new1', 'new2'] }));
    const pending = result.current.pending as UndoEntry;
    expect(pending.bundleKey).toBe('duplicados');
    expect(pending.deleteIds).toEqual(['new1', 'new2']);
  });

  it('pop returns the entry AND clears pending in the same render', () => {
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push(PUSHED));
    let popped: UndoEntry | null = null;
    act(() => {
      popped = result.current.pop();
    });
    expect(popped).not.toBeNull();
    expect((popped as unknown as UndoEntry).deleteIds).toEqual(['a', 'b']);
    expect(result.current.pending).toBeNull();
  });

  it('pop after clear returns null', () => {
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push(PUSHED));
    act(() => result.current.clear());
    let popped: UndoEntry | null = PUSHED as unknown as UndoEntry; // sentinel
    act(() => {
      popped = result.current.pop();
    });
    expect(popped).toBeNull();
  });

  it('pop on an empty stack returns null', () => {
    const { result } = renderHook(() => useUndoStack());
    let popped: UndoEntry | null = PUSHED as unknown as UndoEntry; // sentinel
    act(() => {
      popped = result.current.pop();
    });
    expect(popped).toBeNull();
    expect(result.current.pending).toBeNull();
  });

  it('clear is idempotent — repeated calls on an empty stack do not throw', () => {
    const { result } = renderHook(() => useUndoStack());
    expect(() => {
      act(() => result.current.clear());
      act(() => result.current.clear());
    }).not.toThrow();
    expect(result.current.pending).toBeNull();
  });

  it('ref/state coherency: pop returns the same entry that "pending" exposed in the previous render', () => {
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push(PUSHED));
    const observedFromState = result.current.pending;
    let popped: UndoEntry | null = null;
    act(() => {
      popped = result.current.pop();
    });
    expect(popped).toEqual(observedFromState);
  });
});
