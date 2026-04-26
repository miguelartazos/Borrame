import React, { memo, useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, View, Text } from '../../tw';
import { Check, ImageOff, Maximize2, Play, Star, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { formatBytes, formatDate, formatDuration } from '../../lib/formatters';
import { useVideoThumbnail } from '../../hooks/useVideoThumbnail';
import { useHaptics } from '../../hooks/useHaptics';
import { logger } from '../../lib/logger';
import * as Haptics from 'expo-haptics';
import type { Asset } from '../../db/schema';
import type { TileOverlay } from './useGroupOverlays';

/** Long-press duration that maps to the "pick the keeper" gesture. */
export const LONG_PRESS_DELAY_MS = 350;

export interface CompareTileProps {
  asset: Asset;
  overlay: TileOverlay;
  isLargest: boolean;
  onTap: (assetId: string) => void;
  onLongPress: (assetId: string) => void;
  /** Optional: when supplied, the tile shows an expand affordance. */
  onExpand?: (assetId: string) => void;
  /** Tailwind class string controlling the tile container's footprint. */
  containerClassName?: string;
}

export const CompareTile = memo<CompareTileProps>(
  ({ asset, overlay, isLargest, onTap, onLongPress, onExpand, containerClassName }) => {
    const { t } = useTranslation();
    const locale = getLocales()[0]?.languageCode ?? undefined;
    const haptics = useHaptics();
    const videoThumb = useVideoThumbnail(asset);
    const imageSource = videoThumb ?? { uri: asset.uri };
    const [imageBroken, setImageBroken] = useState(false);

    const handlePress = useCallback(() => {
      haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onTap(asset.id);
    }, [asset.id, haptics, onTap]);

    const handleLongPress = useCallback(() => {
      haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onLongPress(asset.id);
    }, [asset.id, haptics, onLongPress]);

    const handleImageError = useCallback(() => {
      // Asset may have been removed from the photo library (Limited Access
      // selection changed, or another app deleted it). Render a placeholder
      // and let the user keep marking it for delete.
      logger.warn('Compare tile image failed to load', { assetId: asset.id });
      setImageBroken(true);
    }, [asset.id]);

    const handleExpand = useCallback(() => {
      if (onExpand) onExpand(asset.id);
    }, [asset.id, onExpand]);

    const overlayBorder =
      overlay === 'keeper'
        ? 'border-2 border-green-500'
        : overlay === 'delete'
          ? 'border-2 border-red-500'
          : 'border border-white/10';

    return (
      <Pressable
        testID={`compare.tile.${asset.id}`}
        accessibilityRole="button"
        accessibilityState={{ selected: overlay !== 'none' }}
        accessibilityValue={{ text: t(`compare.tile.a11y.${overlay}`) }}
        accessibilityLabel={t(`compare.tile.a11y.${overlay}`)}
        onPress={handlePress}
        onLongPress={handleLongPress}
        delayLongPress={LONG_PRESS_DELAY_MS}
        className={`relative overflow-hidden rounded-xl bg-black ${overlayBorder} ${containerClassName ?? ''}`}
      >
        {imageBroken ? (
          <View
            testID={`compare.tile.${asset.id}.broken`}
            className="h-full w-full items-center justify-center bg-zinc-900"
          >
            <ImageOff size={28} color="#71717a" />
          </View>
        ) : (
          <Image
            source={imageSource}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={asset.id}
            onError={handleImageError}
          />
        )}

        {asset.is_video === 1 && (
          <View
            testID={`compare.tile.${asset.id}.video`}
            className="absolute top-2 left-2 flex-row items-center gap-1 rounded-md bg-black/55 px-2 py-1"
          >
            <Play size={10} color="#fff" fill="#fff" />
            <Text className="text-[10px] font-semibold text-white">
              {formatDuration(asset.duration_ms)}
            </Text>
          </View>
        )}

        {onExpand && (
          <Pressable
            testID={`compare.tile.${asset.id}.expand`}
            accessibilityRole="button"
            accessibilityLabel={t('compare.tile.expand')}
            onPress={handleExpand}
            className="absolute bottom-9 right-2 h-8 w-8 items-center justify-center rounded-full bg-black/55"
          >
            <Maximize2 size={14} color="#fff" />
          </Pressable>
        )}

        {isLargest && (
          <Pressable
            testID={`compare.tile.${asset.id}.largest`}
            accessibilityRole="button"
            accessibilityLabel={t('compare.tile.largestKeepCta')}
            onPress={handleLongPress}
            className="absolute top-2 right-2 flex-row items-center gap-1 rounded-md bg-black/55 px-2 py-1"
          >
            <Star size={10} color="#FFD700" fill="#FFD700" />
            <Text className="text-[10px] font-semibold text-white">
              {t('compare.tile.largest')}
            </Text>
          </Pressable>
        )}

        {overlay === 'delete' && (
          <View
            testID={`compare.tile.${asset.id}.overlay.delete`}
            className="absolute inset-0 items-center justify-center bg-red-500/30"
            pointerEvents="none"
          >
            <View className="h-12 w-12 items-center justify-center rounded-full bg-red-500">
              <X size={28} color="#fff" />
            </View>
          </View>
        )}
        {overlay === 'keeper' && (
          <View
            testID={`compare.tile.${asset.id}.overlay.keeper`}
            className="absolute inset-0 items-center justify-center bg-green-500/20"
            pointerEvents="none"
          >
            <View className="h-12 w-12 items-center justify-center rounded-full bg-green-500">
              <Check size={28} color="#fff" />
            </View>
          </View>
        )}

        <View
          className="absolute bottom-2 left-2 right-2 rounded-md bg-black/55 px-2 py-1"
          pointerEvents="none"
        >
          <Text
            className="text-[10px] font-medium text-white"
            numberOfLines={1}
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {formatBytes(asset.size_bytes, locale)} • {formatDate(asset.created_at, locale)}
          </Text>
        </View>
      </Pressable>
    );
  }
);

CompareTile.displayName = 'CompareTile';
