/**
 * Integration test for CompareGrid + CompareTile.
 * Asserts: tile rendering by group size, overlay rendering by state,
 * tap/long-press dispatch.
 */

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

jest.mock('../../hooks/useVideoThumbnail', () => ({
  useVideoThumbnail: () => null,
}));

jest.mock('../../hooks/useHaptics', () => ({
  useHaptics: () => ({
    impactAsync: jest.fn(),
    notificationAsync: jest.fn(),
    selectionAsync: jest.fn(),
  }),
}));

jest.mock('expo-image', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Image: ({ testID, ...rest }: { testID?: string }) =>
      React.createElement(View, { testID: testID ?? 'expo-image', ...rest }),
  };
});

import { CompareGrid } from './CompareGrid';
import type { Asset } from '../../db/schema';
import type { OverlayMap } from './useCompareSession';

function makeAsset(id: string, sizeBytes: number, isVideo = false): Asset {
  return {
    id,
    uri: `ph://${id}`,
    filename: `${id}.jpg`,
    size_bytes: sizeBytes,
    width: 100,
    height: 100,
    created_at: 1_700_000_000_000,
    is_screenshot: 0,
    is_video: isVideo ? 1 : 0,
    duration_ms: isVideo ? 4000 : null,
  };
}

const FOUR_MEMBERS: Asset[] = [
  makeAsset('a', 100),
  makeAsset('b', 200),
  makeAsset('c', 9000), // largest
  makeAsset('d', 300),
];

const ALL_NONE: OverlayMap = { a: 'none', b: 'none', c: 'none', d: 'none' };

describe('CompareGrid', () => {
  it('renders one tile per asset for a 4-member group', () => {
    const { getByTestId } = render(
      <CompareGrid
        assets={FOUR_MEMBERS}
        overlays={ALL_NONE}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
      />
    );
    for (const id of ['a', 'b', 'c', 'd']) {
      expect(getByTestId(`compare.tile.${id}`)).toBeTruthy();
    }
  });

  it('marks the largest member with the largest chip', () => {
    const { getByTestId, queryByTestId } = render(
      <CompareGrid
        assets={FOUR_MEMBERS}
        overlays={ALL_NONE}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
      />
    );
    expect(getByTestId('compare.tile.c.largest')).toBeTruthy();
    expect(queryByTestId('compare.tile.a.largest')).toBeNull();
  });

  it('renders the delete overlay only for tiles in delete state', () => {
    const overlays: OverlayMap = { a: 'delete', b: 'none', c: 'keeper', d: 'delete' };
    const { getByTestId, queryByTestId } = render(
      <CompareGrid
        assets={FOUR_MEMBERS}
        overlays={overlays}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
      />
    );
    expect(getByTestId('compare.tile.a.overlay.delete')).toBeTruthy();
    expect(getByTestId('compare.tile.d.overlay.delete')).toBeTruthy();
    expect(getByTestId('compare.tile.c.overlay.keeper')).toBeTruthy();
    expect(queryByTestId('compare.tile.b.overlay.delete')).toBeNull();
    expect(queryByTestId('compare.tile.b.overlay.keeper')).toBeNull();
  });

  it('dispatches onTap with the tile id when a tile is pressed', () => {
    const onTap = jest.fn();
    const { getByTestId } = render(
      <CompareGrid
        assets={FOUR_MEMBERS}
        overlays={ALL_NONE}
        onTap={onTap}
        onLongPress={jest.fn()}
      />
    );
    fireEvent.press(getByTestId('compare.tile.b'));
    expect(onTap).toHaveBeenCalledWith('b');
  });

  it('dispatches onLongPress with the tile id when a tile is long-pressed', () => {
    const onLongPress = jest.fn();
    const { getByTestId } = render(
      <CompareGrid
        assets={FOUR_MEMBERS}
        overlays={ALL_NONE}
        onTap={jest.fn()}
        onLongPress={onLongPress}
      />
    );
    fireEvent(getByTestId('compare.tile.a'), 'longPress');
    expect(onLongPress).toHaveBeenCalledWith('a');
  });

  it('renders a 2-member layout with both tiles when only 2 assets are passed', () => {
    const two = FOUR_MEMBERS.slice(0, 2);
    const { getByTestId, queryByTestId } = render(
      <CompareGrid
        assets={two}
        overlays={{ a: 'none', b: 'none' }}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
      />
    );
    expect(getByTestId('compare.tile.a')).toBeTruthy();
    expect(getByTestId('compare.tile.b')).toBeTruthy();
    expect(queryByTestId('compare.tile.c')).toBeNull();
  });

  it('renders a 3-member layout with all three tiles', () => {
    const three = FOUR_MEMBERS.slice(0, 3);
    const { getByTestId, queryByTestId } = render(
      <CompareGrid
        assets={three}
        overlays={{ a: 'none', b: 'none', c: 'none' }}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
      />
    );
    expect(getByTestId('compare.tile.a')).toBeTruthy();
    expect(getByTestId('compare.tile.b')).toBeTruthy();
    expect(getByTestId('compare.tile.c')).toBeTruthy();
    expect(queryByTestId('compare.tile.d')).toBeNull();
  });

  it('shows the video badge for video assets', () => {
    const withVideo: Asset[] = [makeAsset('v', 1000, true), makeAsset('w', 500)];
    const { getByTestId, queryByTestId } = render(
      <CompareGrid
        assets={withVideo}
        overlays={{ v: 'none', w: 'none' }}
        onTap={jest.fn()}
        onLongPress={jest.fn()}
      />
    );
    expect(getByTestId('compare.tile.v.video')).toBeTruthy();
    expect(queryByTestId('compare.tile.w.video')).toBeNull();
  });
});
