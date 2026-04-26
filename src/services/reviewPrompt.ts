import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { logger } from '../lib/logger';

const STATE_KEY = '@swipeclean/reviewPrompt';
const MIN_PHOTOS_IN_COMMIT = 5;
const MIN_HOURS_SINCE_FIRST_RUN = 24;
const MIN_DAYS_BETWEEN_PROMPTS = 90;

interface ReviewPromptState {
  firstSeenAt: number;
  lastPromptedAt: number | null;
  promptCount: number;
}

async function loadState(): Promise<ReviewPromptState> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    if (raw) return JSON.parse(raw) as ReviewPromptState;
  } catch (error) {
    logger.warn('reviewPrompt: failed to load state', error);
  }
  const fresh: ReviewPromptState = {
    firstSeenAt: Date.now(),
    lastPromptedAt: null,
    promptCount: 0,
  };
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(fresh));
  return fresh;
}

async function saveState(state: ReviewPromptState): Promise<void> {
  try {
    await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (error) {
    logger.warn('reviewPrompt: failed to save state', error);
  }
}

/**
 * Request an in-app store review at a moment of user delight (a successful
 * bulk commit). iOS itself caps SKStoreReviewController to 3 prompts/year,
 * but we add our own gates so we never prompt on the first session and
 * never within 90 days of the last attempt.
 *
 * Uses a dynamic import so the module is optional — if `expo-store-review`
 * is not installed, this is a silent no-op and shipping is unblocked.
 */
export async function maybeRequestReviewAfterCommit(opts: {
  successCount: number;
  failureCount: number;
}): Promise<void> {
  if (Platform.OS !== 'ios') return;
  if (opts.failureCount > 0) return;
  if (opts.successCount < MIN_PHOTOS_IN_COMMIT) return;

  const state = await loadState();
  const now = Date.now();

  const hoursSinceFirstSeen = (now - state.firstSeenAt) / (1000 * 60 * 60);
  if (hoursSinceFirstSeen < MIN_HOURS_SINCE_FIRST_RUN) return;

  if (state.lastPromptedAt) {
    const daysSincePrompt = (now - state.lastPromptedAt) / (1000 * 60 * 60 * 24);
    if (daysSincePrompt < MIN_DAYS_BETWEEN_PROMPTS) return;
  }

  try {
    // Dynamic import keeps this module optional — if `expo-store-review`
    // isn't installed yet, the prompt is a silent no-op and the build still ships.
    const mod = (await import(
      // @ts-expect-error optional peer; resolved at runtime when installed
      'expo-store-review'
    ).catch(() => null)) as
      | { isAvailableAsync(): Promise<boolean>; requestReview(): Promise<void> }
      | null;
    if (!mod) {
      logger.info('reviewPrompt: expo-store-review not installed — skipping');
      return;
    }
    const available = await mod.isAvailableAsync();
    if (!available) return;

    await mod.requestReview();
    await saveState({ ...state, lastPromptedAt: now, promptCount: state.promptCount + 1 });
  } catch (error) {
    logger.warn('reviewPrompt: request failed', error);
  }
}

export const __testing = { STATE_KEY, MIN_PHOTOS_IN_COMMIT };
