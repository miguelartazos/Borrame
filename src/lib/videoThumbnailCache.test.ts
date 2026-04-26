import { createVideoPlayer } from 'expo-video';
import { getVideoThumbnail, __testing } from './videoThumbnailCache';

jest.mock('expo-video', () => ({
  createVideoPlayer: jest.fn(),
}));

const mockCreatePlayer = createVideoPlayer as jest.Mock;

function playerForKey(key: string) {
  return {
    generateThumbnailsAsync: jest.fn(async () => [
      { __thumb: key, width: 512, height: 288, requestedTime: 0, actualTime: 0 },
    ]),
    release: jest.fn(),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  __testing.reset();
});

describe('getVideoThumbnail', () => {
  it('creates a player, returns a thumbnail, and caches it under the given key', async () => {
    mockCreatePlayer.mockImplementation(() => playerForKey('a'));

    const first = await getVideoThumbnail('ph://a', 'a');

    expect(mockCreatePlayer).toHaveBeenCalledWith('ph://a');
    expect((first as unknown as { __thumb: string }).__thumb).toBe('a');
    expect(__testing.size()).toBe(1);
  });

  it('serves subsequent calls for the same key without hitting the native player', async () => {
    mockCreatePlayer.mockImplementation(() => playerForKey('a'));

    await getVideoThumbnail('ph://a', 'a');
    await getVideoThumbnail('ph://a', 'a');
    await getVideoThumbnail('ph://a', 'a');

    expect(mockCreatePlayer).toHaveBeenCalledTimes(1);
  });

  it('dedupes concurrent calls for the same key into a single in-flight promise', async () => {
    mockCreatePlayer.mockImplementation(() => playerForKey('a'));

    const [a, b, c] = await Promise.all([
      getVideoThumbnail('ph://a', 'a'),
      getVideoThumbnail('ph://a', 'a'),
      getVideoThumbnail('ph://a', 'a'),
    ]);

    expect(mockCreatePlayer).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  it('evicts the least-recently-used entry when the cap is exceeded', async () => {
    __testing.setMaxEntries(2);
    mockCreatePlayer.mockImplementation((uri: string) => playerForKey(uri));

    await getVideoThumbnail('uri-a', 'a');
    await getVideoThumbnail('uri-b', 'b');
    // Touch 'a' so it becomes MRU; 'b' is now LRU.
    await getVideoThumbnail('uri-a', 'a');
    await getVideoThumbnail('uri-c', 'c');

    expect(__testing.keysInOrder()).toEqual(['a', 'c']);
  });

  it('returns null and does not cache when thumbnail generation throws', async () => {
    mockCreatePlayer.mockImplementation(() => ({
      generateThumbnailsAsync: jest.fn(async () => {
        throw new Error('native decoder failed');
      }),
      release: jest.fn(),
    }));

    const result = await getVideoThumbnail('uri-x', 'x');
    expect(result).toBeNull();
    expect(__testing.size()).toBe(0);
  });

  it('releases the native player even when generation fails', async () => {
    const release = jest.fn();
    mockCreatePlayer.mockImplementation(() => ({
      generateThumbnailsAsync: jest.fn(async () => {
        throw new Error('boom');
      }),
      release,
    }));

    await getVideoThumbnail('uri-e', 'e');
    expect(release).toHaveBeenCalledTimes(1);
  });
});
