/* eslint-env jest */
// Mock expo modules
// NOTE: expo-haptics must be mocked before any module imports it, otherwise
// jest-expo 55's doMock('expo-modules-core') factory trips on an unresolved
// react-native Platform reference during Haptics.ts import.
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Soft: 'soft', Rigid: 'rigid' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

jest.mock('expo-sqlite', () => ({
  SQLiteProvider: jest.fn(),
  SQLiteDatabase: jest.fn(),
  openDatabaseAsync: jest.fn(() =>
    Promise.resolve({
      execAsync: jest.fn(),
      runAsync: jest.fn(),
      getFirstAsync: jest.fn(),
      getAllAsync: jest.fn(),
      closeAsync: jest.fn(),
    })
  ),
}));

jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  getAssetsAsync: jest.fn(),
  getAssetInfoAsync: jest.fn(),
  deleteAssetsAsync: jest.fn(),
  createAssetAsync: jest.fn(),
  MediaType: {
    photo: 'photo',
    video: 'video',
    audio: 'audio',
    unknown: 'unknown',
  },
  MediaTypeValue: {
    photo: 'photo',
    video: 'video',
  },
  SortBy: {
    creationTime: 'creationTime',
    modificationTime: 'modificationTime',
  },
}));

// async-storage 3.0 dropped the bundled jest/async-storage-mock entry.
// Inline a minimal in-memory mock that matches the AsyncStorage API.
jest.mock('@react-native-async-storage/async-storage', () => {
  let store = {};
  return {
    __esModule: true,
    default: {
      setItem: jest.fn((k, v) => {
        store[k] = v;
        return Promise.resolve();
      }),
      getItem: jest.fn((k) => Promise.resolve(store[k] ?? null)),
      removeItem: jest.fn((k) => {
        delete store[k];
        return Promise.resolve();
      }),
      mergeItem: jest.fn((k, v) => {
        store[k] = v;
        return Promise.resolve();
      }),
      clear: jest.fn(() => {
        store = {};
        return Promise.resolve();
      }),
      getAllKeys: jest.fn(() => Promise.resolve(Object.keys(store))),
      multiGet: jest.fn((keys) =>
        Promise.resolve(keys.map((k) => [k, store[k] ?? null]))
      ),
      multiSet: jest.fn((entries) => {
        for (const [k, v] of entries) store[k] = v;
        return Promise.resolve();
      }),
      multiRemove: jest.fn((keys) => {
        for (const k of keys) delete store[k];
        return Promise.resolve();
      }),
      multiMerge: jest.fn((entries) => {
        for (const [k, v] of entries) store[k] = v;
        return Promise.resolve();
      }),
      flushGetRequests: jest.fn(),
    },
  };
});

// Mock logger to avoid console noise in tests
jest.mock('./src/lib/logger', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

// RN 0.83 + jest-expo 55 preset doesn't expose AppState/Platform on the
// `react-native` facade object. Patch them onto the jest mock so modules
// that do `import { AppState, Platform } from 'react-native'` work in tests.
{
  const RN = require('react-native');
  RN.AppState = RN.AppState ?? {};
  RN.AppState.addEventListener = jest.fn(() => ({ remove: jest.fn() }));
  RN.AppState.removeEventListener = jest.fn();
  RN.AppState.currentState = 'active';
  RN.Platform = RN.Platform ?? {};
  RN.Platform.OS = RN.Platform.OS ?? 'ios';
  RN.Platform.Version = RN.Platform.Version ?? 17;
  RN.Platform.select = RN.Platform.select ?? ((spec) => spec.ios ?? spec.default);
  RN.Platform.isPad = RN.Platform.isPad ?? false;
  RN.Platform.isTV = RN.Platform.isTV ?? false;
}

// Use the official react-native-worklets jest mock (Reanimated 4 needs all
// the worklet APIs including createSerializable + serializableMappingCache;
// hand-rolled mocks miss exports).
jest.mock('react-native-worklets', () =>
  require('react-native-worklets/lib/module/mock')
);

// Mock react-native-reanimated
jest.mock('react-native-reanimated', () => {
  const Reanimated = require('react-native-reanimated/mock');

  // Override functions that mock doesn't handle well
  Reanimated.cancelAnimation = jest.fn();

  return Reanimated;
});

// Global test utilities
global.beforeEach = beforeEach;
global.afterEach = afterEach;
global.describe = describe;
global.it = it;
global.test = test;
global.expect = expect;
global.jest = jest;
