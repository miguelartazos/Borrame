import {
  createWorkletRuntime,
  runOnRuntimeAsync,
  type WorkletRuntime,
} from 'react-native-worklets';

let backgroundRuntime: WorkletRuntime | null = null;

function getBackgroundRuntime(): WorkletRuntime {
  if (backgroundRuntime === null) {
    backgroundRuntime = createWorkletRuntime({ name: 'background-scans' });
  }
  return backgroundRuntime;
}

// Runs a workletized function on the shared background Worker Runtime and
// resolves with its return value. Callers must add `'worklet';` as the first
// statement of `fn`. The same runtime is reused across calls, so per-scan
// state should live inside `fn` or via Synchronizable refs.
export function runOnBackground<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => TResult,
  ...args: TArgs
): Promise<TResult> {
  return runOnRuntimeAsync(getBackgroundRuntime(), fn, ...args);
}

export const __testing = {
  reset(): void {
    backgroundRuntime = null;
  },
};
