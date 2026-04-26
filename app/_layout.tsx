import 'react-native-gesture-handler';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View, Text } from '../src/tw';
import { migrate, getDatabase } from '../src/db';
import { recoverStuckCommits } from '../src/db/commitLog';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../src/lib/logger';
import { analytics } from '../src/lib/analytics';
import { crashReporter } from '../src/lib/crashReporter';
import { bootstrapIntegrations } from '../src/lib/bootstrap';
import { useSettings } from '../src/store/useSettings';
import i18n from '../src/i18n';
import '../global.css';

// Initialize crash reporting, analytics, and IAP transports as early as
// possible so DB-init failures and module-load errors are captured.
bootstrapIntegrations();

export default function RootLayout() {
  const [isDbReady, setIsDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const analyticsOptIn = useSettings((s) => s.analyticsOptIn);
  const language = useSettings((s) => s.language);

  useEffect(() => {
    const initDatabase = async () => {
      try {
        // Clear dev-mode Pro status in production builds
        if (!__DEV__) {
          const entitlementsKey = '@swipeclean/entitlements';
          const entitlements = await AsyncStorage.getItem(entitlementsKey);
          if (entitlements) {
            try {
              const data = JSON.parse(entitlements);
              if (data.devMode) {
                logger.warn('Clearing dev-mode Pro status from production build');
                await AsyncStorage.removeItem(entitlementsKey);
              }
            } catch (parseError) {
              logger.error('Failed to parse entitlements', parseError);
            }
          }
        }

        await migrate();
        const db = await getDatabase();
        await recoverStuckCommits(db); // Clean up any orphaned commits
        setIsDbReady(true);
      } catch (error) {
        logger.error('Failed to initialize database:', error as Error);
        crashReporter.captureException(error, { stage: 'database-init' });
        setDbError(error instanceof Error ? error.message : 'Database initialization failed');
      }
    };

    initDatabase();
  }, []);

  // Initialize analytics opt-in from settings
  useEffect(() => {
    analytics.setOptIn(analyticsOptIn);
  }, [analyticsOptIn]);

  // Apply persisted language to i18n
  useEffect(() => {
    if (language && i18n.language !== language) {
      i18n.changeLanguage(language).catch((error) => {
        logger.error('Failed to apply persisted language', error);
      });
    }
  }, [language]);

  if (dbError) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View className="flex-1 items-center justify-center p-6">
          <Text className="text-danger text-lg font-semibold">Database Error</Text>
          <Text className="mt-2 text-center text-gray-600">{dbError}</Text>
        </View>
      </GestureHandlerRootView>
    );
  }

  if (!isDbReady) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View className="flex-1 items-center justify-center">
          <Text className="text-gray-600">Initializing database...</Text>
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(onboarding)" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="(main)" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: true, presentation: 'card' }} />
      </Stack>
    </GestureHandlerRootView>
  );
}
