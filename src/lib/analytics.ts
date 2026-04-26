type EventName =
  | 'deck_opened'
  | 'swipe_decide'
  | 'undo'
  | 'filter_changed'
  | 'pending_opened'
  | 'pending_item_restored'
  | 'pending_all_restored'
  | 'commit_preview_shown'
  | 'commit_confirmed'
  | 'commit_canceled'
  | 'commit_completed'
  | 'commit_error'
  | 'limits_cap_hit'
  | 'paywall_viewed'
  | 'paywall_cta_click'
  | 'paywall_unlocked'
  | 'invite_pressed'
  | 'set_goal_pressed'
  | 'photo_group_pressed'
  | 'grid_asset_pressed'
  | 'filter_pressed'
  | 'library_bucket_pressed'
  | 'library_long_press'
  | 'library_filter_duplicates'
  | 'library_filter_videos'
  | 'library_sort_oldest'
  | 'library_filter_pressed'
  | 'library_album_pressed'
  | 'album_picker_opened'
  | 'album_selected'
  | 'album_cleared'
  | 'swipe_tutorial_dismissed'
  | 'commit_blocked_permissions'
  | 'referrals_code_created'
  | 'referrals_share_pressed'
  | 'referrals_code_copied'
  | 'referrals_redeem_failed'
  | 'referrals_code_redeemed'
  | 'lifetime_milestone_celebrated'
  | 'lifetime_freed_shared'
  | 'compare_opened'
  | 'compare_page_committed'
  | 'compare_page_skipped'
  | 'compare_undo'
  | 'compare_chunk_perf';

interface EventParams {
  deck_opened: { filter: string; source?: string };
  swipe_decide: { action: 'delete' | 'keep'; duration?: number };
  undo: undefined;
  filter_changed: { newFilter: string };
  pending_opened: undefined;
  pending_item_restored: undefined;
  pending_all_restored: undefined;
  commit_preview_shown: {
    pendingCount: number;
    eligibleToCommit: number;
    willDefer: number;
    bytesEstimate: number;
    isPro: boolean;
  };
  commit_confirmed: {
    successCount: number;
    failureCount: number;
    bytesFreed: number;
  };
  commit_canceled: undefined;
  commit_completed: {
    successCount: number;
    failureCount: number;
    totalBytes: number;
    permissionError?: boolean;
  };
  commit_error: { error: string };
  commit_blocked_permissions: {
    isLimited: boolean;
    needsUpgrade: boolean;
  };
  limits_cap_hit: undefined;
  paywall_viewed: { trigger: string; bundle?: string; action?: string };
  paywall_cta_click: { trigger?: string; bundle?: string };
  paywall_unlocked: undefined;
  invite_pressed: undefined;
  set_goal_pressed: undefined;
  photo_group_pressed: { date: string };
  grid_asset_pressed: { id: string };
  filter_pressed: undefined;
  library_bucket_pressed: { monthKey: string; count: number };
  library_long_press: { monthKey: string };
  library_filter_duplicates: { monthKey: string };
  library_filter_videos: { monthKey: string };
  library_sort_oldest: { monthKey: string };
  library_filter_pressed: undefined;
  library_album_pressed: {
    albumId: string;
    albumTitle: string;
    albumType: string;
    assetCount: number;
    progress: number;
  };
  album_picker_opened: undefined;
  album_selected: { albumId: string; title?: string };
  album_cleared: undefined;
  swipe_tutorial_dismissed: { direction?: 'left' | 'right' };
  referrals_code_created: undefined;
  referrals_share_pressed: undefined;
  referrals_code_copied: undefined;
  referrals_redeem_failed: { error: string };
  referrals_code_redeemed: { code: string };
  lifetime_milestone_celebrated: { milestoneBytes: number };
  lifetime_freed_shared: { lifetimeBytes: number };
  compare_opened: { bundleKey: string; totalGroups: number };
  compare_page_committed: {
    bundleKey: string;
    pageMemberCount: number;
    deleteCount: number;
    usedAutoKeeper: boolean;
    wallTimeMs: number;
  };
  compare_page_skipped: { bundleKey: string; pageMemberCount: number; wallTimeMs: number };
  compare_undo: { bundleKey: string; restoredCount: number };
  compare_chunk_perf: { entryCount: number; wallTimeMs: number };
}

export interface AnalyticsTransport {
  track(event: string, params?: Record<string, unknown>): void;
  identify?(userId: string, traits?: Record<string, unknown>): void;
  reset?(): void;
  /**
   * Optional hook so transports that have their own opt-in flag (e.g. PostHog)
   * can stay in sync with the user's Settings toggle.
   */
  setOptIn?(value: boolean): void;
}

const noopTransport: AnalyticsTransport = {
  track: () => {},
};

const consoleTransport: AnalyticsTransport = {
  track: (event, params) => {
    // eslint-disable-next-line no-console
    console.log('[Analytics]', event, params);
  },
};

class Analytics {
  private optedIn = false;
  private transport: AnalyticsTransport = __DEV__ ? consoleTransport : noopTransport;

  /**
   * Swap in a real transport (e.g. PostHog) once the SDK is available.
   * Example: analytics.setTransport(createPostHogTransport(posthogClient))
   */
  setTransport(transport: AnalyticsTransport): void {
    this.transport = transport;
  }

  setOptIn(value: boolean): void {
    const wasOptedIn = this.optedIn;
    this.optedIn = value;
    if (wasOptedIn && !value && this.transport.reset) {
      this.transport.reset();
    }
    if (this.transport.setOptIn) {
      this.transport.setOptIn(value);
    }
  }

  isOptedIn(): boolean {
    return this.optedIn;
  }

  identify(userId: string, traits?: Record<string, unknown>): void {
    if (!this.optedIn || !this.transport.identify) return;
    this.transport.identify(userId, traits);
  }

  track<T extends EventName>(event: T, params?: EventParams[T]): void {
    if (!this.optedIn) return;
    this.transport.track(event, params as Record<string, unknown> | undefined);
  }
}

export const analytics = new Analytics();
