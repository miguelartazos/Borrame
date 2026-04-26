import { Platform } from 'react-native';
import { __testing, bootstrapIntegrations } from './bootstrap';
import { analytics } from './analytics';
import { crashReporter } from './crashReporter';
import { EntitlementsService } from '../services/EntitlementsService';

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  setUser: jest.fn(),
  addBreadcrumb: jest.fn(),
}));

jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {
    configure: jest.fn(),
    setLogLevel: jest.fn(),
    addCustomerInfoUpdateListener: jest.fn(),
    getOfferings: jest.fn(),
    purchasePackage: jest.fn(),
    restorePurchases: jest.fn(),
    getCustomerInfo: jest.fn(),
  },
  LOG_LEVEL: { DEBUG: 'debug', WARN: 'warn' },
  PURCHASES_ERROR_CODE: { PAYMENT_PENDING_ERROR: 'PAYMENT_PENDING_ERROR' },
}));

jest.mock('posthog-react-native', () => {
  const ctor = jest.fn().mockImplementation(() => ({
    capture: jest.fn(),
    identify: jest.fn(),
    reset: jest.fn(),
    optIn: jest.fn(),
    optOut: jest.fn(),
  }));
  return {
    __esModule: true,
    default: ctor,
  };
});

import * as Sentry from '@sentry/react-native';
import Purchases from 'react-native-purchases';
import PostHog from 'posthog-react-native';

const mockedSentry = Sentry as jest.Mocked<typeof Sentry>;
const mockedPurchases = Purchases as jest.Mocked<typeof Purchases>;
const mockedPostHogCtor = PostHog as unknown as jest.Mock;

describe('bootstrapIntegrations', () => {
  beforeEach(() => {
    __testing.reset();
    jest.clearAllMocks();
    EntitlementsService.resetTransport();
  });

  it('skips every SDK init when no keys are provided', () => {
    bootstrapIntegrations({});

    expect(mockedSentry.init).not.toHaveBeenCalled();
    expect(mockedPurchases.configure).not.toHaveBeenCalled();
    expect(mockedPostHogCtor).not.toHaveBeenCalled();
  });

  it('initializes Sentry when its DSN is provided', () => {
    bootstrapIntegrations({ sentryDsn: 'https://abc@o0.ingest.sentry.io/0' });

    expect(mockedSentry.init).toHaveBeenCalledTimes(1);
    const config = mockedSentry.init.mock.calls[0][0];
    expect(config?.dsn).toBe('https://abc@o0.ingest.sentry.io/0');
  });

  it('initializes PostHog with the chosen host when API key is provided', () => {
    bootstrapIntegrations({
      posthogApiKey: 'phc_test',
      posthogHost: 'https://eu.i.posthog.com',
    });

    expect(mockedPostHogCtor).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({ host: 'https://eu.i.posthog.com', defaultOptIn: false })
    );
  });

  it('configures RevenueCat with the iOS API key on iOS', () => {
    Platform.OS = 'ios';
    bootstrapIntegrations({
      revenueCatIosKey: 'appl_test',
      revenueCatAndroidKey: 'goog_test',
    });

    expect(mockedPurchases.configure).toHaveBeenCalledWith({ apiKey: 'appl_test' });
    expect(mockedPurchases.addCustomerInfoUpdateListener).toHaveBeenCalledTimes(1);
  });

  it('is idempotent — a second call does not re-init the SDKs', () => {
    bootstrapIntegrations({ sentryDsn: 'https://abc@o0.ingest.sentry.io/0' });
    bootstrapIntegrations({ sentryDsn: 'https://abc@o0.ingest.sentry.io/0' });

    expect(mockedSentry.init).toHaveBeenCalledTimes(1);
  });

  it('routes analytics opt-in changes through to the PostHog transport', () => {
    bootstrapIntegrations({ posthogApiKey: 'phc_test' });

    const phInstance = mockedPostHogCtor.mock.results[0].value;
    analytics.setOptIn(true);
    expect(phInstance.optIn).toHaveBeenCalledTimes(1);

    analytics.setOptIn(false);
    expect(phInstance.optOut).toHaveBeenCalledTimes(1);
  });

  it('captureException routes through the Sentry transport once initialized', () => {
    bootstrapIntegrations({ sentryDsn: 'https://abc@o0.ingest.sentry.io/0' });

    const err = new Error('test');
    crashReporter.captureException(err, { stage: 'boot' });

    expect(mockedSentry.captureException).toHaveBeenCalledWith(err, {
      extra: { stage: 'boot' },
    });
  });
});
