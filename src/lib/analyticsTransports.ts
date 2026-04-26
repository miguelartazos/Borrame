/**
 * Concrete analytics transports. Kept separate from analytics.ts so the core
 * module stays SDK-free and testable.
 */

import type { PostHog } from 'posthog-react-native';
import type { JsonType, PostHogEventProperties } from '@posthog/core';
import type { AnalyticsTransport } from './analytics';

// PostHog only accepts JSON-serializable values. Track fires on every swipe
// (`swipe_decide`) so the sanitizer is on the per-frame hot path — keep it
// allocation-free for the 99% case where every value is already a primitive,
// and fall back to JSON-roundtrip only when an unsafe value is detected.
function isJsonScalar(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function toJsonSafe(
  params: Record<string, unknown> | undefined
): PostHogEventProperties | undefined {
  if (!params) return undefined;
  let needsCoercion = false;
  for (const key in params) {
    if (!Object.prototype.hasOwnProperty.call(params, key)) continue;
    if (!isJsonScalar(params[key])) {
      needsCoercion = true;
      break;
    }
  }
  if (!needsCoercion) {
    return params as Record<string, JsonType>;
  }
  try {
    return JSON.parse(JSON.stringify(params)) as PostHogEventProperties;
  } catch {
    return undefined;
  }
}

/**
 * Build a transport that forwards every analytics.track() call into PostHog.
 *
 *   const ph = new PostHog(apiKey, { host });
 *   await ph.ready();
 *   analytics.setTransport(createPostHogTransport(ph));
 *
 * PostHog's own opt-in is independent of analytics.setOptIn(). The Settings
 * screen already gates `analytics.setOptIn(true|false)` on user consent, and
 * the analytics.track() wrapper short-circuits before reaching here when
 * opted out — so we don't double-gate inside the transport.
 */
export function createPostHogTransport(client: PostHog): AnalyticsTransport {
  return {
    track(event, params) {
      client.capture(event, toJsonSafe(params));
    },
    identify(userId, traits) {
      client.identify(userId, toJsonSafe(traits));
    },
    reset() {
      client.reset();
    },
    setOptIn(value) {
      if (value) {
        client.optIn();
      } else {
        client.optOut();
      }
    },
  };
}
