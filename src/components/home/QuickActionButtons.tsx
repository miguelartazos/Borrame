import React, { useMemo } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { theme } from '../../ui';
import { useSettings } from '../../store/useSettings';
import { useDeckSetSelectedAlbum } from '../../store/useDeckStore';
import { AlbumService } from '../../services/albumService';

interface QuickAction {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  filter?: string;
  albumId?: string;
  comingSoon?: boolean;
}

export function QuickActionButtons() {
  const { t } = useTranslation();
  const router = useRouter();
  const haptic = useSettings((s) => s.hapticFeedback);
  const setSelectedAlbum = useDeckSetSelectedAlbum();

  const actions: QuickAction[] = useMemo(
    () => [
      {
        id: 'screenshots',
        icon: 'phone-portrait' as keyof typeof Ionicons.glyphMap,
        label: t('quickActions.screenshots'),
        color: theme.colors.primary,
        filter: 'screenshots',
      },
      {
        id: 'large-videos',
        icon: 'videocam' as keyof typeof Ionicons.glyphMap,
        label: t('quickActions.largeVideos'),
        color: '#9333EA',
        filter: 'videos',
      },
      {
        id: 'duplicates',
        icon: 'copy' as keyof typeof Ionicons.glyphMap,
        label: t('quickActions.duplicates'),
        color: '#EC4899',
        comingSoon: true,
      },
      {
        id: 'old-photos',
        icon: 'calendar' as keyof typeof Ionicons.glyphMap,
        label: t('quickActions.oldPhotos'),
        color: '#3B82F6',
        filter: 'oldest',
      },
      {
        id: 'blurry',
        icon: 'eye-off' as keyof typeof Ionicons.glyphMap,
        label: t('quickActions.blurry'),
        color: '#10B981',
        comingSoon: true,
      },
    ],
    [t]
  );

  const handleActionPress = async (action: QuickAction) => {
    if (haptic) Haptics.selectionAsync();

    if (action.comingSoon) {
      return;
    }

    if (action.id === 'screenshots') {
      try {
        const albums = await AlbumService.fetchAlbums();
        const screenshotsAlbum = albums.find(
          (a) => a.type === 'smart' && a.title.toLowerCase().includes('screenshot')
        );

        if (screenshotsAlbum) {
          setSelectedAlbum(screenshotsAlbum.id, screenshotsAlbum.title);
          router.push({
            pathname: '/(main)/deck',
            params: {
              albumId: screenshotsAlbum.id,
              albumTitle: screenshotsAlbum.title,
              filterMode: 'album',
            },
          });
        } else {
          router.push({
            pathname: '/(main)/deck',
            params: { filter: 'screenshots', filterMode: 'filter' },
          });
        }
      } catch {
        router.push({
          pathname: '/(main)/deck',
          params: { filter: 'screenshots', filterMode: 'filter' },
        });
      }
    } else if (action.id === 'large-videos') {
      router.push({
        pathname: '/(main)/deck',
        params: { filter: 'videos', filterMode: 'filter' },
      });
    } else if (action.id === 'old-photos') {
      router.push({
        pathname: '/(main)/deck',
        params: { sortOrder: 'oldest', filterMode: 'sort' },
      });
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('quickActions.title')}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {actions.map((action) => (
          <Pressable
            key={action.id}
            onPress={() => handleActionPress(action)}
            disabled={action.comingSoon}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: action.color + '20' },
              pressed && !action.comingSoon && styles.buttonPressed,
              action.comingSoon && styles.buttonDisabled,
            ]}
          >
            <View style={[styles.iconContainer, { backgroundColor: action.color + '40' }]}>
              <Ionicons name={action.icon} size={20} color={action.color} />
            </View>
            <Text style={[styles.label, action.comingSoon && styles.labelDisabled]}>
              {action.label}
            </Text>
            {action.comingSoon && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{t('common.soon')}</Text>
              </View>
            )}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: 12,
    paddingHorizontal: 16,
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    marginRight: 8,
    minWidth: 120,
  },
  buttonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    flex: 1,
  },
  labelDisabled: {
    color: theme.colors.textSecondary,
  },
  badge: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
});
