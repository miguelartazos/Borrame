import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { MultiSelectChips, type ChipOption } from './MultiSelectChips';

type TestId = 'a' | 'b' | 'c';

const OPTIONS: ReadonlyArray<ChipOption<TestId>> = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
  { id: 'c', label: 'Gamma' },
];

jest.mock('../../store/useSettings', () => ({
  useSettings: (selector: (s: { hapticFeedback: boolean }) => unknown) =>
    selector({ hapticFeedback: true }),
}));

describe('MultiSelectChips', () => {
  describe('selection', () => {
    it('calls onToggle with the chip id when pressed', () => {
      const onToggle = jest.fn();
      const { getByTestId } = render(
        <MultiSelectChips<TestId> options={OPTIONS} selected={[]} onToggle={onToggle} />
      );
      fireEvent.press(getByTestId('onboarding.chip.b'));
      expect(onToggle).toHaveBeenCalledWith('b');
    });

    it('reflects selected state via accessibility checked', () => {
      const { getByTestId } = render(
        <MultiSelectChips<TestId> options={OPTIONS} selected={['a']} onToggle={jest.fn()} />
      );
      expect(getByTestId('onboarding.chip.a').props.accessibilityState).toEqual(
        expect.objectContaining({ checked: true })
      );
      expect(getByTestId('onboarding.chip.b').props.accessibilityState).toEqual(
        expect.objectContaining({ checked: false })
      );
    });

    it('renders all provided options', () => {
      const { getByText } = render(
        <MultiSelectChips<TestId> options={OPTIONS} selected={[]} onToggle={jest.fn()} />
      );
      OPTIONS.forEach((option) => {
        expect(getByText(option.label)).toBeTruthy();
      });
    });
  });

  describe('multi-select invariant', () => {
    it('passes through every press individually (selection state owned by parent)', () => {
      const onToggle = jest.fn();
      const { getByTestId } = render(
        <MultiSelectChips<TestId> options={OPTIONS} selected={[]} onToggle={onToggle} />
      );
      fireEvent.press(getByTestId('onboarding.chip.a'));
      fireEvent.press(getByTestId('onboarding.chip.b'));
      fireEvent.press(getByTestId('onboarding.chip.a'));
      expect(onToggle).toHaveBeenNthCalledWith(1, 'a');
      expect(onToggle).toHaveBeenNthCalledWith(2, 'b');
      expect(onToggle).toHaveBeenNthCalledWith(3, 'a');
      expect(onToggle).toHaveBeenCalledTimes(3);
    });
  });
});
