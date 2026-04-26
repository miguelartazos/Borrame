import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { MascotAnimation, type MascotVariant } from './MascotAnimation';

const VARIANTS: ReadonlyArray<MascotVariant> = ['idle', 'happy', 'celebrate', 'empty'];
const DESIGN_SIZE = 200;

interface ScaleTransform {
  scale?: number;
}

function findScale(style: unknown): number | undefined {
  const flat = StyleSheet.flatten(style as never) as { transform?: ScaleTransform[] } | undefined;
  if (!flat?.transform) return undefined;
  for (const t of flat.transform) {
    if (typeof t.scale === 'number') return t.scale;
  }
  return undefined;
}

describe('MascotAnimation', () => {
  describe('variant rendering', () => {
    it.each(VARIANTS)('renders without crashing for variant=%s', (variant) => {
      const { toJSON } = render(<MascotAnimation variant={variant} />);
      expect(toJSON()).toBeTruthy();
    });

    it('defaults to idle variant when no prop is supplied', () => {
      // Backwards-compatible default: existing callers (LoadingScreen) don't
      // pass a variant and must keep working.
      const { toJSON } = render(<MascotAnimation />);
      expect(toJSON()).toBeTruthy();
    });
  });

  describe('size scaling (regression for invisible-mascot bug)', () => {
    // The mascot's broom/dust/sparkles are absolutely positioned with hard-
    // coded coordinates from a 200x200 design canvas. The fix wraps them in a
    // canvas View with `transform: scale(size / 200)` so they remain visible
    // and correctly aligned at any size. These tests verify the wrapper has
    // the expected dimensions and scale.

    it('outer view matches the requested size (default 200)', () => {
      const { getByTestId } = render(<MascotAnimation />);
      const outer = getByTestId('mascot.outer');
      const flat = StyleSheet.flatten(outer.props.style) as { width: number; height: number };
      expect(flat.width).toBe(DESIGN_SIZE);
      expect(flat.height).toBe(DESIGN_SIZE);
    });

    it.each([
      [64, 64 / DESIGN_SIZE],
      [120, 120 / DESIGN_SIZE],
      [200, 1],
      [256, 256 / DESIGN_SIZE],
    ])('canvas applies scale=%p / %p for size=%p', (size, expectedScale) => {
      const { getByTestId } = render(<MascotAnimation size={size} />);
      const outer = getByTestId('mascot.outer');
      const outerFlat = StyleSheet.flatten(outer.props.style) as {
        width: number;
        height: number;
      };
      expect(outerFlat.width).toBe(size);
      expect(outerFlat.height).toBe(size);

      const canvas = getByTestId('mascot.canvas');
      const canvasFlat = StyleSheet.flatten(canvas.props.style) as {
        width: number;
        height: number;
      };
      // Canvas always renders at the design size — only the transform scales it.
      expect(canvasFlat.width).toBe(DESIGN_SIZE);
      expect(canvasFlat.height).toBe(DESIGN_SIZE);

      const scale = findScale(canvas.props.style);
      expect(scale).toBeCloseTo(expectedScale, 5);
    });

    it('default size (200) renders the canvas at 1:1 (no visual change vs. legacy)', () => {
      const { getByTestId } = render(<MascotAnimation />);
      const canvas = getByTestId('mascot.canvas');
      expect(findScale(canvas.props.style)).toBe(1);
    });
  });

  describe('variant transitions', () => {
    it('does not crash when variant changes between renders', () => {
      const { rerender, toJSON } = render(<MascotAnimation variant="idle" />);
      expect(toJSON()).toBeTruthy();
      rerender(<MascotAnimation variant="happy" />);
      expect(toJSON()).toBeTruthy();
      rerender(<MascotAnimation variant="celebrate" />);
      expect(toJSON()).toBeTruthy();
      rerender(<MascotAnimation variant="empty" />);
      expect(toJSON()).toBeTruthy();
    });
  });
});
