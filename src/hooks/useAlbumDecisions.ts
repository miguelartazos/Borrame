import { useCallback } from 'react';
import { AlbumService } from '../services/albumService';
import { logger } from '../lib/logger';
import { useDeckSelectedAlbumId } from '../store/useDeckStore';
import { useAlbumProgressStore } from '../store/useAlbumProgressStore';

interface UseAlbumDecisionsReturn {
  recordDecision: (assetId: string, decision: 'keep' | 'delete') => Promise<void>;
}

export function useAlbumDecisions(): UseAlbumDecisionsReturn {
  const selectedAlbumId = useDeckSelectedAlbumId();
  const triggerProgressRefresh = useAlbumProgressStore((s) => s.triggerProgressRefresh);

  const recordDecision = useCallback(
    async (assetId: string, decision: 'keep' | 'delete') => {
      try {
        // Record decision for ALL albums that contain this asset
        // The AlbumService will automatically resolve all album memberships
        await AlbumService.recordAssetDecision(assetId, selectedAlbumId, decision);

        // Trigger UI refresh for album progress
        triggerProgressRefresh();

        logger.info(
          `Recorded ${decision} decision for asset ${assetId} across all containing albums`
        );
      } catch (error) {
        logger.error('Failed to record album decision:', error as Error);
      }
    },
    [selectedAlbumId, triggerProgressRefresh]
  );

  return { recordDecision };
}
