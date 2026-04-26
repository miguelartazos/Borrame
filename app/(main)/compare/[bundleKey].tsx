import React, { useCallback } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pressable, View, Text } from '../../../src/tw';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react-native';
import { ErrorBoundary } from '../../../src/components/ErrorBoundary';
import { EmptyState } from '../../../src/components/EmptyState';
import { CompareGrid } from '../../../src/features/compare/CompareGrid';
import { CompareCommitBar } from '../../../src/features/compare/CompareCommitBar';
import { CompareUndoSnackbar } from '../../../src/features/compare/CompareUndoSnackbar';
import { FullscreenViewer } from '../../../src/features/compare/FullscreenViewer';
import { useCompareSession } from '../../../src/features/compare/useCompareSession';
import { useGroupOverlays } from '../../../src/features/compare/useGroupOverlays';
import { useUndoStack } from '../../../src/features/compare/useUndoStack';
import { selectAutoKeeper } from '../../../src/features/compare/selectAutoKeeper';
import { compareTelemetry } from '../../../src/features/compare/telemetry';
import { useSettings } from '../../../src/store/useSettings';
import { clearSkipsForBundle, removeIntent } from '../../../src/db/helpers';
import { db } from '../../../src/db';
import { usePendingStore } from '../../../src/store/usePendingStore';
import type { CompareSessionPage } from '../../../src/features/compare/useCompareSession';
import type { Asset } from '../../../src/db/schema';

type CompareBundleKey = 'duplicados' | 'similares' | 'rafaga';

function isCompareBundleKey(key: string | undefined): key is CompareBundleKey {
  return key === 'duplicados' || key === 'similares' || key === 'rafaga';
}

function bundleKeyFromGroupId(groupId: string): CompareBundleKey {
  if (groupId.startsWith('dup:')) return 'duplicados';
  if (groupId.startsWith('burst:')) return 'rafaga';
  return 'similares';
}

export default function CompareScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ bundleKey?: string }>();
  const bundleKey: CompareBundleKey = isCompareBundleKey(params.bundleKey)
    ? params.bundleKey
    : 'duplicados';

  return (
    <SafeAreaView className="flex-1 bg-dark-100" edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <ErrorBoundary>
        <CompareScreenBody bundleKey={bundleKey} onBack={() => router.back()} />
      </ErrorBoundary>
    </SafeAreaView>
  );
}

interface CompareScreenBodyProps {
  bundleKey: CompareBundleKey;
  onBack: () => void;
}

function CompareScreenBody({ bundleKey, onBack }: CompareScreenBodyProps) {
  const { t } = useTranslation();
  // Fresh-session skip clear, scoped to THIS bundle only: opening Duplicados
  // shouldn't wipe a user's in-flight Similares skip memory. Runs once on
  // mount; subsequent refresh()es preserve skips so undo & pull-to-refresh
  // stay coherent.
  React.useEffect(() => {
    const prefix =
      bundleKey === 'duplicados' ? 'dup' : bundleKey === 'rafaga' ? 'burst' : 'sim';
    void clearSkipsForBundle(prefix).catch(() => {});
  }, [bundleKey]);

  const session = useCompareSession({ bundleKey });
  const autoSuggestKeeper = useSettings((s) => s.autoSuggestKeeper);
  const kindLabel = t(`compare.title.${bundleKey}`);
  const [refreshing, setRefreshing] = React.useState(false);
  const undoStack = useUndoStack();

  const handleRefresh = useCallback(async () => {
    if (session.isLoading || refreshing) return;
    setRefreshing(true);
    try {
      await session.refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, session]);

  const handleUndoDismiss = useCallback(
    async (didUndo: boolean) => {
      const entry = undoStack.pop();
      if (!didUndo || !entry) return;
      try {
        // All-or-nothing: withTransactionAsync auto-rollbacks on throw, so
        // either every intent comes back AND the counter decrements, or the
        // pending bin + count stay exactly where they were.
        await db.withTransactionAsync(async () => {
          for (const id of entry.deleteIds) {
            await removeIntent(id);
          }
        });
      } catch (error) {
        // eslint-disable-next-line no-console
        console.warn('Compare undo rolled back', error);
        return;
      }
      const store = usePendingStore.getState();
      store.setPendingCount(Math.max(0, store.pendingCount - entry.deleteIds.length));
      await store.refreshSpaceEstimate();
      compareTelemetry.undo(entry.bundleKey, entry.deleteIds.length);
      await session.refresh();
    },
    [session, undoStack]
  );

  const handleCommittedDeletes = useCallback(
    (deleteIds: readonly string[]) => {
      undoStack.push({ bundleKey, deleteIds: Array.from(deleteIds) });
    },
    [bundleKey, undoStack]
  );

  let body: React.ReactNode;
  if (session.isLoading) {
    body = (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#fff" />
        <Text className="mt-3 text-white/70">
          {t('compare.loading', { kind: kindLabel })}
        </Text>
      </View>
    );
  } else if (session.page === null) {
    body = (
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#fff" />
        }
      >
        <EmptyState
          title={t('compare.empty.title')}
          subtitle={t('compare.empty.subtitle', { kind: kindLabel })}
          ctaText={t('compare.empty.back')}
          ctaRoute="/(main)/library"
        />
      </ScrollView>
    );
  } else {
    body = (
      <ComparePageController
        // key remounts the controller (and its overlay state) cleanly on
        // every page boundary — no useEffect-driven reset, no stale state.
        key={session.page.id}
        page={session.page}
        assets={session.assets}
        hint={t('compare.hint')}
        autoSuggestKeeper={autoSuggestKeeper}
        onSkip={session.skip}
        onCommit={session.commit}
        onRefresh={handleRefresh}
        refreshing={refreshing}
        onCommittedDeletes={handleCommittedDeletes}
      />
    );
  }

  return (
    <View className="flex-1">
      <Header
        title={kindLabel}
        ordinal={
          session.totalGroups === 0
            ? ''
            : `${session.currentOrdinal} / ${session.totalGroups}`
        }
        onBack={onBack}
      />
      {body}
      <CompareUndoSnackbar
        count={undoStack.pending ? undoStack.pending.deleteIds.length : null}
        onDismiss={handleUndoDismiss}
      />
    </View>
  );
}

interface ComparePageControllerProps {
  page: CompareSessionPage;
  assets: readonly Asset[];
  hint: string;
  autoSuggestKeeper: boolean;
  onSkip: () => Promise<void>;
  onCommit: (deleteIds: readonly string[]) => Promise<{ committed: number }>;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  onCommittedDeletes: (deleteIds: readonly string[]) => void;
}

function ComparePageController({
  page,
  assets,
  hint,
  autoSuggestKeeper,
  onSkip,
  onCommit,
  onRefresh,
  refreshing,
  onCommittedDeletes,
}: ComparePageControllerProps) {
  const initialKeeperId = selectAutoKeeper(assets, autoSuggestKeeper);
  const { overlays, toggleDelete, markKeeper, deleteIds, markedCount } = useGroupOverlays(
    page.memberIds,
    { initialKeeperId }
  );
  const [committing, setCommitting] = React.useState(false);
  const [viewerIndex, setViewerIndex] = React.useState<number | null>(null);
  // Wall-time start for telemetry; reset on every controller mount (per page).
  // Initialised in a mount-only effect so we never call Date.now() during
  // render (the project's lint rule flags impure-in-render calls).
  const pageStartedAtRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    pageStartedAtRef.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only init
  }, []);
  const pageBundleKey = bundleKeyFromGroupId(page.parentGroupId);

  const handleExpand = useCallback(
    (assetId: string) => {
      const idx = assets.findIndex((a) => a.id === assetId);
      if (idx >= 0) setViewerIndex(idx);
    },
    [assets]
  );

  const closeViewer = useCallback(() => setViewerIndex(null), []);

  const handleCommit = useCallback(async () => {
    if (committing) return;
    setCommitting(true);
    try {
      const idsSnapshot = deleteIds.slice();
      const result = await onCommit(idsSnapshot);
      compareTelemetry.pageCommitted({
        bundleKey: pageBundleKey,
        pageMemberCount: page.memberIds.length,
        deleteCount: idsSnapshot.length,
        usedAutoKeeper: initialKeeperId !== null,
        wallTimeMs: pageStartedAtRef.current ? Date.now() - pageStartedAtRef.current : 0,
      });
      if (result.committed > 0) {
        onCommittedDeletes(idsSnapshot);
      }
    } finally {
      setCommitting(false);
    }
  }, [
    committing,
    deleteIds,
    initialKeeperId,
    onCommit,
    onCommittedDeletes,
    page.memberIds.length,
    pageBundleKey,
  ]);

  const handleSkip = useCallback(async () => {
    await onSkip();
    compareTelemetry.pageSkipped({
      bundleKey: pageBundleKey,
      pageMemberCount: page.memberIds.length,
      wallTimeMs: pageStartedAtRef.current ? Date.now() - pageStartedAtRef.current : 0,
    });
  }, [onSkip, page.memberIds.length, pageBundleKey]);

  return (
    <>
      <Text className="px-4 pb-2 text-center text-xs text-white/60">{hint}</Text>
      {/* Zero-height ScrollView purely as the RefreshControl host — the
          actual grid sits beneath. The user can pull-to-refresh by dragging
          from the hint area. */}
      <ScrollView
        scrollEnabled={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" />
        }
        style={{ height: 0 }}
      />
      <CompareGrid
        assets={assets}
        overlays={overlays}
        onTap={toggleDelete}
        onLongPress={markKeeper}
        onExpand={handleExpand}
      />
      <CompareCommitBar
        markedCount={markedCount}
        isCommitting={committing}
        onSkip={handleSkip}
        onCommit={handleCommit}
      />
      <FullscreenViewer
        visible={viewerIndex !== null}
        assets={assets}
        overlays={overlays}
        initialIndex={viewerIndex ?? 0}
        onTap={toggleDelete}
        onLongPress={markKeeper}
        onClose={closeViewer}
      />
    </>
  );
}

interface HeaderProps {
  title: string;
  ordinal: string;
  onBack: () => void;
}

const Header = React.memo<HeaderProps>(({ title, ordinal, onBack }) => {
  return (
    <View className="flex-row items-center px-2 pb-2 pt-1">
      <Pressable
        testID="compare.header.back"
        accessibilityRole="button"
        onPress={onBack}
        className="h-10 w-10 items-center justify-center rounded-full"
      >
        <ChevronLeft size={24} color="#fff" />
      </Pressable>
      <View className="flex-1 items-center">
        <Text className="text-base font-semibold text-white">{title}</Text>
        {ordinal !== '' && (
          <Text className="text-[11px] text-white/60" style={{ fontVariant: ['tabular-nums'] }}>
            {ordinal}
          </Text>
        )}
      </View>
      <View className="h-10 w-10" />
    </View>
  );
});
Header.displayName = 'CompareHeader';
