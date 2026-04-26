import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../lib/logger';
import { crashReporter } from '../lib/crashReporter';

const ENTITLEMENTS_KEY = '@swipeclean/entitlements';

export interface Entitlements {
  isPro: boolean;
  devMode?: boolean;
  unlockedAt?: string;
  productId?: string;
  receipt?: string;
  userId?: string;
}

export type IapPlan = 'monthly' | 'annual' | 'lifetime';

/**
 * Storefront-agnostic transport. The default `localTransport` only flips
 * a flag in AsyncStorage and is dev-only — production must use a real
 * StoreKit/RevenueCat-backed transport.
 *
 * To wire RevenueCat once `react-native-purchases` is installed:
 *
 *   import Purchases from 'react-native-purchases';
 *   Purchases.configure({ apiKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY! });
 *   EntitlementsService.setTransport(createRevenueCatTransport());
 *
 * The `createRevenueCatTransport` helper is intentionally not shipped here
 * to avoid a hard dependency on the SDK; add it under
 * `src/services/iap/revenueCatTransport.ts` when the SDK is in place.
 */
export interface IapTransport {
  purchase(plan: IapPlan): Promise<Entitlements>;
  restore(): Promise<Entitlements | null>;
  /**
   * Validate persisted entitlements against the storefront. Should return
   * `false` whenever the upstream contradicts our local cache (e.g. user
   * cancelled, refunded, or never purchased).
   */
  validate(local: Entitlements | null): Promise<boolean>;
}

/**
 * Local in-memory transport. Allowed in `__DEV__` so designers can exercise
 * Pro paths without StoreKit; throws in production builds to make
 * accidental ship-without-IAP a loud failure rather than a silent unlock.
 *
 * Persistence is owned by EntitlementsService — transports are pure and
 * never touch AsyncStorage themselves, which avoids double-writes when a
 * future transport (e.g. RevenueCat with its own cache) is plugged in.
 */
const localTransport: IapTransport = {
  async purchase(_plan) {
    if (!__DEV__) {
      const error = new Error('Purchase flow not implemented for production.');
      logger.error('SECURITY: Attempted to purchase Pro without an IAP transport configured');
      crashReporter.captureException(error, { stage: 'iap-purchase' });
      throw error;
    }
    return {
      isPro: true,
      devMode: true,
      unlockedAt: new Date().toISOString(),
    };
  },

  async restore() {
    try {
      const data = await AsyncStorage.getItem(ENTITLEMENTS_KEY);
      return data ? (JSON.parse(data) as Entitlements) : null;
    } catch (error) {
      logger.error('Local restore failed', error);
      return null;
    }
  },

  async validate(local) {
    if (!local) return false;
    if (local.devMode) {
      logger.warn('Dev-mode entitlements present during validation');
      return false;
    }
    return Boolean(local.isPro);
  },
};

let activeTransport: IapTransport = localTransport;

export class EntitlementsService {
  /**
   * Override the active transport. Call once at app boot after the IAP SDK
   * is initialized. Tests can also use this to inject a mock transport.
   */
  static setTransport(transport: IapTransport): void {
    activeTransport = transport;
  }

  /**
   * Reset to the local AsyncStorage transport. Mainly used in tests.
   */
  static resetTransport(): void {
    activeTransport = localTransport;
  }

  static async getEntitlements(): Promise<Entitlements | null> {
    try {
      const data = await AsyncStorage.getItem(ENTITLEMENTS_KEY);
      return data ? (JSON.parse(data) as Entitlements) : null;
    } catch (error) {
      logger.error('Failed to get entitlements', error);
      return null;
    }
  }

  static async purchasePro(plan: IapPlan = 'annual'): Promise<Entitlements> {
    const entitlements = await activeTransport.purchase(plan);
    await AsyncStorage.setItem(ENTITLEMENTS_KEY, JSON.stringify(entitlements));
    return entitlements;
  }

  static async restorePro(): Promise<Entitlements | null> {
    try {
      const restored = await activeTransport.restore();
      if (restored) {
        await AsyncStorage.setItem(ENTITLEMENTS_KEY, JSON.stringify(restored));
      }
      return restored;
    } catch (error) {
      logger.error('Restore failed', error);
      crashReporter.captureException(error, { stage: 'iap-restore' });
      return null;
    }
  }

  static async validate(): Promise<boolean> {
    try {
      const local = await EntitlementsService.getEntitlements();
      const isValid = await activeTransport.validate(local);
      if (!isValid && local?.isPro) {
        // Keep cache in sync when the storefront says we're no longer Pro.
        await AsyncStorage.setItem(ENTITLEMENTS_KEY, JSON.stringify({ ...local, isPro: false }));
      }
      return isValid;
    } catch (error) {
      logger.error('Failed to validate entitlements', error);
      crashReporter.captureException(error, { stage: 'iap-validate' });
      return false;
    }
  }
}
