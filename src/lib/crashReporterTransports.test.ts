import { __testing, createSentryTransport } from './crashReporterTransports';

jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  setUser: jest.fn(),
  addBreadcrumb: jest.fn(),
}));

import * as Sentry from '@sentry/react-native';

const mockedSentry = Sentry as jest.Mocked<typeof Sentry>;

describe('crashReporterTransports', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createSentryTransport', () => {
    it('forwards captureException with scrubbed extra context', () => {
      const t = createSentryTransport();
      const err = new Error('boom');
      t.captureException(err, {
        stage: 'commit',
        uri: 'file:///private/var/mobile/Containers/Data/photo.jpg',
      });
      expect(mockedSentry.captureException).toHaveBeenCalledWith(err, {
        extra: {
          stage: 'commit',
          uri: '[redacted-uri]',
        },
      });
    });

    it('omits the extra block when no context is provided', () => {
      const t = createSentryTransport();
      t.captureException(new Error('x'));
      expect(mockedSentry.captureException).toHaveBeenCalledWith(expect.any(Error), undefined);
    });

    it('maps captureMessage levels into Sentry severity', () => {
      const t = createSentryTransport();
      t.captureMessage('hi', 'warning');
      expect(mockedSentry.captureMessage).toHaveBeenCalledWith('hi', 'warning');
    });

    it('passes setUser(null) through to clear the Sentry user', () => {
      const t = createSentryTransport();
      t.setUser(null);
      expect(mockedSentry.setUser).toHaveBeenCalledWith(null);
    });

    it('attaches a Sentry user object when setUser receives an id', () => {
      const t = createSentryTransport();
      t.setUser('rc-user-1');
      expect(mockedSentry.setUser).toHaveBeenCalledWith({ id: 'rc-user-1' });
    });

    it('scrubs URIs in breadcrumb data and forwards level mapping', () => {
      const t = createSentryTransport();
      t.addBreadcrumb({
        category: 'media',
        message: 'asset loaded',
        level: 'debug',
        data: { uri: 'ph://1234567890', count: 4 },
      });
      expect(mockedSentry.addBreadcrumb).toHaveBeenCalledWith({
        category: 'media',
        message: 'asset loaded',
        level: 'debug',
        data: { uri: '[redacted-uri]', count: 4 },
      });
    });
  });

  describe('scrubContext', () => {
    it('replaces values with PII-prone URI prefixes', () => {
      const out = __testing.scrubContext({
        a: 'file:///x',
        b: 'ph://foo',
        c: 'assets-library://bar',
        d: '/var/mobile/Container/zzz',
        keep: 'plain-text',
      });
      expect(out).toEqual({
        a: '[redacted-uri]',
        b: '[redacted-uri]',
        c: '[redacted-uri]',
        d: '[redacted-uri]',
        keep: 'plain-text',
      });
    });

    it('leaves non-string values unchanged', () => {
      const out = __testing.scrubContext({ count: 7, ok: true, missing: null });
      expect(out).toEqual({ count: 7, ok: true, missing: null });
    });
  });
});
