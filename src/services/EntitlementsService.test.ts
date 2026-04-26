import AsyncStorage from '@react-native-async-storage/async-storage';
import { EntitlementsService, type Entitlements, type IapTransport } from './EntitlementsService';

function makeTransport(overrides: Partial<IapTransport> = {}): jest.Mocked<IapTransport> {
  return {
    purchase: jest.fn(async () => ({ isPro: true, productId: 'pro.annual' })),
    restore: jest.fn(async () => null),
    validate: jest.fn(async () => false),
    ...overrides,
  } as jest.Mocked<IapTransport>;
}

describe('EntitlementsService', () => {
  beforeEach(async () => {
    EntitlementsService.resetTransport();
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  describe('purchasePro', () => {
    it('delegates to the active transport and persists the result', async () => {
      const transport = makeTransport({
        purchase: jest.fn(async () => ({
          isPro: true,
          productId: 'swipeclean.pro.annual',
          unlockedAt: '2026-04-25T00:00:00.000Z',
        })),
      });
      EntitlementsService.setTransport(transport);

      const result = await EntitlementsService.purchasePro('annual');

      expect(transport.purchase).toHaveBeenCalledWith('annual');
      expect(result.isPro).toBe(true);

      const stored = await AsyncStorage.getItem('@swipeclean/entitlements');
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored as string) as Entitlements;
      expect(parsed.isPro).toBe(true);
      expect(parsed.productId).toBe('swipeclean.pro.annual');
    });

    it('uses annual as the default plan when caller omits one', async () => {
      const transport = makeTransport();
      EntitlementsService.setTransport(transport);

      await EntitlementsService.purchasePro();

      expect(transport.purchase).toHaveBeenCalledWith('annual');
    });

    it('propagates errors from the transport to the caller', async () => {
      const transport = makeTransport({
        purchase: jest.fn(async () => {
          throw new Error('user cancelled');
        }),
      });
      EntitlementsService.setTransport(transport);

      await expect(EntitlementsService.purchasePro('monthly')).rejects.toThrow('user cancelled');
    });
  });

  describe('restorePro', () => {
    it('persists the restored entitlement when the transport returns one', async () => {
      const transport = makeTransport({
        restore: jest.fn(async () => ({
          isPro: true,
          productId: 'swipeclean.pro.lifetime',
          userId: 'rc-user-1',
        })),
      });
      EntitlementsService.setTransport(transport);

      const result = await EntitlementsService.restorePro();

      expect(result?.isPro).toBe(true);
      const stored = await AsyncStorage.getItem('@swipeclean/entitlements');
      expect(JSON.parse(stored as string).userId).toBe('rc-user-1');
    });

    it('returns null and does not throw when transport rejects', async () => {
      const transport = makeTransport({
        restore: jest.fn(async () => {
          throw new Error('network down');
        }),
      });
      EntitlementsService.setTransport(transport);

      const result = await EntitlementsService.restorePro();

      expect(result).toBeNull();
    });

    it('returns null when the transport finds no prior purchase', async () => {
      const transport = makeTransport({ restore: jest.fn(async () => null) });
      EntitlementsService.setTransport(transport);

      const result = await EntitlementsService.restorePro();

      expect(result).toBeNull();
    });
  });

  describe('validate', () => {
    it('downgrades the local cache when the transport reports Pro is no longer valid', async () => {
      await AsyncStorage.setItem(
        '@swipeclean/entitlements',
        JSON.stringify({ isPro: true, productId: 'pro.monthly' })
      );
      const transport = makeTransport({ validate: jest.fn(async () => false) });
      EntitlementsService.setTransport(transport);

      const isValid = await EntitlementsService.validate();

      expect(isValid).toBe(false);
      const stored = JSON.parse(
        (await AsyncStorage.getItem('@swipeclean/entitlements')) as string
      ) as Entitlements;
      expect(stored.isPro).toBe(false);
      expect(stored.productId).toBe('pro.monthly');
    });

    it('returns true and leaves cache untouched when transport validates Pro', async () => {
      await AsyncStorage.setItem(
        '@swipeclean/entitlements',
        JSON.stringify({ isPro: true, productId: 'pro.annual' })
      );
      const transport = makeTransport({ validate: jest.fn(async () => true) });
      EntitlementsService.setTransport(transport);

      const isValid = await EntitlementsService.validate();

      expect(isValid).toBe(true);
      const stored = JSON.parse(
        (await AsyncStorage.getItem('@swipeclean/entitlements')) as string
      ) as Entitlements;
      expect(stored.isPro).toBe(true);
    });

    it('returns false when validate throws', async () => {
      const transport = makeTransport({
        validate: jest.fn(async () => {
          throw new Error('fetch failed');
        }),
      });
      EntitlementsService.setTransport(transport);

      const isValid = await EntitlementsService.validate();

      expect(isValid).toBe(false);
    });
  });
});
