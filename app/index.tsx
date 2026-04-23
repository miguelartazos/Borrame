import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'expo-router';
import { usePermissions } from '../src/store/usePermissions';
import { RequestPhotos } from '../src/components/RequestPhotos';
import { LandingScreen } from '../src/components/LandingScreen';
import type { InitializationProgress } from '../src/services/initializationService';
import { initializeApp, isAppInitialized } from '../src/services/initializationService';
import { logger } from '../src/lib/logger';
import '../src/i18n';

export default function Welcome() {
  const router = useRouter();
  const status = usePermissions((s) => s.status);
  const refreshStatus = usePermissions((s) => s.refreshStatus);
  const [showLanding, setShowLanding] = useState(true);
  const [isInitializing, setIsInitializing] = useState(false);
  const [hasInitialized, setHasInitialized] = useState(false);
  const [initProgress, setInitProgress] = useState<InitializationProgress | undefined>();
  const [initError, setInitError] = useState<string | undefined>();
  const navigationTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const initControlRef = useRef<{ cancel: () => void } | undefined>(undefined);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (navigationTimeoutRef.current) {
        clearTimeout(navigationTimeoutRef.current);
      }
      if (initControlRef.current) {
        initControlRef.current.cancel();
      }
    };
  }, []);

  // Check if app is already initialized (returning user)
  useEffect(() => {
    let mounted = true;

    async function checkInitialization() {
      if (status === 'granted' && !hasInitialized && !isInitializing) {
        const initialized = await isAppInitialized();
        if (mounted && initialized) {
          logger.info('App already initialized, navigating to deck');
          setHasInitialized(true);
          router.replace('/(main)/deck');
        }
      }
    }

    checkInitialization();

    return () => {
      mounted = false;
    };
  }, [status, router, hasInitialized, isInitializing]);

  const handleContinue = async () => {
    if (showLanding) {
      // First tap on Continue - check permissions
      setShowLanding(false);
    } else if (status === 'granted' && !isInitializing && !hasInitialized) {
      // User has permissions, start initialization
      setIsInitializing(true);

      try {
        setInitError(undefined);

        // Run all initialization tasks with cancellation support
        const control = await initializeApp((progress) => {
          logger.debug(
            `Initialization progress: ${progress.step} (${progress.progress}/${progress.total})`
          );
          setInitProgress(progress);
        });

        initControlRef.current = control;

        // Mark as initialized and navigate
        setHasInitialized(true);
        setIsInitializing(false);

        // Small delay for smooth transition
        navigationTimeoutRef.current = setTimeout(() => {
          router.replace('/(main)/deck');
        }, 300);
      } catch (error) {
        logger.error('Initialization failed:', error);
        setIsInitializing(false);

        // Show error to user
        const errorMessage = error instanceof Error ? error.message : String(error);
        if (errorMessage.includes('timeout')) {
          setInitError('timeout');
        } else if (errorMessage.includes('cancelled')) {
          // User cancelled, just continue
          setHasInitialized(true);
          router.replace('/(main)/deck');
        } else if (errorMessage.includes('Permission')) {
          setInitError('permission');
        } else {
          setInitError('failed');
        }
      }
    }
  };

  // Show landing screen first
  if (showLanding) {
    return <LandingScreen onContinue={handleContinue} isInitializing={false} />;
  }

  // Show permissions request if needed
  if (status !== 'granted') {
    return <RequestPhotos />;
  }

  // Show loading state while initializing
  if (!hasInitialized) {
    return (
      <LandingScreen
        onContinue={handleContinue}
        isInitializing={isInitializing}
        progress={initProgress}
        error={initError}
      />
    );
  }

  return null;
}
