import React, { memo, useMemo } from 'react';
import { View } from '../../tw';
import { CompareTile } from './CompareTile';
import type { Asset } from '../../db/schema';
import type { OverlayMap } from './useGroupOverlays';

export interface CompareGridProps {
  assets: readonly Asset[];
  overlays: OverlayMap;
  onTap: (assetId: string) => void;
  onLongPress: (assetId: string) => void;
  onExpand?: (assetId: string) => void;
}

function pickLargestId(assets: readonly Asset[]): string | null {
  let bestId: string | null = null;
  let bestSize = -1;
  for (const a of assets) {
    const s = a.size_bytes ?? 0;
    if (s > bestSize) {
      bestSize = s;
      bestId = a.id;
    }
  }
  return bestSize > 0 ? bestId : null;
}

export const CompareGrid = memo<CompareGridProps>(
  ({ assets, overlays, onTap, onLongPress, onExpand }) => {
    const largestId = useMemo(() => pickLargestId(assets), [assets]);

    if (assets.length === 0) return null;

    const tile = (asset: Asset, containerClassName: string) => (
      <CompareTile
        key={asset.id}
        asset={asset}
        overlay={overlays[asset.id] ?? 'none'}
        isLargest={asset.id === largestId}
        onTap={onTap}
        onLongPress={onLongPress}
        onExpand={onExpand}
        containerClassName={containerClassName}
      />
    );

    // 2 members → side-by-side, full available height each.
    if (assets.length === 2) {
      return (
        <View className="flex-1 flex-row gap-2 px-3">
          {tile(assets[0], 'flex-1')}
          {tile(assets[1], 'flex-1')}
        </View>
      );
    }

    // 3 members → left big, right column with two stacked.
    if (assets.length === 3) {
      return (
        <View className="flex-1 flex-row gap-2 px-3">
          {tile(assets[0], 'flex-1')}
          <View className="flex-1 gap-2">
            {tile(assets[1], 'flex-1')}
            {tile(assets[2], 'flex-1')}
          </View>
        </View>
      );
    }

    // 4 members → 2×2 grid. Pages > 4 are paginated upstream by
    // useCompareSession, so this branch never sees more than 4 tiles.
    return (
      <View className="flex-1 gap-2 px-3">
        <View className="flex-1 flex-row gap-2">
          {tile(assets[0], 'flex-1')}
          {tile(assets[1], 'flex-1')}
        </View>
        <View className="flex-1 flex-row gap-2">
          {tile(assets[2], 'flex-1')}
          {tile(assets[3], 'flex-1')}
        </View>
      </View>
    );
  }
);

CompareGrid.displayName = 'CompareGrid';
