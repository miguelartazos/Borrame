import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';
import * as Sentry from '@sentry/react-native';
import PostHog from 'posthog-react-native';
import { analytics } from './analytics';
import { createPostHogTransport } from './analyticsTransports';
import { crashReporter } from './crashReporter';
import { createSentryTransport } from './crashReporterTransports';
import { EntitlementsService } from '../services/EntitlementsService';
import {
  createRevenueCatTransport,
  REVENUECAT_PRO_ENTITLEMENT,
} from '../services/iap/revenueCatTransport';
import { useLimitsStore } from '../features/limits/useLimitsStore';
import { logger } from './logger';

export interface BootstrapConfig {
  sentryDsn?: string;
  posthogApiKey?: string;
  posthogHost?: string;
  revenueCatIosKey?: string;
  revenueCatAndroidKey?: string;
}

// EXPO_PUBLIC_* env vars are inlined by babel-preset-expo at build time, so
// reading them lives behind a function — tests can pass a config override
// rather than mutate process.env (which has no effect after inlining).
function defaultConfigFromEnv(): BootstrapConfig {
  return {
    sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
    posthogApiKey: process.env.EXPO_PUBLIC_POSTHOG_API_KEY,
    posthogHost: process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com',
    revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
    revenueCatAndroidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
  };
}

let bootstrapped = false;

/**
 * Initialize crash reporting, analytics, and IAP transports. Idempotent —
 * safe to call from multiple effects. Each SDK is gated on its env var so
 * builds without keys (e.g. local dev / preview) still launch cleanly.
 */
export function bootstrapIntegrations(configOverride?: BootstrapConfig): void {
  if (bootstrapped) return;
  bootstrapped = true;

  const config = configOverride ?? defaultConfigFromEnv();
  initSentry(config);
  initPostHog(config);
  initRevenueCat(config);
}

function initSentry(config: BootstrapConfig): void {
  if (!config.sentryDsn) {
    logger.info('Sentry DSN not set — crash reports stay no-op');
    return;
  }
  try {
    Sentry.init({
      dsn: config.sentryDsn,
      enableAutoSessionTracking: true,
      // Don't send breadcrumbs that capture asset URIs by default.
      beforeBreadcrumb: (crumb) => {
        if (crumb.data && typeof crumb.data === 'object') {
          for (const k of Object.keys(crumb.data)) {
            const v = crumb.data[k];
            if (typeof v === 'string' && (v.startsWith('file://') || v.startsWith('ph://'))) {
              crumb.data[k] = '[redacted-uri]';
            }
          }
        }
        return crumb;
      },
      tracesSampleRate: __DEV__ ? 0 : 0.1,
    });
    crashReporter.setTransport(createSentryTransport());
    logger.info('Sentry initialized');
  } catch (error) {
    logger.error('Sentry init failed', error);
  }
}

function initPostHog(config: BootstrapConfig): void {
  if (!config.posthogApiKey) {
    logger.info('PostHog API key not set — analytics stay no-op');
    return;
  }
  try {
    const client = new PostHog(config.posthogApiKey, {
      host: config.posthogHost ?? 'https://us.i.posthog.com',
      // We gate every event on analytics.isOptedIn() at the wrapper layer —
      // tell PostHog itself to honor opt-out so even the auto-captured
      // identify/$pageview pings respect the toggle.
      defaultOptIn: false,
    });
    analytics.setTransport(createPostHogTransport(client));
    logger.info('PostHog initialized');
  } catch (error) {
    logger.error('PostHog init failed', error);
  }
}

function initRevenueCat(config: BootstrapConfig): void {
  const apiKey = Platform.OS === 'ios' ? config.revenueCatIosKey : config.revenueCatAndroidKey;
  if (!apiKey) {
    logger.info(`RevenueCat ${Platform.OS} key not set — IAP stays in dev/local mode`);
    return;
  }
  try {
    Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
    Purchases.configure({ apiKey });
    EntitlementsService.setTransport(createRevenueCatTransport());

    // Cross-device unlock: when a customer's entitlements change on another
    // device, RC pushes a CustomerInfo update — re-validate locally so the
    // limits store unlocks immediately without requiring a relaunch.
    Purchases.addCustomerInfoUpdateListener((info) => {
      const isPro = !!info.entitlements.active[REVENUECAT_PRO_ENTITLEMENT];
      if (isPro !== useLimitsStore.getState().isPro) {
        useLimitsStore
          .getState()
          .validateProStatus()
          .catch((error) => logger.warn('validateProStatus failed after RC update', error));
      }
    });

    logger.info('RevenueCat initialized');
  } catch (error) {
    logger.error('RevenueCat init failed', error);
  }
}

export const __testing = {
  reset(): void {
    bootstrapped = false;
  },
};
