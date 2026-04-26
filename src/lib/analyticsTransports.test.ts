import { createPostHogTransport } from './analyticsTransports';

interface FakePostHog {
  capture: jest.Mock;
  identify: jest.Mock;
  reset: jest.Mock;
  optIn: jest.Mock;
  optOut: jest.Mock;
}

function makeFakePostHog(): FakePostHog {
  return {
    capture: jest.fn(),
    identify: jest.fn(),
    reset: jest.fn(),
    optIn: jest.fn(),
    optOut: jest.fn(),
  };
}

describe('createPostHogTransport', () => {
  let client: FakePostHog;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let transport: ReturnType<typeof createPostHogTransport> & Record<string, any>;

  beforeEach(() => {
    client = makeFakePostHog();
    transport = createPostHogTransport(client as never);
  });

  it('forwards track() with the event name and JSON-safe params', () => {
    transport.track('paywall_viewed', { trigger: 'home', count: 3 });
    expect(client.capture).toHaveBeenCalledWith('paywall_viewed', {
      trigger: 'home',
      count: 3,
    });
  });

  it('passes scalar-only params by reference (no JSON-roundtrip allocation)', () => {
    const params = { trigger: 'home', count: 3, isPro: true, foo: null };
    transport.track('paywall_viewed', params);
    // The fast path must hand the original object reference straight to the
    // SDK — confirms no per-event JSON.stringify cost on the swipe hot path.
    expect(client.capture.mock.calls[0][1]).toBe(params);
  });

  it('passes undefined params through unchanged', () => {
    transport.track('undo');
    expect(client.capture).toHaveBeenCalledWith('undo', undefined);
  });

  it('strips non-JSON values rather than crashing the SDK', () => {
    const cyclic: Record<string, unknown> = { name: 'x' };
    cyclic.self = cyclic;
    transport.track('photo_group_pressed', cyclic);
    // JSON.stringify throws on cycles; the wrapper swallows and sends undefined.
    expect(client.capture).toHaveBeenCalledWith('photo_group_pressed', undefined);
  });

  it('forwards identify() with traits', () => {
    transport.identify?.('user-1', { plan: 'pro' });
    expect(client.identify).toHaveBeenCalledWith('user-1', { plan: 'pro' });
  });

  it('forwards reset() to the client', () => {
    transport.reset?.();
    expect(client.reset).toHaveBeenCalledTimes(1);
  });

  it('flips PostHog opt-in state when setOptIn is called', () => {
    transport.setOptIn?.(true);
    expect(client.optIn).toHaveBeenCalledTimes(1);
    expect(client.optOut).not.toHaveBeenCalled();

    transport.setOptIn?.(false);
    expect(client.optOut).toHaveBeenCalledTimes(1);
  });
});
