/**
 * Concrete crash-reporter transports. Mirrors the analyticsTransports split:
 * keep crashReporter.ts SDK-free, push the SDK glue here.
 */

import * as Sentry from '@sentry/react-native';
import type { CrashBreadcrumb, CrashTransport, CrashLevel } from './crashReporter';

const LEVEL_MAP: Record<CrashLevel, Sentry.SeverityLevel> = {
  fatal: 'fatal',
  error: 'error',
  warning: 'warning',
  info: 'info',
  debug: 'debug',
};

export function createSentryTransport(): CrashTransport {
  return {
    captureException(error, context) {
      // Strip values that could leak PII before passing along: file URIs,
      // local paths, and asset URIs that begin with `ph://` or `assets-library://`.
      const safeContext = context ? scrubContext(context) : undefined;
      Sentry.captureException(error, safeContext ? { extra: safeContext } : undefined);
    },
    captureMessage(message, level = 'info') {
      Sentry.captureMessage(message, LEVEL_MAP[level]);
    },
    setUser(userId) {
      Sentry.setUser(userId ? { id: userId } : null);
    },
    addBreadcrumb(breadcrumb: CrashBreadcrumb) {
      Sentry.addBreadcrumb({
        category: breadcrumb.category,
        message: breadcrumb.message,
        level: breadcrumb.level ? LEVEL_MAP[breadcrumb.level] : undefined,
        data: breadcrumb.data ? scrubContext(breadcrumb.data) : undefined,
      });
    },
  };
}

const PII_VALUE_PREFIXES = ['file://', 'ph://', 'assets-library://', '/var/mobile/'];

function scrubContext(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string' && PII_VALUE_PREFIXES.some((p) => value.startsWith(p))) {
      out[key] = '[redacted-uri]';
    } else {
      out[key] = value;
    }
  }
  return out;
}

export const __testing = { scrubContext };
