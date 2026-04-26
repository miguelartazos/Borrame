/**
 * RevenueCat IAP transport adapter.
 *
 * Wired to the real `react-native-purchases` SDK. Initialize from app boot:
 *
 *   import Purchases, { LOG_LEVEL } from 'react-native-purchases';
 *   import { EntitlementsService } from '../src/services/EntitlementsService';
 *   import { createRevenueCatTransport, REVENUECAT_PRO_ENTITLEMENT } from
 *     '../src/services/iap/revenueCatTransport';
 *
 *   if (Platform.OS === 'ios') {
 *     Purchases.configure({ apiKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY! });
 *   } else if (Platform.OS === 'android') {
 *     Purchases.configure({ apiKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY! });
 *   }
 *   Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
 *   EntitlementsService.setTransport(createRevenueCatTransport());
 *
 * Cross-device unlock listener:
 *
 *   Purchases.addCustomerInfoUpdateListener(async () => {
 *     await useLimitsStore.getState().validateProStatus();
 *   });
 *
 * App Store Connect product IDs configured in RC dashboard:
 *   swipeclean.pro.monthly  (subscription, monthly)
 *   swipeclean.pro.annual   (subscription, annual)
 *   swipeclean.pro.lifetime (non-consumable, optional)
 */

import Purchases, {
  PURCHASES_ERROR_CODE,
  type PurchasesError,
  type PurchasesPackage,
} from 'react-native-purchases';
import type { Entitlements, IapPlan, IapTransport } from '../EntitlementsService';
import { logger } from '../../lib/logger';

export const REVENUECAT_PRO_ENTITLEMENT = 'pro';

const PRODUCT_ID_BY_PLAN: Record<IapPlan, string> = {
  monthly: 'swipeclean.pro.monthly',
  annual: 'swipeclean.pro.annual',
  lifetime: 'swipeclean.pro.lifetime',
};

export interface RevenueCatTransportOptions {
  entitlementId?: string;
}

/**
 * Build an IapTransport that talks to RevenueCat's StoreKit/Billing facade.
 */
export function createRevenueCatTransport(options: RevenueCatTransportOptions = {}): IapTransport {
  const entitlementId = options.entitlementId ?? REVENUECAT_PRO_ENTITLEMENT;

  async function findPackageForPlan(plan: IapPlan): Promise<PurchasesPackage> {
    const productId = PRODUCT_ID_BY_PLAN[plan];
    const offerings = await Purchases.getOfferings();
    const current = offerings.current;
    if (!current) {
      throw new Error('RevenueCat: no current offering configured in dashboard');
    }
    const pkg = current.availablePackages.find((p) => p.product.identifier === productId);
    if (!pkg) {
      throw new Error(
        `RevenueCat: no package for plan "${plan}" (product ${productId}) in current offering`
      );
    }
    return pkg;
  }

  return {
    async purchase(plan: IapPlan): Promise<Entitlements> {
      try {
        const pkg = await findPackageForPlan(plan);
        const { customerInfo } = await Purchases.purchasePackage(pkg);
        const active = customerInfo.entitlements.active[entitlementId];
        return {
          isPro: !!active,
          productId: pkg.product.identifier,
          unlockedAt: active?.originalPurchaseDate ?? new Date().toISOString(),
          userId: customerInfo.originalAppUserId,
        };
      } catch (error) {
        const purchasesError = error as PurchasesError;
        if (purchasesError?.userCancelled) {
          const cancelled = new Error('Purchase cancelled by user');
          (cancelled as Error & { cause?: unknown }).cause = error;
          throw cancelled;
        }
        if (purchasesError?.code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) {
          const pending = new Error('Payment pending — purchase will complete asynchronously');
          (pending as Error & { cause?: unknown }).cause = error;
          throw pending;
        }
        logger.error('RevenueCat purchase failed', error);
        throw error instanceof Error ? error : new Error(String(error));
      }
    },

    async restore(): Promise<Entitlements | null> {
      try {
        const customerInfo = await Purchases.restorePurchases();
        const active = customerInfo.entitlements.active[entitlementId];
        if (!active) return null;
        return {
          isPro: true,
          productId: active.productIdentifier,
          unlockedAt: active.originalPurchaseDate,
          userId: customerInfo.originalAppUserId,
        };
      } catch (error) {
        logger.error('RevenueCat restore failed', error);
        throw error instanceof Error ? error : new Error(String(error));
      }
    },

    async validate(local: Entitlements | null): Promise<boolean> {
      try {
        const customerInfo = await Purchases.getCustomerInfo();
        return !!customerInfo.entitlements.active[entitlementId];
      } catch (error) {
        // Network failures should NOT silently revoke a previously-valid Pro
        // status — fall back to the local cache so users keep their unlock
        // when offline. The next successful validate() call will reconcile.
        logger.warn('RevenueCat validate failed, trusting local cache', error);
        return Boolean(local?.isPro);
      }
    },
  };
}

export const __testing = { PRODUCT_ID_BY_PLAN };
