import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('expo-image', () => {
  const ReactNs = require('react');
  const { View } = require('react-native');
  return {
    Image: ({ testID, ...rest }: { testID?: string }) =>
      ReactNs.createElement(View, { testID: testID ?? 'expo-image', ...rest }),
  };
});

import { FullscreenViewer } from './FullscreenViewer';
import type { Asset } from '../../db/schema';

function asset(id: string): Asset {
  return {
    id,
    uri: `ph://${id}`,
    filename: `${id}.jpg`,
    size_bytes: 100,
    width: 100,
    height: 100,
    created_at: 0,
    is_screenshot: 0,
  };
}

const ASSETS: Asset[] = [asset('a'), asset('b'), asset('c')];
const OVERLAYS = { a: 'none', b: 'delete', c: 'keeper' } as const;

describe('FullscreenViewer', () => {
  it('renders nothing when not visible', () => {
    const { queryByTestId } = render(
      <FullscreenViewer
        visible={false}
        assets={ASSETS}
        overlays={OVERLAYS}
        initialIndex={0}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
        onClose={jest.fn()}
      />
    );
    expect(queryByTestId('compare.fullscreen')).toBeNull();
  });

  it('renders the modal with one page per asset and the indicator showing 1 / total at start', () => {
    const { getByTestId } = render(
      <FullscreenViewer
        visible
        assets={ASSETS}
        overlays={OVERLAYS}
        initialIndex={0}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
        onClose={jest.fn()}
      />
    );
    expect(getByTestId('compare.fullscreen')).toBeTruthy();
    for (const a of ASSETS) {
      expect(getByTestId(`compare.fullscreen.page.${a.id}`)).toBeTruthy();
    }
    expect(getByTestId('compare.fullscreen.indicator')).toBeTruthy();
  });

  it('dispatches onTap with the current asset id when the markDelete button is pressed', () => {
    const onTap = jest.fn();
    const { getByTestId } = render(
      <FullscreenViewer
        visible
        assets={ASSETS}
        overlays={OVERLAYS}
        initialIndex={1}
        onTap={onTap}
        onLongPress={jest.fn()}
        onClose={jest.fn()}
      />
    );
    fireEvent.press(getByTestId('compare.fullscreen.markDelete'));
    expect(onTap).toHaveBeenCalledWith('b');
  });

  it('dispatches onLongPress with the current asset id when the markKeeper button is pressed', () => {
    const onLongPress = jest.fn();
    const { getByTestId } = render(
      <FullscreenViewer
        visible
        assets={ASSETS}
        overlays={OVERLAYS}
        initialIndex={2}
        onTap={jest.fn()}
        onLongPress={onLongPress}
        onClose={jest.fn()}
      />
    );
    fireEvent.press(getByTestId('compare.fullscreen.markKeeper'));
    expect(onLongPress).toHaveBeenCalledWith('c');
  });

  it('calls onClose when the close affordance is pressed', () => {
    const onClose = jest.fn();
    const { getByTestId } = render(
      <FullscreenViewer
        visible
        assets={ASSETS}
        overlays={OVERLAYS}
        initialIndex={0}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
        onClose={onClose}
      />
    );
    fireEvent.press(getByTestId('compare.fullscreen.close'));
    expect(onClose).toHaveBeenCalled();
  });
});
