/**
 * Crash + error reporting abstraction.
 *
 * Default transport is a no-op so the app ships safely without a configured
 * SDK. Wire in Sentry once `@sentry/react-native` is installed:
 *
 *   import * as Sentry from '@sentry/react-native';
 *   Sentry.init({ dsn: process.env.EXPO_PUBLIC_SENTRY_DSN, ... });
 *   crashReporter.setTransport({
 *     captureException: (e, ctx) => Sentry.captureException(e, { extra: ctx }),
 *     captureMessage: (m, level) => Sentry.captureMessage(m, level),
 *     setUser: (id) => Sentry.setUser(id ? { id } : null),
 *     addBreadcrumb: (b) => Sentry.addBreadcrumb(b),
 *   });
 *
 * Strip PII (asset URIs, file paths) before passing to captureException.
 */

export type CrashLevel = 'fatal' | 'error' | 'warning' | 'info' | 'debug';

export interface CrashBreadcrumb {
  category?: string;
  message?: string;
  level?: CrashLevel;
  data?: Record<string, unknown>;
}

export interface CrashTransport {
  captureException(error: unknown, context?: Record<string, unknown>): void;
  captureMessage(message: string, level?: CrashLevel): void;
  setUser(userId: string | null): void;
  addBreadcrumb(breadcrumb: CrashBreadcrumb): void;
}

const noopTransport: CrashTransport = {
  captureException: () => {},
  captureMessage: () => {},
  setUser: () => {},
  addBreadcrumb: () => {},
};

class CrashReporter {
  private transport: CrashTransport = noopTransport;

  setTransport(transport: CrashTransport): void {
    this.transport = transport;
  }

  captureException(error: unknown, context?: Record<string, unknown>): void {
    this.transport.captureException(error, context);
  }

  captureMessage(message: string, level: CrashLevel = 'info'): void {
    this.transport.captureMessage(message, level);
  }

  setUser(userId: string | null): void {
    this.transport.setUser(userId);
  }

  addBreadcrumb(breadcrumb: CrashBreadcrumb): void {
    this.transport.addBreadcrumb(breadcrumb);
  }
}

export const crashReporter = new CrashReporter();
