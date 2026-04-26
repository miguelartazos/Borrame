import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  Image,
  StyleSheet,
  TextInput,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { AlbumService, type Album } from '../../services/albumService';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { useSettings } from '../../store/useSettings';
import { theme } from '../../ui';
import { Ionicons } from '@expo/vector-icons';

interface AlbumRow extends Album {
  thumbUri?: string;
}

interface AlbumListProps {
  selectedId: string | null;
  onSelect: (id: string | null, title?: string | null) => void;
}

export function AlbumList({ selectedId, onSelect }: AlbumListProps) {
  const { t } = useTranslation();
  const haptic = useSettings((s) => s.hapticFeedback);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        // Load device albums (smart albums and user albums)
        const deviceAlbums = await AlbumService.fetchAlbums();
        if (!mounted) return;

        // Albums already have thumbnails from AlbumService
        const rows: AlbumRow[] = deviceAlbums.map((album) => ({
          ...album,
          thumbUri: album.thumbnailUri,
        }));

        setAlbums(rows);
      } catch (error) {
        console.error('Failed to load albums:', error);
        setAlbums([]);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return albums;
    return albums.filter((a) => a.title.toLowerCase().includes(q));
  }, [albums, query]);

  // Separate albums by type
  const allPhotosAlbum = filtered.find((a) => a.id === 'all-photos');
  const smartAlbums = filtered.filter((a) => a.type === 'smart');
  const userAlbums = filtered.filter((a) => a.type === 'user');

  const getAlbumIcon = (album: AlbumRow): keyof typeof Ionicons.glyphMap => {
    if (album.id === 'all-photos') return 'images';
    if (album.title.toLowerCase().includes('favorite')) return 'heart';
    if (album.title.toLowerCase().includes('screenshot')) return 'phone-portrait';
    if (album.title.toLowerCase().includes('selfie')) return 'camera-reverse';
    if (album.title.toLowerCase().includes('video')) return 'videocam';
    if (album.type === 'smart') return 'sparkles';
    return 'folder';
  };

  return (
    <View style={styles.container}>
      <Text style={styles.header}>{t('albumPicker.title')}</Text>
      <TextInput
        placeholder={t('albumPicker.searchPlaceholder')}
        placeholderTextColor={theme.colors.textSecondary}
        value={query}
        onChangeText={setQuery}
        editable={!loading}
        style={[styles.search, loading && styles.searchDisabled]}
        accessibilityLabel={t('albumPicker.searchPlaceholder')}
      />

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>{t('common.loading')}</Text>
        </View>
      ) : (
        <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
          {/* All Photos option */}
          {allPhotosAlbum && (
            <Pressable
              onPress={() => {
                if (haptic) Haptics.selectionAsync();
                onSelect(null, null);
              }}
              style={[styles.row, selectedId === null && styles.selectedRow]}
              accessibilityLabel={t('albumPicker.allPhotos')}
            >
              <View style={styles.iconContainer}>
                <Ionicons name="images" size={24} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, selectedId === null && styles.selectedTitle]}>
                  {t('albumPicker.allPhotos')}
                </Text>
                <Text style={styles.count}>
                  {allPhotosAlbum.assetCount} {t('common.photos')}
                </Text>
              </View>
              {allPhotosAlbum.thumbUri ? (
                <Image source={{ uri: allPhotosAlbum.thumbUri }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, { backgroundColor: theme.colors.surface }]} />
              )}
            </Pressable>
          )}

          {/* Smart Albums Section */}
          {smartAlbums.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>
                {t('albumPicker.smartAlbums', 'Smart Albums')}
              </Text>
              {smartAlbums.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    if (haptic) Haptics.selectionAsync();
                    onSelect(item.id, item.title);
                  }}
                  style={[styles.row, selectedId === item.id && styles.selectedRow]}
                >
                  <View style={styles.iconContainer}>
                    <Ionicons
                      name={getAlbumIcon(item)}
                      size={20}
                      color={theme.colors.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.title, selectedId === item.id && styles.selectedTitle]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={styles.count}>
                      {item.assetCount} {t('common.photos')}
                    </Text>
                  </View>
                  {item.thumbUri ? (
                    <Image source={{ uri: item.thumbUri }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, { backgroundColor: theme.colors.surface }]} />
                  )}
                </Pressable>
              ))}
            </>
          )}

          {/* User Albums Section */}
          {userAlbums.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>{t('albumPicker.myAlbums', 'My Albums')}</Text>
              {userAlbums.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    if (haptic) Haptics.selectionAsync();
                    onSelect(item.id, item.title);
                  }}
                  style={[styles.row, selectedId === item.id && styles.selectedRow]}
                >
                  <View style={styles.iconContainer}>
                    <Ionicons name="folder" size={20} color={theme.colors.textSecondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.title, selectedId === item.id && styles.selectedTitle]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={styles.count}>
                      {item.assetCount} {t('common.photos')}
                    </Text>
                  </View>
                  {item.thumbUri ? (
                    <Image source={{ uri: item.thumbUri }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, { backgroundColor: theme.colors.surface }]} />
                  )}
                </Pressable>
              ))}
            </>
          )}

          <View style={{ paddingBottom: 20 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 8, maxHeight: 400 },
  header: {
    color: theme.colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  search: {
    backgroundColor: theme.colors.surface,
    color: theme.colors.textPrimary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  scrollView: {
    maxHeight: 300,
  },
  sectionTitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 2,
    backgroundColor: theme.colors.surface,
  },
  selectedRow: {
    backgroundColor: theme.colors.primaryMuted,
  },
  iconContainer: {
    width: 32,
    alignItems: 'center',
    marginRight: 8,
  },
  title: { color: theme.colors.textPrimary, fontWeight: '600', fontSize: 16 },
  selectedTitle: { color: theme.colors.primary },
  count: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
  thumb: { width: 56, height: 56, borderRadius: 12, marginLeft: 12 },
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: theme.colors.textSecondary,
    fontSize: 14,
  },
  searchDisabled: {
    opacity: 0.6,
    backgroundColor: theme.colors.surface + '80',
  },
});
