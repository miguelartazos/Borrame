import {
  __testing,
  createRevenueCatTransport,
  REVENUECAT_PRO_ENTITLEMENT,
} from './revenueCatTransport';

jest.mock('react-native-purchases', () => {
  const PURCHASES_ERROR_CODE = {
    PAYMENT_PENDING_ERROR: 'PAYMENT_PENDING_ERROR',
    PURCHASE_CANCELLED_ERROR: 'PURCHASE_CANCELLED_ERROR',
  };
  return {
    __esModule: true,
    default: {
      getOfferings: jest.fn(),
      purchasePackage: jest.fn(),
      restorePurchases: jest.fn(),
      getCustomerInfo: jest.fn(),
      configure: jest.fn(),
      setLogLevel: jest.fn(),
    },
    PURCHASES_ERROR_CODE,
    LOG_LEVEL: { DEBUG: 'debug', WARN: 'warn' },
  };
});

import Purchases, { PURCHASES_ERROR_CODE } from 'react-native-purchases';

const mockedPurchases = Purchases as jest.Mocked<typeof Purchases>;

function makeOffering(productIds: string[]) {
  return {
    current: {
      availablePackages: productIds.map((id) => ({
        identifier: `pkg-${id}`,
        product: { identifier: id, priceString: '$9.99' },
      })),
    },
  };
}

function makeCustomerInfo(
  active: Record<string, { productIdentifier: string; originalPurchaseDate: string }>
) {
  return {
    originalAppUserId: 'rc-user-1',
    entitlements: { active },
  };
}

describe('revenueCatTransport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('static contract', () => {
    it('exposes the canonical entitlement identifier', () => {
      expect(REVENUECAT_PRO_ENTITLEMENT).toBe('pro');
    });

    it('maps each IapPlan to a unique product identifier', () => {
      const ids = Object.values(__testing.PRODUCT_ID_BY_PLAN);
      expect(new Set(ids).size).toBe(ids.length);
      expect(__testing.PRODUCT_ID_BY_PLAN.monthly).toMatch(/monthly$/);
      expect(__testing.PRODUCT_ID_BY_PLAN.annual).toMatch(/annual$/);
      expect(__testing.PRODUCT_ID_BY_PLAN.lifetime).toMatch(/lifetime$/);
    });
  });

  describe('purchase', () => {
    it('returns a Pro entitlement when StoreKit confirms the active entitlement', async () => {
      mockedPurchases.getOfferings.mockResolvedValue(
        makeOffering(['swipeclean.pro.annual']) as never
      );
      mockedPurchases.purchasePackage.mockResolvedValue({
        customerInfo: makeCustomerInfo({
          pro: {
            productIdentifier: 'swipeclean.pro.annual',
            originalPurchaseDate: '2026-04-25T12:00:00.000Z',
          },
        }),
      } as never);

      const transport = createRevenueCatTransport();
      const result = await transport.purchase('annual');

      expect(result.isPro).toBe(true);
      expect(result.productId).toBe('swipeclean.pro.annual');
      expect(result.userId).toBe('rc-user-1');
      expect(result.unlockedAt).toBe('2026-04-25T12:00:00.000Z');
    });

    it('throws a typed error when the user cancels in the StoreKit sheet', async () => {
      mockedPurchases.getOfferings.mockResolvedValue(
        makeOffering(['swipeclean.pro.annual']) as never
      );
      const cancelled = Object.assign(new Error('cancelled'), { userCancelled: true });
      mockedPurchases.purchasePackage.mockRejectedValue(cancelled);

      const transport = createRevenueCatTransport();
      await expect(transport.purchase('annual')).rejects.toThrow('Purchase cancelled by user');
    });

    it('throws a payment-pending message for the deferred-StoreKit case', async () => {
      mockedPurchases.getOfferings.mockResolvedValue(
        makeOffering(['swipeclean.pro.annual']) as never
      );
      const pending = Object.assign(new Error('pending'), {
        code: PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR,
      });
      mockedPurchases.purchasePackage.mockRejectedValue(pending);

      const transport = createRevenueCatTransport();
      await expect(transport.purchase('annual')).rejects.toThrow(/Payment pending/);
    });

    it('throws when the requested plan is missing from the current offering', async () => {
      mockedPurchases.getOfferings.mockResolvedValue(
        makeOffering(['swipeclean.pro.monthly']) as never
      );

      const transport = createRevenueCatTransport();
      await expect(transport.purchase('annual')).rejects.toThrow(/no package for plan "annual"/);
    });

    it('throws when there is no current offering configured in the dashboard', async () => {
      mockedPurchases.getOfferings.mockResolvedValue({ current: null } as never);

      const transport = createRevenueCatTransport();
      await expect(transport.purchase('annual')).rejects.toThrow(/no current offering/);
    });
  });

  describe('restore', () => {
    it('returns a Pro entitlement when an active subscription is found on the account', async () => {
      mockedPurchases.restorePurchases.mockResolvedValue(
        makeCustomerInfo({
          pro: {
            productIdentifier: 'swipeclean.pro.lifetime',
            originalPurchaseDate: '2026-01-01T00:00:00.000Z',
          },
        }) as never
      );

      const transport = createRevenueCatTransport();
      const result = await transport.restore();

      expect(result?.isPro).toBe(true);
      expect(result?.productId).toBe('swipeclean.pro.lifetime');
    });

    it('returns null when the account has no active entitlement', async () => {
      mockedPurchases.restorePurchases.mockResolvedValue(makeCustomerInfo({}) as never);

      const transport = createRevenueCatTransport();
      expect(await transport.restore()).toBeNull();
    });
  });

  describe('validate', () => {
    it('returns true when StoreKit reports the entitlement as active', async () => {
      mockedPurchases.getCustomerInfo.mockResolvedValue(
        makeCustomerInfo({
          pro: {
            productIdentifier: 'swipeclean.pro.monthly',
            originalPurchaseDate: '2026-04-01T00:00:00.000Z',
          },
        }) as never
      );

      const transport = createRevenueCatTransport();
      expect(await transport.validate(null)).toBe(true);
    });

    it('returns false when StoreKit confirms no active entitlement', async () => {
      mockedPurchases.getCustomerInfo.mockResolvedValue(makeCustomerInfo({}) as never);

      const transport = createRevenueCatTransport();
      expect(await transport.validate({ isPro: true })).toBe(false);
    });

    it('falls back to the local cache when the network request fails', async () => {
      mockedPurchases.getCustomerInfo.mockRejectedValue(new Error('network down'));

      const transport = createRevenueCatTransport();
      expect(await transport.validate({ isPro: true })).toBe(true);
      expect(await transport.validate(null)).toBe(false);
    });
  });
});
