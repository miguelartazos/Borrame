import React from 'react';
import { Share } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { LifetimeFreedCard } from './LifetimeFreedCard';
import { useGoalStore } from '../../store/useGoalStore';
import { analytics } from '../../lib/analytics';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && Object.keys(opts).length > 0 ? `${key}|${JSON.stringify(opts)}` : key,
  }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('lucide-react-native', () => {
  const ReactInner = require('react');
  const Stub = () => ReactInner.createElement('Stub');
  return new Proxy(
    {},
    {
      get: () => Stub,
    }
  );
});

const ONE_GB = 1024 * 1024 * 1024;

function setLifetime(bytes: number, count: number) {
  useGoalStore.setState({
    lifetimeFreedBytes: bytes,
    lifetimeDeletedCount: count,
  });
}

describe('LifetimeFreedCard', () => {
  beforeEach(() => {
    setLifetime(0, 0);
    jest.clearAllMocks();
  });

  it('renders empty state when nothing has been freed yet', () => {
    setLifetime(0, 0);

    const { getByText, getByTestId, queryByTestId } = render(<LifetimeFreedCard />);

    expect(getByTestId('home.lifetime.amount').props.children).toBe('—');
    expect(getByText('lifetime.empty')).toBeTruthy();
    expect(queryByTestId('home.lifetime.share')).toBeNull();
  });

  it('renders accumulated amount in GB once user has cleared > 1 GB', () => {
    setLifetime(2.5 * ONE_GB, 412);

    const { getByTestId } = render(<LifetimeFreedCard />);

    expect(getByTestId('home.lifetime.amount').props.children).toBe('2.5 GB');
    expect(getByTestId('home.lifetime.share')).toBeTruthy();
  });

  it('invokes Share with translated message when share is tapped', () => {
    setLifetime(2.5 * ONE_GB, 412);
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction });

    const { getByTestId } = render(<LifetimeFreedCard />);
    fireEvent.press(getByTestId('home.lifetime.share'));

    expect(shareSpy).toHaveBeenCalledTimes(1);
    const call = shareSpy.mock.calls[0][0] as { message: string };
    expect(call.message).toContain('lifetime.shareMessage');
    expect(call.message).toContain('2.5 GB');

    shareSpy.mockRestore();
  });

  it('emits a lifetime_freed_shared analytics event after a successful share', async () => {
    setLifetime(2.5 * ONE_GB, 412);
    const trackSpy = jest.spyOn(analytics, 'track').mockImplementation(() => undefined);
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction });

    const { getByTestId } = render(<LifetimeFreedCard />);
    fireEvent.press(getByTestId('home.lifetime.share'));

    await waitFor(() => {
      expect(trackSpy).toHaveBeenCalledWith('lifetime_freed_shared', {
        lifetimeBytes: 2.5 * ONE_GB,
      });
    });

    shareSpy.mockRestore();
    trackSpy.mockRestore();
  });
});
