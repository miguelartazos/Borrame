import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      opts?.count !== undefined ? `${key}:${opts.count}` : key,
  }),
}));

import { CompareUndoSnackbar, __testing } from './CompareUndoSnackbar';

describe('CompareUndoSnackbar', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders nothing when count is null', () => {
    const { queryByTestId } = render(
      <CompareUndoSnackbar count={null} onDismiss={jest.fn()} />
    );
    expect(queryByTestId('compare.undo.snackbar')).toBeNull();
  });

  it('renders the snackbar when count > 0', () => {
    const { getByTestId } = render(
      <CompareUndoSnackbar count={3} onDismiss={jest.fn()} />
    );
    expect(getByTestId('compare.undo.snackbar')).toBeTruthy();
    expect(getByTestId('compare.undo.button')).toBeTruthy();
  });

  it('calls onDismiss(true) when the user taps the undo button', () => {
    const onDismiss = jest.fn();
    const { getByTestId } = render(
      <CompareUndoSnackbar count={2} onDismiss={onDismiss} />
    );
    fireEvent.press(getByTestId('compare.undo.button'));
    expect(onDismiss).toHaveBeenCalledWith(true);
  });

  it('auto-dismisses with false after VISIBLE_FOR_MS without user interaction', () => {
    const onDismiss = jest.fn();
    render(<CompareUndoSnackbar count={1} onDismiss={onDismiss} />);
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(__testing.VISIBLE_FOR_MS);
    });
    expect(onDismiss).toHaveBeenCalledWith(false);
  });

  it('does not call onDismiss when count transitions back to null', () => {
    const onDismiss = jest.fn();
    const { rerender } = render(
      <CompareUndoSnackbar count={2} onDismiss={onDismiss} />
    );
    rerender(<CompareUndoSnackbar count={null} onDismiss={onDismiss} />);
    act(() => {
      jest.advanceTimersByTime(__testing.VISIBLE_FOR_MS * 2);
    });
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
