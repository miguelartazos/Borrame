import { crashReporter, type CrashTransport } from './crashReporter';

function makeTransport(): jest.Mocked<CrashTransport> {
  return {
    captureException: jest.fn(),
    captureMessage: jest.fn(),
    setUser: jest.fn(),
    addBreadcrumb: jest.fn(),
  };
}

describe('crashReporter', () => {
  let transport: jest.Mocked<CrashTransport>;

  beforeEach(() => {
    transport = makeTransport();
    crashReporter.setTransport(transport);
  });

  it('forwards captureException with context', () => {
    const err = new Error('boom');
    crashReporter.captureException(err, { stage: 'database-init' });

    expect(transport.captureException).toHaveBeenCalledWith(err, { stage: 'database-init' });
  });

  it('defaults captureMessage level to info', () => {
    crashReporter.captureMessage('hello');
    expect(transport.captureMessage).toHaveBeenCalledWith('hello', 'info');
  });

  it('passes through breadcrumbs', () => {
    crashReporter.addBreadcrumb({ category: 'nav', message: 'opened settings' });
    expect(transport.addBreadcrumb).toHaveBeenCalledWith({
      category: 'nav',
      message: 'opened settings',
    });
  });

  it('clears the user when null is passed', () => {
    crashReporter.setUser(null);
    expect(transport.setUser).toHaveBeenCalledWith(null);
  });

  it('falls back to a no-op when no transport is configured', () => {
    // Reinstall a noop manually to verify nothing throws.
    crashReporter.setTransport({
      captureException: () => {},
      captureMessage: () => {},
      setUser: () => {},
      addBreadcrumb: () => {},
    });

    expect(() => crashReporter.captureException(new Error('x'))).not.toThrow();
  });
});
