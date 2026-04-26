import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { View, Pressable, StyleSheet, Share, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Heart, Share2, FolderPlus } from 'lucide-react-native';
import * as MediaLibrary from 'expo-media-library';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { logger } from '../lib/logger';
import { AppAlbumService } from '../services/AppAlbumService';
import type { Asset } from '../db/schema';
import { AlbumPickerPopover } from './library/AlbumPickerPopover';
import { isFavorite as isFavoriteLocal } from '../db/helpers';

interface ActionRailProps {
  asset: Asset | undefined;
  onSwipeKeep?: () => void;
}

function deriveIdFromUri(uri: string | null | undefined): string | null {
  if (!uri) return null;
  if (uri.startsWith('ph://')) return uri.replace('ph://', '');
  return null;
}

function resolveMediaId(asset: Asset | undefined): string | null {
  if (!asset) return null;
  if (asset.ml_id && typeof asset.ml_id === 'string' && asset.ml_id.length > 0) return asset.ml_id;
  const fromUri = deriveIdFromUri(asset.uri);
  if (fromUri) return fromUri;
  return asset.id || null;
}

export function ActionRail({ asset, onSwipeKeep }: ActionRailProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const [isFavorite, setIsFavorite] = useState<boolean>(false);
  const [favoriteChecked, setFavoriteChecked] = useState(false);
  // Inline album picker popover (button under Share)
  const [albumVisible, setAlbumVisible] = useState(false);
  const swipeInProgressRef = useRef(false);

  const mediaId = useMemo(() => resolveMediaId(asset), [asset]);

  useEffect(() => {
    let mounted = true;

    // Reset when asset changes
    if (!asset) {
      setFavoriteChecked(false);
      setIsFavorite(false);
      return;
    }

    // Only check once per asset
    if (favoriteChecked) return;

    (async () => {
      try {
        // Check if in Favourites album
        const inFavAlbum = await AppAlbumService.isAssetInAlbum('favourites_album', asset.id);
        if (mounted && inFavAlbum) {
          setIsFavorite(true);
          setFavoriteChecked(true);
          return;
        }
        // Then check local favorites table
        const favLocal = await isFavoriteLocal(asset.id);
        if (mounted && favLocal) {
          setIsFavorite(true);
          setFavoriteChecked(true);
          return;
        }
        // Then try device favorite for display if available
        const variants: (string | null)[] = [
          asset.ml_id || null,
          deriveIdFromUri(asset.uri),
          asset.id,
        ];
        for (const variant of variants) {
          if (!variant) continue;
          try {
            const info = await MediaLibrary.getAssetInfoAsync(
              variant as unknown as MediaLibrary.AssetRef
            );
            const fav = (info as any)?.isFavorite === true;
            if (mounted) {
              setIsFavorite(!!fav);
              setFavoriteChecked(true);
            }
            return;
          } catch (e) {
            continue;
          }
        }
        if (mounted) setFavoriteChecked(true);
      } catch (err) {
        logger.debug?.('Favorite state unavailable', err as Error);
        if (mounted) setFavoriteChecked(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [asset?.id, favoriteChecked]);

  const checkWritePermission = useCallback(async (): Promise<boolean> => {
    try {
      const perm = await MediaLibrary.getPermissionsAsync(false);
      if (perm.status === 'granted' && perm.accessPrivileges !== 'limited') return true;

      // Only request if we're trying to use native favorite API
      if (typeof (MediaLibrary as any).setAssetFavoriteAsync === 'function') {
        const req = await MediaLibrary.requestPermissionsAsync(false);
        if (req.status === 'granted' && req.accessPrivileges !== 'limited') {
          return true;
        }
        // Show error for native favorites
        Alert.alert(
          t('common.error'),
          t('requestPhotos.limitedBanner') || 'Full photo access needed to set favorites',
          [{ text: t('common.ok'), style: 'default' }]
        );
        return false;
      }
      return true; // App albums don't need special permissions
    } catch {
      return true; // Allow app-only operations
    }
  }, [t]);

  const handleToggleFavorite = useCallback(async () => {
    try {
      if (!asset) return;

      // Prevent double-tap
      if (swipeInProgressRef.current) return;

      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      // Add to Favourites album (app-scoped, no permission needed)
      const favAlbum = await AppAlbumService.ensureFavouritesAlbum();
      await AppAlbumService.addAssetToAlbum(favAlbum.id, asset.id);
      setIsFavorite(true);

      // Auto-swipe as keep with protection
      if (onSwipeKeep && !swipeInProgressRef.current) {
        swipeInProgressRef.current = true;
        onSwipeKeep();
        // Reset after animation completes
        setTimeout(() => {
          swipeInProgressRef.current = false;
        }, 300);
      }

      // Also try to set native favorite if API available and permitted
      try {
        const toggle = (MediaLibrary as any).setAssetFavoriteAsync as
          | ((id: any, favorite: boolean) => Promise<void>)
          | undefined;
        if (typeof toggle === 'function') {
          const hasPermission = await checkWritePermission();
          if (hasPermission) {
            const variants: (string | null)[] = [
              mediaId,
              asset.ml_id || null,
              deriveIdFromUri(asset.uri),
              asset.id,
            ];
            for (const variant of variants) {
              if (!variant) continue;
              try {
                await toggle(variant as unknown as MediaLibrary.AssetRef, true);
                break;
              } catch (e) {
                logger.debug('toggle native favorite failed for', variant);
              }
            }
          }
        }
      } catch (e) {
        // Native favorite is optional, app favorite is primary
        logger.debug('Native favorite unavailable', e);
      }
    } catch (err) {
      logger.error('Failed to toggle favorite', err as Error);
      Alert.alert(t('common.error'), t('deck.favoriteError') || 'Could not add to favorites');
    }
  }, [mediaId, asset, t, onSwipeKeep, checkWritePermission]);

  const handleShare = useCallback(async () => {
    try {
      if (!asset) return;
      await Haptics.selectionAsync();

      // Try multiple methods to get shareable URI
      let shareableUri: string | undefined;

      // Method 1: Try to get localUri from MediaLibrary
      const variants: (string | null)[] = [
        mediaId,
        asset.ml_id || null,
        deriveIdFromUri(asset.uri),
        asset.id,
      ];
      for (const variant of variants) {
        if (!variant) continue;
        try {
          const info = await MediaLibrary.getAssetInfoAsync(
            variant as unknown as MediaLibrary.AssetRef
          );
          const local = (info as any)?.localUri;
          if (local && local.startsWith('file://')) {
            shareableUri = local;
            break;
          }
        } catch (e) {
          logger.debug('getAssetInfo for share failed for', variant);
        }
      }

      // Method 2: Use the asset.uri directly if it's a file:// URI
      if (!shareableUri && asset.uri) {
        if (asset.uri.startsWith('file://')) {
          shareableUri = asset.uri;
        } else if (asset.uri.startsWith('ph://')) {
          // For ph:// URIs, we need to get the actual file path
          logger.warn('Cannot share ph:// URI directly, needs conversion');
        }
      }

      if (!shareableUri) {
        // Special handling for photo library URIs
        if (asset.uri.startsWith('ph://')) {
          Alert.alert(
            t('common.error'),
            t('deck.sharePhotoLibraryError') ||
              'This photo cannot be shared directly. Try taking a screenshot of it instead.',
            [{ text: t('common.ok'), style: 'default' }]
          );
          return;
        }
        throw new Error('Unable to get shareable URI for this photo');
      }

      const result = await Share.share({ url: shareableUri });

      if (result.action === Share.sharedAction) {
        logger.info('Photo shared successfully');
      }
    } catch (err) {
      logger.error('Failed to share asset', err as Error);
      Alert.alert(
        t('common.error'),
        t('deck.shareError') || 'Unable to share this photo. Please try again.',
        [{ text: t('common.ok'), style: 'default' }]
      );
    }
  }, [mediaId, asset, t]);

  const handleSelectAlbum = useCallback(
    async (albumId: string) => {
      try {
        if (!asset) return;
        await AppAlbumService.addAssetToAlbum(albumId, asset.id);
      } catch (err) {
        logger.error('Failed to add asset to app album', err as Error);
        Alert.alert(t('common.error'), t('deck.addToAlbumError'));
      }
    },
    [asset, t]
  );

  const handleCreateAlbum = useCallback(
    async (title: string) => {
      try {
        const album = await AppAlbumService.createAlbum(title.trim());
        if (asset) {
          await AppAlbumService.addAssetToAlbum(album.id, asset.id);
        }
      } catch (err) {
        logger.error('Failed to create app album', err as Error);
        Alert.alert(t('common.error'), t('deck.addToAlbumError'));
      }
    },
    [asset, t]
  );

  if (!asset) return null;

  return (
    <>
      <View
        pointerEvents="box-none"
        style={[
          styles.container,
          {
            bottom: insets.bottom + 160,
          },
        ]}
      >
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={handleToggleFavorite}
          accessibilityLabel={isFavorite ? t('deck.unfavorite') : t('deck.favorite')}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          {isFavorite ? (
            <Heart size={22} color="#FF3B30" fill="#FF3B30" />
          ) : (
            <Heart size={22} color="#fff" />
          )}
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={handleShare}
          accessibilityLabel={t('deck.share')}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <Share2 size={22} color="#fff" />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={() => setAlbumVisible((v) => !v)}
          accessibilityLabel={t('deck.addToAlbum')}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <FolderPlus size={22} color="#fff" />
        </Pressable>

        {/* Add to Album button removed */}
      </View>

      <AlbumPickerPopover
        visible={albumVisible}
        selectedId={null}
        onSelect={(id) => handleSelectAlbum(id)}
        onCreate={(title) => handleCreateAlbum(title)}
        onClose={() => setAlbumVisible(false)}
        bottomOffset={insets.bottom + 210}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    right: 10,
    gap: 12,
    alignItems: 'center',
    zIndex: 50,
  },
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
});

export default ActionRail;
