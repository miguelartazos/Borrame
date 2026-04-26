import { laplacianVariance, rgbaToGrayscale } from './laplacian';

const makeUniform = (width: number, height: number, value: number): Uint8Array => {
  const gray = new Uint8Array(width * height);
  gray.fill(value);
  return gray;
};

const makeCheckerboard = (width: number, height: number): Uint8Array => {
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      gray[y * width + x] = (x + y) % 2 === 0 ? 0 : 255;
    }
  }
  return gray;
};

const makeHorizontalStripes = (width: number, height: number): Uint8Array => {
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const value = y % 2 === 0 ? 0 : 255;
    for (let x = 0; x < width; x++) {
      gray[y * width + x] = value;
    }
  }
  return gray;
};

describe('rgbaToGrayscale', () => {
  it('converts pure red to expected luma (0.299 * 255 ≈ 76)', () => {
    const rgba = new Uint8Array([255, 0, 0, 255]);
    expect(rgbaToGrayscale(rgba)[0]).toBe(76);
  });

  it('converts pure green to expected luma (0.587 * 255 ≈ 150)', () => {
    const rgba = new Uint8Array([0, 255, 0, 255]);
    expect(rgbaToGrayscale(rgba)[0]).toBe(150);
  });

  it('converts pure blue to expected luma (0.114 * 255 ≈ 29)', () => {
    const rgba = new Uint8Array([0, 0, 255, 255]);
    expect(rgbaToGrayscale(rgba)[0]).toBe(29);
  });

  it('converts white to 255 and black to 0', () => {
    const rgba = new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]);
    const gray = rgbaToGrayscale(rgba);
    expect(gray[0]).toBe(255);
    expect(gray[1]).toBe(0);
  });

  it('ignores alpha channel', () => {
    const opaqueRed = rgbaToGrayscale(new Uint8Array([255, 0, 0, 255]))[0];
    const transparentRed = rgbaToGrayscale(new Uint8Array([255, 0, 0, 0]))[0];
    expect(opaqueRed).toBe(transparentRed);
  });

  it('throws when length is not a multiple of 4', () => {
    expect(() => rgbaToGrayscale(new Uint8Array([1, 2, 3]))).toThrow(
      /not divisible by 4/
    );
  });
});

describe('laplacianVariance', () => {
  it('returns 0 for a uniform image (no edges)', () => {
    const gray = makeUniform(10, 10, 128);
    expect(laplacianVariance(gray, 10, 10)).toBe(0);
  });

  it('returns > 0 for a checkerboard (maximum high-frequency detail)', () => {
    const gray = makeCheckerboard(10, 10);
    expect(laplacianVariance(gray, 10, 10)).toBeGreaterThan(0);
  });

  it('scores a checkerboard higher than horizontal stripes (more edges per pixel)', () => {
    const checker = laplacianVariance(makeCheckerboard(10, 10), 10, 10);
    const stripes = laplacianVariance(makeHorizontalStripes(10, 10), 10, 10);
    expect(checker).toBeGreaterThan(stripes);
  });

  it('scores a blurred-down version lower than the sharp original', () => {
    const sharp = makeCheckerboard(20, 20);
    const blurred = new Uint8Array(sharp.length);
    // 3x3 box blur over the checkerboard reduces edge amplitude.
    for (let y = 1; y < 19; y++) {
      for (let x = 1; x < 19; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            sum += sharp[(y + dy) * 20 + (x + dx)];
          }
        }
        blurred[y * 20 + x] = Math.round(sum / 9);
      }
    }
    expect(laplacianVariance(blurred, 20, 20)).toBeLessThan(
      laplacianVariance(sharp, 20, 20)
    );
  });

  it('throws when width or height is below the 3x3 kernel minimum', () => {
    expect(() => laplacianVariance(makeUniform(2, 10, 0), 2, 10)).toThrow(/>= 3/);
    expect(() => laplacianVariance(makeUniform(10, 2, 0), 10, 2)).toThrow(/>= 3/);
  });

  it('throws when gray buffer length does not match dimensions', () => {
    expect(() => laplacianVariance(new Uint8Array(99), 10, 10)).toThrow(
      /gray length/
    );
  });
});
