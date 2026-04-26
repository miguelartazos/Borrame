import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { View, Text, TextInput, Pressable, FlatList, StyleSheet, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppAlbumService } from '../../services/AppAlbumService';
import { useTranslation } from 'react-i18next';
import { X, Plus, Sparkles } from 'lucide-react-native';
import { theme } from '../../ui';
import { logger } from '../../lib/logger';

interface AlbumItem {
  id: string;
  title: string;
  assetCount: number;
}

interface AlbumPickerPopoverProps {
  visible: boolean;
  selectedId?: string | null;
  onSelect: (id: string, title?: string | null) => void;
  onCreate: (title: string) => void;
  onClose: () => void;
  bottomOffset?: number;
}

export function AlbumPickerPopover({
  visible,
  selectedId,
  onSelect,
  onCreate,
  onClose,
  bottomOffset,
}: AlbumPickerPopoverProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [albums, setAlbums] = useState<AlbumItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (!visible) return;
    (async () => {
      try {
        // Load app-scoped albums instead of device albums
        const appAlbums = await AppAlbumService.listAlbums();
        if (!mounted) return;
        const list: AlbumItem[] = await Promise.all(
          appAlbums.map(async (a) => ({
            id: a.id,
            title: a.title,
            assetCount: await AppAlbumService.countAssets(a.id),
          }))
        );
        setAlbums(list);
        // Show suggestions if no albums exist
        setShowSuggestions(list.length === 0);
      } catch {
        setAlbums([]);
        setShowSuggestions(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return albums;
    return albums.filter((a) => a.title.toLowerCase().includes(q));
  }, [albums, query]);

  const handleCreate = useCallback(
    async (name?: string) => {
      const albumName = name || query.trim();
      if (!albumName) return;

      // Validate name
      const validationError = AppAlbumService.validateAlbumName(albumName);
      if (validationError) {
        Alert.alert(t('common.error'), validationError);
        return;
      }

      // Check for duplicates
      try {
        const isTaken = await AppAlbumService.isNameTaken(albumName);
        if (isTaken) {
          Alert.alert(
            t('common.error'),
            t('albumPicker.duplicateName') || 'An album with this name already exists'
          );
          return;
        }
      } catch (err) {
        logger.error('Failed to check album name', err as Error);
      }

      onCreate(albumName);
      setQuery('');
      onClose();
    },
    [onCreate, onClose, query, t]
  );

  const suggestions = AppAlbumService.getAlbumSuggestions();

  if (!visible) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Backdrop to close popover */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel={t('common.close')}
      />

      <View
        style={[
          styles.panel,
          {
            bottom: bottomOffset ?? insets.bottom + 210,
            right: 70,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={styles.title}>{t('albumPicker.title')}</Text>
          <Pressable onPress={onClose} accessibilityLabel={t('common.close')}>
            <X size={18} color={theme.colors.textSecondary} />
          </Pressable>
        </View>
        <TextInput
          placeholder={t('albumPicker.searchPlaceholder')}
          placeholderTextColor={theme.colors.textSecondary}
          value={query}
          onChangeText={setQuery}
          style={styles.input}
          accessibilityLabel={t('albumPicker.searchPlaceholder')}
        />

        {!!query.trim() && (
          <Pressable
            onPress={() => handleCreate()}
            style={styles.createRow}
            accessibilityLabel={t('albumPicker.create')}
          >
            <Plus size={16} color={theme.colors.primary} />
            <Text style={styles.createText} numberOfLines={1}>
              {t('albumPicker.create')}: "{query.trim()}"
            </Text>
          </Pressable>
        )}

        {showSuggestions && (
          <View style={styles.suggestionsContainer}>
            <View style={styles.suggestionsHeader}>
              <Sparkles size={14} color={theme.colors.primary} />
              <Text style={styles.suggestionsTitle}>
                {t('albumPicker.suggestions') || 'Quick create'}
              </Text>
            </View>
            <View style={styles.suggestionsGrid}>
              {suggestions.slice(0, 6).map((suggestion) => (
                <Pressable
                  key={suggestion}
                  onPress={() => handleCreate(suggestion)}
                  style={styles.suggestionChip}
                  accessibilityLabel={`Create ${suggestion} album`}
                >
                  <Text style={styles.suggestionText}>{suggestion}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          style={{ maxHeight: 260 }}
          contentContainerStyle={{ paddingBottom: 6 }}
          ListEmptyComponent={() => (
            <Text style={styles.emptyText}>{t('albumPicker.noResults')}</Text>
          )}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onSelect(item.id, item.title);
                onClose();
              }}
              style={[
                styles.row,
                {
                  backgroundColor:
                    selectedId === item.id ? theme.colors.primaryMuted : 'transparent',
                },
              ]}
              accessibilityLabel={`${item.title}`}
            >
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: selectedId === item.id ? theme.colors.primary : theme.colors.textPrimary,
                  },
                ]}
                numberOfLines={1}
              >
                {item.title}
              </Text>
              <Text style={styles.rowMeta}>{item.assetCount}</Text>
            </Pressable>
          )}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    width: 280,
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: { fontSize: 14, fontWeight: '600', color: theme.colors.textPrimary },
  input: {
    backgroundColor: theme.colors.surfaceElevated,
    color: theme.colors.textPrimary,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  row: {
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    marginBottom: 6,
  },
  rowTitle: { fontWeight: '600', fontSize: 14 },
  rowMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 12 },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceElevated,
    marginBottom: 8,
  },
  createText: { color: theme.colors.primary, fontWeight: '600', flexShrink: 1 },
  suggestionsContainer: {
    marginVertical: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.line,
  },
  suggestionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  suggestionsTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  suggestionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  suggestionChip: {
    backgroundColor: theme.colors.primaryMuted,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.primary + '20',
  },
  suggestionText: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.primary,
  },
});
