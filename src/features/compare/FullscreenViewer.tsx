/**
 * Fullscreen viewer for one compare page. Horizontal pager between members,
 * with explicit Mark/Keep/Done actions that dispatch back into the parent
 * `useGroupOverlays` state. Pinch-to-zoom is intentionally deferred to v1.3
 * — adding gesture composition would force replacing CompareTile's Pressable
 * with a GestureDetector chain (high risk of regressing tap/long-press).
 */

import React, { memo, useCallback, useState } from 'react';
import { Modal, FlatList, Dimensions } from 'react-native';
import { Image } from 'expo-image';
import { Pressable, View, Text } from '../../tw';
import { Check, X, ChevronLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import type { Asset } from '../../db/schema';
import type { OverlayMap } from './useGroupOverlays';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export interface FullscreenViewerProps {
  visible: boolean;
  assets: readonly Asset[];
  overlays: OverlayMap;
  initialIndex: number;
  onTap: (assetId: string) => void;
  onLongPress: (assetId: string) => void;
  onClose: () => void;
}

export const FullscreenViewer = memo<FullscreenViewerProps>(
  ({ visible, assets, overlays, initialIndex, onTap, onLongPress, onClose }) => {
    const { t } = useTranslation();
    const [currentIndex, setCurrentIndex] = useState(initialIndex);

    // Reset position whenever the modal opens with a different starting index.
    React.useEffect(() => {
      if (visible) setCurrentIndex(initialIndex);
    }, [visible, initialIndex]);

    const currentAsset = assets[currentIndex];
    const currentOverlay = currentAsset ? overlays[currentAsset.id] ?? 'none' : 'none';

    const handleScrollEnd = useCallback(
      (event: { nativeEvent: { contentOffset: { x: number } } }) => {
        const next = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
        if (next !== currentIndex) setCurrentIndex(next);
      },
      [currentIndex]
    );

    const handleMarkDelete = useCallback(() => {
      if (!currentAsset) return;
      onTap(currentAsset.id);
    }, [currentAsset, onTap]);

    const handleMarkKeeper = useCallback(() => {
      if (!currentAsset) return;
      onLongPress(currentAsset.id);
    }, [currentAsset, onLongPress]);

    return (
      <Modal
        visible={visible}
        animationType="fade"
        transparent={false}
        onRequestClose={onClose}
        statusBarTranslucent
      >
        <View className="flex-1 bg-black" testID="compare.fullscreen">
          <FlatList
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            data={assets}
            keyExtractor={(a) => a.id}
            initialScrollIndex={initialIndex}
            getItemLayout={(_, index) => ({
              length: SCREEN_WIDTH,
              offset: SCREEN_WIDTH * index,
              index,
            })}
            onMomentumScrollEnd={handleScrollEnd}
            renderItem={({ item }) => (
              <View
                style={{ width: SCREEN_WIDTH }}
                className="items-center justify-center"
                testID={`compare.fullscreen.page.${item.id}`}
              >
                <Image
                  source={{ uri: item.uri }}
                  style={{ width: SCREEN_WIDTH, height: '100%' }}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                  recyclingKey={item.id}
                />
              </View>
            )}
          />

          {/* Top-left close affordance */}
          <Pressable
            testID="compare.fullscreen.close"
            accessibilityRole="button"
            accessibilityLabel={t('compare.fullscreen.close')}
            onPress={onClose}
            className="absolute left-4 top-12 h-10 w-10 items-center justify-center rounded-full bg-white/15"
          >
            <ChevronLeft size={24} color="#fff" />
          </Pressable>

          {/* Page indicator */}
          <View
            testID="compare.fullscreen.indicator"
            className="absolute right-4 top-12 rounded-full bg-white/15 px-3 py-1"
          >
            <Text className="text-xs font-semibold text-white" style={{ fontVariant: ['tabular-nums'] }}>
              {`${currentIndex + 1} / ${assets.length}`}
            </Text>
          </View>

          {/* Bottom action bar */}
          <View
            className="absolute bottom-12 left-4 right-4 flex-row gap-3"
            testID="compare.fullscreen.actionBar"
          >
            <Pressable
              testID="compare.fullscreen.markDelete"
              accessibilityRole="button"
              accessibilityState={{ selected: currentOverlay === 'delete' }}
              onPress={handleMarkDelete}
              className={`flex-1 flex-row items-center justify-center gap-2 rounded-2xl py-4 ${
                currentOverlay === 'delete' ? 'bg-red-500' : 'bg-red-500/30'
              }`}
            >
              <X size={18} color="#fff" />
              <Text className="text-base font-semibold text-white">
                {t('compare.fullscreen.markDelete')}
              </Text>
            </Pressable>
            <Pressable
              testID="compare.fullscreen.markKeeper"
              accessibilityRole="button"
              accessibilityState={{ selected: currentOverlay === 'keeper' }}
              onPress={handleMarkKeeper}
              className={`flex-1 flex-row items-center justify-center gap-2 rounded-2xl py-4 ${
                currentOverlay === 'keeper' ? 'bg-green-500' : 'bg-green-500/30'
              }`}
            >
              <Check size={18} color="#fff" />
              <Text className="text-base font-semibold text-white">
                {t('compare.fullscreen.markKeeper')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }
);
FullscreenViewer.displayName = 'CompareFullscreenViewer';
