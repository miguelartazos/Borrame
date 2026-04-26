import { analytics, type AnalyticsTransport } from './analytics';

function makeTransport(): jest.Mocked<AnalyticsTransport> {
  return {
    track: jest.fn(),
    identify: jest.fn(),
    reset: jest.fn(),
  };
}

describe('analytics', () => {
  let transport: jest.Mocked<AnalyticsTransport>;

  beforeEach(() => {
    // Quiesce any previous test's opt-in state on the OLD transport so the
    // fresh transport we install below starts with zero call history.
    analytics.setOptIn(false);
    transport = makeTransport();
    analytics.setTransport(transport);
  });

  it('drops events when opt-in is false', () => {
    analytics.track('paywall_viewed', { trigger: 'home' });
    expect(transport.track).not.toHaveBeenCalled();
  });

  it('forwards events to the transport when opted in', () => {
    analytics.setOptIn(true);
    analytics.track('paywall_viewed', { trigger: 'home' });

    expect(transport.track).toHaveBeenCalledWith('paywall_viewed', { trigger: 'home' });
  });

  it('passes typed milestone params through unchanged', () => {
    analytics.setOptIn(true);
    analytics.track('lifetime_milestone_celebrated', { milestoneBytes: 1024 * 1024 * 1024 });

    expect(transport.track).toHaveBeenCalledWith('lifetime_milestone_celebrated', {
      milestoneBytes: 1024 * 1024 * 1024,
    });
  });

  it('calls transport.reset when user opts out', () => {
    analytics.setOptIn(true);
    analytics.setOptIn(false);

    expect(transport.reset).toHaveBeenCalledTimes(1);
  });

  it('does not call reset when opt-in toggles from false to false', () => {
    analytics.setOptIn(false);
    expect(transport.reset).not.toHaveBeenCalled();
  });

  it('exposes isOptedIn for callers that gate on it', () => {
    expect(analytics.isOptedIn()).toBe(false);
    analytics.setOptIn(true);
    expect(analytics.isOptedIn()).toBe(true);
  });

  it('only forwards identify when opted in and transport supports it', () => {
    analytics.identify('user-123');
    expect(transport.identify).not.toHaveBeenCalled();

    analytics.setOptIn(true);
    analytics.identify('user-123', { plan: 'pro' });
    expect(transport.identify).toHaveBeenCalledWith('user-123', { plan: 'pro' });
  });
});
