import { useEffect, useRef, useState } from 'react';
import { Redirect } from 'expo-router';
import { useOnboardingCompleted } from '../src/store/useOnboardingStore';
import { usePermissions } from '../src/store/usePermissions';
import { LoadingScreen } from '../src/components/LoadingScreen';
import {
  initializeApp,
  isAppInitialized,
  type InitializationProgress,
} from '../src/services/initializationService';
import { logger } from '../src/lib/logger';
import '../src/i18n';

/**
 * Entry route. Decides where to send the user based on onboarding state and
 * DB readiness:
 *
 *   - Not completed onboarding    → /(onboarding)/welcome
 *   - Completed but no permission → /(onboarding)/permission (rare: revoked)
 *   - Completed + DB has assets   → /(main)/deck
 *   - Completed but DB empty      → init in background, show LoadingScreen,
 *                                   then redirect to deck
 */
export default function Index() {
  const completed = useOnboardingCompleted();
  const permissionStatus = usePermissions((s) => s.status);
  const refreshPermissions = usePermissions((s) => s.refreshStatus);

  const [permsRefreshed, setPermsRefreshed] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [initProgress, setInitProgress] = useState<InitializationProgress | undefined>();
  const [initError, setInitError] = useState<string | undefined>();
  const initControlRef = useRef<{ cancel: () => void } | undefined>(undefined);

  useEffect(() => {
    let mounted = true;
    refreshPermissions().finally(() => {
      if (mounted) setPermsRefreshed(true);
    });
    return () => {
      mounted = false;
    };
  }, [refreshPermissions]);

  const hasPermission = permissionStatus === 'granted' || permissionStatus === 'limited';
  const needsAsyncInit = permsRefreshed && completed && hasPermission;

  useEffect(() => {
    if (!needsAsyncInit) return;

    let mounted = true;
    (async () => {
      try {
        const initialized = await isAppInitialized();
        if (!mounted) return;

        if (initialized) {
          setIsReady(true);
          return;
        }

        // Onboarding flagged complete but DB is empty — re-run initialization.
        const control = await initializeApp((progress) => {
          if (mounted) setInitProgress(progress);
        });
        initControlRef.current = control;

        if (mounted) setIsReady(true);
      } catch (error) {
        if (!mounted) return;
        logger.error('Index: initialization failed after onboarding', error);
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('cancelled')) {
          // User cancelled; the deck handles an empty DB.
          setIsReady(true);
        } else {
          setInitError('failed');
        }
      }
    })();

    return () => {
      mounted = false;
      initControlRef.current?.cancel();
    };
  }, [needsAsyncInit]);

  if (!permsRefreshed) return <LoadingScreen />;
  if (!completed) return <Redirect href="/(onboarding)/welcome" />;
  if (!hasPermission) return <Redirect href="/(onboarding)/permission" />;
  if (isReady) return <Redirect href="/(main)/deck" />;
  return <LoadingScreen progress={initProgress} error={initError} />;
}
