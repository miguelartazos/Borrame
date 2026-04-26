// Pure blur-score math. Kept free of worklet directives and native imports
// so it can be unit-tested directly and shipped into a Worker Runtime via
// a thin `'worklet';` wrapper at the call site.

// Rec. 601 luma coefficients
const LUMA_R = 0.299;
const LUMA_G = 0.587;
const LUMA_B = 0.114;

const MIN_DIMENSION = 3; // 3x3 kernel needs at least one interior pixel

export function rgbaToGrayscale(rgba: Uint8Array): Uint8Array {
  if (rgba.length % 4 !== 0) {
    throw new Error(`rgbaToGrayscale: length ${rgba.length} not divisible by 4`);
  }
  const pixelCount = rgba.length / 4;
  const gray = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const base = i * 4;
    const r = rgba[base];
    const g = rgba[base + 1];
    const b = rgba[base + 2];
    gray[i] = Math.round(LUMA_R * r + LUMA_G * g + LUMA_B * b);
  }
  return gray;
}

// Variance of the 3x3 Laplacian kernel [[0,1,0],[1,-4,1],[0,1,0]] applied to
// interior pixels. Higher variance = more high-frequency detail = sharper.
// Empirical threshold for "blurry" is typically ~100; calibrate per device.
export function laplacianVariance(
  gray: Uint8Array,
  width: number,
  height: number
): number {
  if (width < MIN_DIMENSION || height < MIN_DIMENSION) {
    throw new Error(
      `laplacianVariance: width/height must be >= ${MIN_DIMENSION}, got ${width}x${height}`
    );
  }
  if (gray.length !== width * height) {
    throw new Error(
      `laplacianVariance: gray length ${gray.length} != width*height ${width * height}`
    );
  }

  const interiorCount = (width - 2) * (height - 2);
  let sum = 0;
  let sumSq = 0;

  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = rowOffset + x;
      const l =
        gray[i - width] +
        gray[i - 1] +
        gray[i + 1] +
        gray[i + width] -
        4 * gray[i];
      sum += l;
      sumSq += l * l;
    }
  }

  const mean = sum / interiorCount;
  return sumSq / interiorCount - mean * mean;
}
