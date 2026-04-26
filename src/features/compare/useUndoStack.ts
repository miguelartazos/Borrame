/**
 * Tiny single-slot undo stack for the compare screen. Holds only the most
 * recent commit so the snackbar's lifetime matches the stack's lifetime.
 */

import { useCallback, useRef, useState } from 'react';

export interface UndoEntry {
  bundleKey: string;
  deleteIds: string[];
  /** Timestamp of when the commit landed. Used to age out stale entries. */
  committedAt: number;
}

export interface UseUndoStackResult {
  pending: UndoEntry | null;
  push: (entry: Omit<UndoEntry, 'committedAt'>) => void;
  /** Returns the current entry and clears it atomically. */
  pop: () => UndoEntry | null;
  /** Discards the current entry without returning it. */
  clear: () => void;
}

export function useUndoStack(): UseUndoStackResult {
  const [pending, setPending] = useState<UndoEntry | null>(null);
  const pendingRef = useRef<UndoEntry | null>(null);

  const push = useCallback((entry: Omit<UndoEntry, 'committedAt'>) => {
    const full: UndoEntry = { ...entry, committedAt: Date.now() };
    pendingRef.current = full;
    setPending(full);
  }, []);

  const pop = useCallback((): UndoEntry | null => {
    const entry = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    return entry;
  }, []);

  const clear = useCallback(() => {
    pendingRef.current = null;
    setPending(null);
  }, []);

  return { pending, push, pop, clear };
}
