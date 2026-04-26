import { selectAutoKeeper } from './selectAutoKeeper';
import type { Asset } from '../../db/schema';

function asset(id: string, sizeBytes: number | null): Asset {
  return {
    id,
    uri: `ph://${id}`,
    filename: `${id}.jpg`,
    size_bytes: sizeBytes,
    width: 100,
    height: 100,
    created_at: 0,
    is_screenshot: 0,
  };
}

describe('selectAutoKeeper', () => {
  it('returns null when disabled regardless of input', () => {
    expect(selectAutoKeeper([asset('a', 100), asset('b', 200)], false)).toBeNull();
  });

  it('returns null when fewer than 2 assets are passed', () => {
    expect(selectAutoKeeper([], true)).toBeNull();
    expect(selectAutoKeeper([asset('a', 100)], true)).toBeNull();
  });

  it('returns null when every candidate has zero or NULL size', () => {
    expect(selectAutoKeeper([asset('a', 0), asset('b', null)], true)).toBeNull();
  });

  it('returns the id of the largest asset by size_bytes', () => {
    expect(
      selectAutoKeeper(
        [asset('a', 100), asset('b', 9000), asset('c', 50)],
        true
      )
    ).toBe('b');
  });

  it('breaks ties by first occurrence (stable choice)', () => {
    expect(
      selectAutoKeeper([asset('first', 500), asset('second', 500)], true)
    ).toBe('first');
  });

  it('honors NULL size_bytes as 0 when picking the largest', () => {
    expect(
      selectAutoKeeper([asset('null_one', null), asset('has_size', 1)], true)
    ).toBe('has_size');
  });

  // Property: the keeper's size is ≥ every other candidate's size, for any
  // non-trivial input. NULL sizes are normalised to 0 to mirror the impl.
  it.each([
    [[10, 20, 30, 40]],
    [[7, 0, 13, 0, 1]],
    [[1, 1, 1, 1, 1]],
    [[1024 * 1024, 1, 999_999]],
    [[5, 99, 99, 5]],
  ])('keeper has the maximum size for sizes %p', (rawSizes) => {
    const assets = rawSizes.map((s, i) => asset(`id_${i}`, s));
    const keeperId = selectAutoKeeper(assets, true);
    expect(keeperId).not.toBeNull();
    const keeper = assets.find((a) => a.id === keeperId);
    const keeperSize = keeper?.size_bytes ?? 0;
    for (const a of assets) {
      expect(keeperSize).toBeGreaterThanOrEqual(a.size_bytes ?? 0);
    }
  });
});
