import React from 'react';
import { Alert, Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import SettingsScreen from './settings';
import { useLimitsStore } from '../src/features/limits/useLimitsStore';
import { useSettings } from '../src/store/useSettings';
import { EntitlementsService } from '../src/services/EntitlementsService';
import { analytics } from '../src/lib/analytics';
import i18n from '../src/i18n';

jest.mock('../src/features/limits/useLimitsStore');
jest.mock('../src/store/useSettings');
jest.mock('../src/services/EntitlementsService');
jest.mock('../src/lib/analytics', () => ({
  analytics: { setOptIn: jest.fn(), track: jest.fn() },
}));
jest.mock('../src/i18n', () => ({
  __esModule: true,
  default: { changeLanguage: jest.fn(() => Promise.resolve()) },
}));
jest.mock('expo-router', () => {
  function Link() {
    return null;
  }
  Link.displayName = 'Link';
  function Trigger() {
    return null;
  }
  Trigger.displayName = 'Link.Trigger';
  function Menu() {
    return null;
  }
  Menu.displayName = 'Link.Menu';
  function MenuAction() {
    return null;
  }
  MenuAction.displayName = 'Link.MenuAction';
  function Preview() {
    return null;
  }
  Preview.displayName = 'Link.Preview';
  Link.Trigger = Trigger;
  Link.Menu = Menu;
  Link.MenuAction = MenuAction;
  Link.Preview = Preview;
  function StackScreen() {
    return null;
  }
  StackScreen.displayName = 'Stack.Screen';
  return {
    Stack: { Screen: StackScreen },
    Link,
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      typeof opts?.count === 'number' ? `${key}|${opts.count}` : key,
  }),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.2.3' } },
}));
jest.mock('lucide-react-native', () => {
  const React = require('react');
  const Stub = () => React.createElement('Stub');
  return new Proxy(
    {},
    {
      get: () => Stub,
    }
  );
});

const mockedUseLimitsStore = useLimitsStore as unknown as jest.Mock;
const mockedUseSettings = useSettings as unknown as jest.Mock;
const mockedEntitlements = EntitlementsService as jest.Mocked<typeof EntitlementsService>;

interface SettingsSlice {
  language: 'en' | 'es';
  setLanguage: jest.Mock;
  hapticFeedback: boolean;
  setHapticFeedback: jest.Mock;
  confirmBeforeDelete: boolean;
  setConfirmBeforeDelete: jest.Mock;
  autoPlayNext: boolean;
  setAutoPlayNext: jest.Mock;
  analyticsOptIn: boolean;
  setAnalyticsOptIn: jest.Mock;
}

interface LimitsSlice {
  isPro: boolean;
  remainingToday: number;
  validateProStatus: jest.Mock;
}

function configureSettings(overrides: Partial<SettingsSlice> = {}): SettingsSlice {
  const slice: SettingsSlice = {
    language: 'en',
    setLanguage: jest.fn(),
    hapticFeedback: true,
    setHapticFeedback: jest.fn(),
    confirmBeforeDelete: true,
    setConfirmBeforeDelete: jest.fn(),
    autoPlayNext: false,
    setAutoPlayNext: jest.fn(),
    analyticsOptIn: false,
    setAnalyticsOptIn: jest.fn(),
    ...overrides,
  };
  mockedUseSettings.mockImplementation((selector: (s: SettingsSlice) => unknown) =>
    selector(slice)
  );
  return slice;
}

function configureLimits(overrides: Partial<LimitsSlice> = {}): LimitsSlice {
  const slice: LimitsSlice = {
    isPro: false,
    remainingToday: 17,
    validateProStatus: jest.fn().mockResolvedValue(false),
    ...overrides,
  };
  mockedUseLimitsStore.mockImplementation((selector: (s: LimitsSlice) => unknown) =>
    selector(slice)
  );
  return slice;
}

describe('SettingsScreen', () => {
  let alertSpy: jest.SpyInstance;
  let linkingSpy: jest.SpyInstance;
  let canOpenSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    canOpenSpy = jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
    linkingSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  });

  afterEach(() => {
    alertSpy.mockRestore();
    canOpenSpy.mockRestore();
    linkingSpy.mockRestore();
  });

  it('renders Free plan status with remaining-deletes pluralization', () => {
    configureSettings();
    configureLimits({ isPro: false, remainingToday: 17 });

    const { getByText } = render(<SettingsScreen />);

    expect(getByText('settings.subscription.proInactive')).toBeTruthy();
    expect(getByText('settings.subscription.remainingToday|17')).toBeTruthy();
  });

  it('renders Pro status and shows manage-subscription row', () => {
    configureSettings();
    configureLimits({ isPro: true, remainingToday: Infinity });

    const { getByText, getByTestId } = render(<SettingsScreen />);

    expect(getByText('settings.subscription.proActive')).toBeTruthy();
    expect(getByText('settings.subscription.unlimitedToday')).toBeTruthy();
    expect(getByTestId('settings.row.manageSubscription')).toBeTruthy();
  });

  it('switches language and calls i18n.changeLanguage', () => {
    const slice = configureSettings({ language: 'en' });
    configureLimits();

    const { getByTestId } = render(<SettingsScreen />);
    fireEvent.press(getByTestId('settings.language.lang-es'));

    expect(slice.setLanguage).toHaveBeenCalledWith('es');
    expect(i18n.changeLanguage).toHaveBeenCalledWith('es');
  });

  it('does not change language when current locale is tapped again', () => {
    const slice = configureSettings({ language: 'en' });
    configureLimits();

    const { getByTestId } = render(<SettingsScreen />);
    fireEvent.press(getByTestId('settings.language.lang-en'));

    expect(slice.setLanguage).not.toHaveBeenCalled();
    expect(i18n.changeLanguage).not.toHaveBeenCalled();
  });

  it('toggles analytics opt-in and propagates to analytics transport', () => {
    const slice = configureSettings({ analyticsOptIn: false });
    configureLimits();

    const { getByTestId } = render(<SettingsScreen />);
    fireEvent(getByTestId('settings.toggle.telemetry'), 'valueChange', true);

    expect(slice.setAnalyticsOptIn).toHaveBeenCalledWith(true);
    expect(analytics.setOptIn).toHaveBeenCalledWith(true);
  });

  it('shows success alert when restore returns Pro', async () => {
    configureSettings();
    const limits = configureLimits({ isPro: false, remainingToday: 17 });
    mockedEntitlements.restorePro.mockResolvedValue({ isPro: true });
    limits.validateProStatus.mockResolvedValue(true);

    const { getByTestId } = render(<SettingsScreen />);
    fireEvent.press(getByTestId('settings.row.restorePurchases'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        'common.success',
        'settings.subscription.restoreSuccess'
      );
    });
  });

  it('shows failure alert when restore finds no purchase', async () => {
    configureSettings();
    const limits = configureLimits({ isPro: false, remainingToday: 17 });
    mockedEntitlements.restorePro.mockResolvedValue(null);
    limits.validateProStatus.mockResolvedValue(false);

    const { getByTestId } = render(<SettingsScreen />);
    fireEvent.press(getByTestId('settings.row.restorePurchases'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        'common.success',
        'settings.subscription.restoreFailure'
      );
    });
  });

  it('opens privacy URL via Linking', async () => {
    configureSettings();
    configureLimits();

    const { getByTestId } = render(<SettingsScreen />);
    fireEvent.press(getByTestId('settings.row.privacy'));

    await waitFor(() => {
      expect(linkingSpy).toHaveBeenCalledWith('https://swipeclean.app/privacy');
    });
  });

  it('builds a mailto URL with version metadata when Email row is tapped', async () => {
    configureSettings();
    configureLimits();

    const { getByTestId } = render(<SettingsScreen />);
    fireEvent.press(getByTestId('settings.row.email'));

    await waitFor(() => {
      expect(linkingSpy).toHaveBeenCalled();
    });
    const url = linkingSpy.mock.calls[0][0] as string;
    expect(url.startsWith('mailto:support@swipeclean.app')).toBe(true);
    expect(url).toContain('Version%3A%201.2.3');
  });
});
