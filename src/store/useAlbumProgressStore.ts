import { create } from 'zustand';
import { logger } from '../lib/logger';

interface AlbumProgressStore {
  // Track when album progress needs refreshing
  lastUpdateTimestamp: number;
  refreshTrigger: number;

  // Actions
  triggerProgressRefresh: () => void;
  getLastUpdateTime: () => number;
}

export const useAlbumProgressStore = create<AlbumProgressStore>((set, get) => ({
  lastUpdateTimestamp: Date.now(),
  refreshTrigger: 0,

  triggerProgressRefresh: () => {
    logger.debug('Triggering album progress refresh');
    set({
      lastUpdateTimestamp: Date.now(),
      refreshTrigger: get().refreshTrigger + 1,
    });
  },

  getLastUpdateTime: () => get().lastUpdateTimestamp,
}));

// Selector hooks
export const useAlbumProgressRefreshTrigger = () => useAlbumProgressStore((s) => s.refreshTrigger);
export const useAlbumProgressLastUpdate = () => useAlbumProgressStore((s) => s.lastUpdateTimestamp);
