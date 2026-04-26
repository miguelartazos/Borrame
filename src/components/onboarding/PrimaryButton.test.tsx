import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { PrimaryButton } from './PrimaryButton';

const TEST_LABEL = 'Continue';
const TEST_ID = 'test.cta';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

let mockHapticsEnabled = true;
jest.mock('../../store/useSettings', () => ({
  useSettings: (selector: (s: { hapticFeedback: boolean }) => unknown) =>
    selector({ hapticFeedback: mockHapticsEnabled }),
}));

describe('PrimaryButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHapticsEnabled = true;
  });

  describe('press behavior', () => {
    it('calls onPress when tapped', () => {
      const onPress = jest.fn();
      const { getByTestId } = render(
        <PrimaryButton label={TEST_LABEL} onPress={onPress} testID={TEST_ID} />
      );
      fireEvent.press(getByTestId(TEST_ID));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('does not call onPress when disabled', () => {
      const onPress = jest.fn();
      const { getByTestId } = render(
        <PrimaryButton label={TEST_LABEL} onPress={onPress} disabled testID={TEST_ID} />
      );
      fireEvent.press(getByTestId(TEST_ID));
      expect(onPress).not.toHaveBeenCalled();
    });

    it('does not call onPress when loading', () => {
      const onPress = jest.fn();
      const { getByTestId } = render(
        <PrimaryButton label={TEST_LABEL} onPress={onPress} loading testID={TEST_ID} />
      );
      fireEvent.press(getByTestId(TEST_ID));
      expect(onPress).not.toHaveBeenCalled();
    });
  });

  describe('haptics', () => {
    it('triggers a light impact when haptics are enabled', () => {
      const onPress = jest.fn();
      mockHapticsEnabled = true;
      const { getByTestId } = render(
        <PrimaryButton label={TEST_LABEL} onPress={onPress} testID={TEST_ID} />
      );
      fireEvent.press(getByTestId(TEST_ID));
      expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    });

    it('does not trigger haptics when the user setting is off', () => {
      const onPress = jest.fn();
      mockHapticsEnabled = false;
      const { getByTestId } = render(
        <PrimaryButton label={TEST_LABEL} onPress={onPress} testID={TEST_ID} />
      );
      fireEvent.press(getByTestId(TEST_ID));
      expect(Haptics.impactAsync).not.toHaveBeenCalled();
      expect(onPress).toHaveBeenCalledTimes(1);
    });
  });

  describe('accessibility', () => {
    it('exposes accessibility role and disabled state', () => {
      const { getByTestId } = render(
        <PrimaryButton label={TEST_LABEL} onPress={jest.fn()} disabled testID={TEST_ID} />
      );
      const button = getByTestId(TEST_ID);
      expect(button.props.accessibilityRole).toBe('button');
      expect(button.props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true, busy: false })
      );
    });
  });
});
