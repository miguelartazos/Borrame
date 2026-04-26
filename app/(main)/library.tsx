import React, { useEffect, useCallback, useState, useMemo } from 'react';
import { ActivityIndicator, RefreshControl, StatusBar, useWindowDimensions } from 'react-native';
import { View, Text, ScrollView, Pressable } from '../../src/tw';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Library, Folder } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { usePermissions } from '../../src/store/usePermissions';
import { useSettings } from '../../src/store/useSettings';
import { AlbumCard } from '../../src/components/library/AlbumCard';
import { HeroAlbumCard } from '../../src/components/library/HeroAlbumCard';
import { LibraryErrorBoundary } from '../../src/components/library/LibraryErrorBoundary';
import Animated, { useSharedValue, useAnimatedScrollHandler } from 'react-native-reanimated';
import { PERFORMANCE } from '../../src/features/library/constants';
// import { FloatingSwipeButton } from '../../src/components/home';
import { analytics } from '../../src/lib/analytics';
import { useAlbums } from '../../src/hooks/useAlbums';
import { LimitedAccessBanner } from '../../src/features/indexer/LimitedAccessBanner';
import type { AlbumWithProgress } from '../../src/services/albumService';
import { runInitialIndex } from '../../src/features/indexer/indexer';
import { AlbumSessionService } from '../../src/services/albumSessionService';

const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView);

export default function LibraryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const status = usePermissions((s) => s.status);
  const refreshStatus = usePermissions((s) => s.refreshStatus);
  const hapticFeedback = useSettings((s) => s.hapticFeedback);
  const scrollY = useSharedValue(0);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    smart: true,
    user: true,
  });

  const { albums, loading, refreshing, error, refresh, resetError } = useAlbums();

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const categorizedAlbums = useMemo(() => {
    const heroAlbum = albums.find((a) => a.type === 'all');
    const priorityAlbums = albums
      .filter((a) => a.type !== 'all')
      .filter((a) => a.progress.percentage > 0 || a.assetCount > 100)
      .slice(0, 4);
    const smartAlbums = albums.filter((a) => a.type === 'smart');
    const userAlbums = albums.filter((a) => a.type === 'user');

    return { heroAlbum, priorityAlbums, smartAlbums, userAlbums };
  }, [albums]);

  // Determine if we should use virtualization
  const shouldVirtualize = albums.length > PERFORMANCE.MAX_ALBUMS_BEFORE_VIRTUALIZATION;

  // Prepare data for FlashList
  type ListItem =
    | { type: 'hero'; data: AlbumWithProgress }
    | { type: 'section'; title: string; collapsible?: boolean; key?: string }
    | { type: 'grid'; data: AlbumWithProgress[] };

  const listData = useMemo(() => {
    const items: ListItem[] = [];

    if (categorizedAlbums.heroAlbum) {
      items.push({ type: 'hero', data: categorizedAlbums.heroAlbum });
    }

    if (categorizedAlbums.priorityAlbums.length > 0) {
      items.push({ type: 'section', title: t('library.continueReviewing') });
      items.push({ type: 'grid', data: categorizedAlbums.priorityAlbums });
    }

    if (categorizedAlbums.smartAlbums.length > 0 && expandedSections.smart) {
      items.push({
        type: 'section',
        title: t('library.smartAlbums'),
        collapsible: true,
        key: 'smart',
      });
      items.push({ type: 'grid', data: categorizedAlbums.smartAlbums });
    }

    if (categorizedAlbums.userAlbums.length > 0 && expandedSections.user) {
      items.push({ type: 'section', title: t('library.myAlbums'), collapsible: true, key: 'user' });
      items.push({ type: 'grid', data: categorizedAlbums.userAlbums });
    }

    return items;
  }, [categorizedAlbums, expandedSections, t]);

  const [preparing, setPreparing] = useState(false);
  const [prepProgress, setPrepProgress] = useState<{ scanned: number; total: number } | null>(null);

  const handleAlbumPress = useCallback(
    async (album: AlbumWithProgress) => {
      if (hapticFeedback) Haptics.selectionAsync();
      analytics.track('library_album_pressed', {
        albumId: album.id,
        albumTitle: album.title,
        albumType: album.type,
        assetCount: album.assetCount,
        progress: album.progress.percentage,
      });

      try {
        setPreparing(true);
        setPrepProgress(null);

        // Ensure global indexing is running/initialized (no-op if already running)
        await runInitialIndex();

        // Prepare album session for system albums to avoid long load after navigation
        if (!album.id.startsWith('app_') && album.id !== 'all-photos') {
          await AlbumSessionService.initializeAlbumSession(album.id, (scanned, total) => {
            setPrepProgress({ scanned, total });
          });
        }

        // Navigate to deck with album filter once ready
        router.push({
          pathname: '/(main)/deck',
          params: {
            albumId: album.id,
            albumTitle: album.title,
            startFromAssetId: album.progress.lastDecidedAssetId || '',
            filterMode: 'undecided',
          },
        });
      } finally {
        setPreparing(false);
      }
    },
    [hapticFeedback, router]
  );

  // Refresh permissions when app comes to foreground
  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  if (status !== 'granted' && status !== 'limited') {
    return (
      <SafeAreaView className="flex-1 bg-dark-100 items-center justify-center">
        <StatusBar barStyle="light-content" />
        <Text className="text-lg text-white mb-4">{t('requestPhotos.title')}</Text>
        <Text className="text-sm text-gray-400 px-8 text-center">
          {t('requestPhotos.subtitle')}
        </Text>
      </SafeAreaView>
    );
  }

  const renderListItem = ({ item }: { item: ListItem }) => {
    switch (item.type) {
      case 'hero':
        return (
          <LibraryErrorBoundary>
            <HeroAlbumCard
              album={item.data}
              onPress={() => handleAlbumPress(item.data)}
              scrollY={scrollY}
            />
          </LibraryErrorBoundary>
        );

      case 'section': {
        const sectionKey = item.key;
        return (
          <Pressable
            onPress={() => item.collapsible && sectionKey && toggleSection(sectionKey)}
            className="flex-row items-center justify-between px-4 mb-2 mt-4"
          >
            <Text className="text-lg font-semibold text-white">{item.title}</Text>
            {item.collapsible && sectionKey && (
              <Text className="text-gray-400 text-sm">
                {expandedSections[sectionKey] ? 'Hide' : 'Show'}
              </Text>
            )}
          </Pressable>
        );
      }

      case 'grid':
        return (
          <View className="flex-row flex-wrap">
            {item.data.map((album: AlbumWithProgress) => (
              <View key={album.id} className="w-1/2">
                <AlbumCard album={album} onPress={() => handleAlbumPress(album)} />
              </View>
            ))}
          </View>
        );

      default:
        return null;
    }
  };

  const renderAlbumSection = (
    title: string,
    sectionKey: string,
    sectionAlbums: AlbumWithProgress[],
    isCollapsible = false
  ) => {
    if (sectionAlbums.length === 0) return null;

    const isExpanded = expandedSections[sectionKey] !== false;

    return (
      <View className="mb-6">
        {title && (
          <Pressable
            onPress={() => isCollapsible && toggleSection(sectionKey)}
            className="flex-row items-center justify-between px-4 mb-2"
          >
            <Text className="text-lg font-semibold text-white">{title}</Text>
            {isCollapsible && (
              <Text className="text-gray-400 text-sm">
                {isExpanded ? 'Hide' : 'Show'} ({sectionAlbums.length})
              </Text>
            )}
          </Pressable>
        )}
        {(!isCollapsible || isExpanded) && (
          <View className="flex-row flex-wrap">
            {sectionAlbums.map((album) => (
              <View key={album.id} className="w-1/2">
                <AlbumCard album={album} onPress={() => handleAlbumPress(album)} />
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderHeader = () => {
    const totalAlbums = albums.length;
    const totalReviewed = albums.reduce((sum, album) => sum + album.progress.decidedCount, 0);

    return (
      <View className="px-4 py-3 bg-dark-100">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-2xl font-bold text-white">{t('library.title')}</Text>
          <Library size={24} color="#FF7A1A" />
        </View>
        <Text className="text-gray-400 text-sm">
          {totalAlbums} albums · {totalReviewed} photos reviewed
        </Text>
      </View>
    );
  };

  const renderEmpty = () => {
    if (error && albums.length === 0) {
      return (
        <View className="flex-1 items-center justify-center px-8 py-32">
          <Folder size={48} color="#EF4444" />
          <Text className="text-xl font-semibold text-white mt-4 mb-2">{t('common.error')}</Text>
          <Text className="text-gray-400 text-center mb-4">{error}</Text>
          <Pressable
            onPress={() => {
              resetError();
              refresh();
            }}
            className="bg-primary-500 px-6 py-3 rounded-lg"
          >
            <Text className="text-white font-semibold">{t('common.retry')}</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View className="flex-1 items-center justify-center px-8 py-32">
        <Folder size={48} color="#6B7280" />
        <Text className="text-xl font-semibold text-white mt-4 mb-2">
          {t('library.empty.title')}
        </Text>
        <Text className="text-gray-400 text-center">{t('library.empty.subtitle')}</Text>
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-dark-100" edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      {renderHeader()}
      <LimitedAccessBanner />

      {loading && albums.length === 0 ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#FF7A1A" />
        </View>
      ) : albums.length === 0 ? (
        renderEmpty()
      ) : shouldVirtualize ? (
        <FlashList
          data={listData}
          renderItem={renderListItem}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#FF7A1A" />
          }
          contentContainerStyle={{ paddingBottom: 100 }}
          showsVerticalScrollIndicator={false}
          keyExtractor={(item, index) => `${item.type}-${index}`}
          drawDistance={screenWidth * 2}
        />
      ) : (
        <AnimatedScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#FF7A1A" />
          }
          contentContainerStyle={{ paddingBottom: 100 }}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
        >
          {/* Hero Album - All Photos or Most Important */}
          {categorizedAlbums.heroAlbum && (
            <HeroAlbumCard
              album={categorizedAlbums.heroAlbum}
              onPress={() => handleAlbumPress(categorizedAlbums.heroAlbum!)}
              scrollY={scrollY}
            />
          )}

          {/* Priority Albums - Active or Large */}
          {categorizedAlbums.priorityAlbums.length > 0 && (
            <View className="mb-4">
              <Text className="text-lg font-semibold text-white px-4 mb-2">
                {t('library.continueReviewing')}
              </Text>
              <View className="flex-row flex-wrap">
                {categorizedAlbums.priorityAlbums.map((album) => (
                  <View key={album.id} className="w-1/2">
                    <AlbumCard album={album} onPress={() => handleAlbumPress(album)} />
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Smart Albums - Collapsible */}
          {renderAlbumSection(
            t('library.smartAlbums'),
            'smart',
            categorizedAlbums.smartAlbums,
            true
          )}

          {/* User Albums - Collapsible */}
          {renderAlbumSection(t('library.myAlbums'), 'user', categorizedAlbums.userAlbums, true)}
        </AnimatedScrollView>
      )}
      {preparing && (
        <View
          style={{ position: 'absolute', inset: 0 }}
          className="items-center justify-center bg-black/50"
          accessibilityRole="alert"
          accessibilityLabel="Preparing album"
        >
          <ActivityIndicator size="large" color="#FF7A1A" />
          <Text className="text-white mt-3">
            {prepProgress
              ? `${t('deck.indexing.progress', {
                  indexed: prepProgress.scanned,
                  total: prepProgress.total,
                })}`
              : t('common.loading')}
          </Text>
        </View>
      )}
      {/* <FloatingSwipeButton /> */}
    </SafeAreaView>
  );
}
