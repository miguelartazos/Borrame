import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import Practice from './practice';

const mockReplace = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const Link = Object.assign(() => null, {
    Trigger: () => null,
    Menu: () => null,
    MenuAction: () => null,
    Preview: () => null,
  });
  return {
    useRouter: () => ({
      replace: mockReplace,
      push: mockPush,
    }),
    Link,
    Redirect: () => null,
    Stack: () => null,
  };
});

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactImpl = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...rest }: { children: React.ReactNode }) =>
      ReactImpl.createElement(View, rest, children),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

// Mock PracticeCard with a minimal stand-in that exposes left+right swipe
// triggers as testIDs. This sidesteps gesture-handler/Reanimated mocking,
// which is fragile, and lets us assert the screen's swipe-handler logic
// without driving real gestures.
jest.mock('../../src/components/onboarding/PracticeCard', () => {
  const ReactImpl = require('react');
  const { Pressable, Text } = require('react-native');
  const PracticeCardMock = ({
    art,
    isTop,
    onSwiped,
  }: {
    art: { id: string };
    isTop: boolean;
    onSwiped: (direction: 'left' | 'right') => void;
  }) => {
    if (!isTop) return null;
    return ReactImpl.createElement(
      ReactImpl.Fragment,
      null,
      ReactImpl.createElement(
        Pressable,
        { testID: `mock.left.${art.id}`, onPress: () => onSwiped('left') },
        ReactImpl.createElement(Text, null, `swipe left ${art.id}`)
      ),
      ReactImpl.createElement(
        Pressable,
        { testID: `mock.right.${art.id}`, onPress: () => onSwiped('right') },
        ReactImpl.createElement(Text, null, `swipe right ${art.id}`)
      )
    );
  };
  return { PracticeCard: PracticeCardMock };
});

jest.mock('../../src/components/MascotAnimation', () => ({
  MascotAnimation: () => null,
}));

const SAMPLE_IDS = ['sunset', 'forest', 'urban'] as const;
const CTA_ID = 'onboarding.practice.cta';

function getTopCardId(queryByTestId: (id: string) => unknown): string | undefined {
  return SAMPLE_IDS.find((id) => queryByTestId(`mock.left.${id}`) !== null);
}

describe('Practice screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('CTA lockout regression', () => {
    it('re-deals the deck when the user exhausts all cards swiping left only', () => {
      const { getByTestId, queryByTestId } = render(<Practice />);

      // Top card starts as the first sample.
      expect(getTopCardId(queryByTestId)).toBe(SAMPLE_IDS[0]);

      // Swipe all three cards left — never tap right.
      for (const id of SAMPLE_IDS) {
        const top = getTopCardId(queryByTestId);
        expect(top).toBe(id);
        fireEvent.press(getByTestId(`mock.left.${id}`));
      }

      // Without the lockout fix, the deck would now be empty AND the CTA would
      // be disabled (no right swipe yet) — the user is stuck. With the fix,
      // the deck re-deals back to card 0.
      expect(getTopCardId(queryByTestId)).toBe(SAMPLE_IDS[0]);
      expect(getByTestId(CTA_ID).props.accessibilityState.disabled).toBe(true);
    });

    it('keeps CTA disabled until a right swipe completes the missing direction', () => {
      const { getByTestId, queryByTestId } = render(<Practice />);

      for (const id of SAMPLE_IDS) {
        fireEvent.press(getByTestId(`mock.left.${id}`));
      }

      // Re-dealt: the user can now do a right swipe.
      const topAfterReDeal = getTopCardId(queryByTestId);
      expect(topAfterReDeal).toBeDefined();

      fireEvent.press(getByTestId(`mock.right.${topAfterReDeal!}`));

      // Both directions practiced → CTA enabled.
      expect(getByTestId(CTA_ID).props.accessibilityState.disabled).toBe(false);
    });
  });

  describe('happy path', () => {
    it('enables the CTA after one left swipe and one right swipe', () => {
      const { getByTestId } = render(<Practice />);

      expect(getByTestId(CTA_ID).props.accessibilityState.disabled).toBe(true);

      fireEvent.press(getByTestId(`mock.left.${SAMPLE_IDS[0]}`));
      // After swiping the top card, the next card becomes top.
      fireEvent.press(getByTestId(`mock.right.${SAMPLE_IDS[1]}`));

      expect(getByTestId(CTA_ID).props.accessibilityState.disabled).toBe(false);
    });

    it('navigates to the permission screen when CTA is pressed after both directions', () => {
      const { getByTestId } = render(<Practice />);

      fireEvent.press(getByTestId(`mock.left.${SAMPLE_IDS[0]}`));
      fireEvent.press(getByTestId(`mock.right.${SAMPLE_IDS[1]}`));
      fireEvent.press(getByTestId(CTA_ID));

      expect(mockPush).toHaveBeenCalledWith('/(onboarding)/permission');
    });
  });
});
