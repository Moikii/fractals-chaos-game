import { describe, expect, it } from 'vitest';
import { hslToRgb, hueOf, vertexColors } from '../src/render/color-mode';
import type { Rgb } from '../src/render/density';
import { PALETTE_IDS } from '../src/render/palette';

const key = ({ r, g, b }: Rgb) => `${r},${g},${b}`;
const brightness = ({ r, g, b }: Rgb) => r + g + b;

describe('hslToRgb / hueOf', () => {
  it('converts the primary hues', () => {
    expect(hslToRgb(0, 1, 0.5)).toEqual({ r: 255, g: 0, b: 0 });
    expect(hslToRgb(120, 1, 0.5)).toEqual({ r: 0, g: 255, b: 0 });
    expect(hslToRgb(240, 1, 0.5)).toEqual({ r: 0, g: 0, b: 255 });
    expect(hslToRgb(360 + 120, 1, 0.5)).toEqual({ r: 0, g: 255, b: 0 }); // wraps around
  });

  it('finds the hue of a color', () => {
    expect(hueOf({ r: 255, g: 0, b: 0 })).toBe(0);
    expect(hueOf({ r: 0, g: 0, b: 255 })).toBe(240);
    expect(hueOf({ r: 255, g: 0, b: 255 })).toBe(300);
    expect(hueOf({ r: 128, g: 128, b: 128 })).toBe(0); // gray
  });
});

describe('vertexColors', () => {
  it('returns one valid color per vertex for every palette', () => {
    for (const id of PALETTE_IDS) {
      for (const n of [1, 2, 3, 5, 12]) {
        const colors = vertexColors(id, '#ffb347', n);
        expect(colors).toHaveLength(n);
        for (const c of colors) {
          for (const v of [c.r, c.g, c.b]) {
            expect(Number.isInteger(v) && v >= 0 && v <= 255).toBe(true);
          }
        }
      }
    }
  });

  it('gives every vertex a different color', () => {
    for (const id of PALETTE_IDS) {
      const colors = vertexColors(id, '#ffb347', 6);
      expect(new Set(colors.map(key)).size).toBe(6);
    }
  });

  it('single color: spreads hues around the wheel, starting at the picked color', () => {
    const colors = vertexColors('solid', '#ff0000', 3);
    expect(colors.map(hueOf).map(Math.round)).toEqual([0, 120, 240]);
  });

  it('skips the near-black start of dark gradients', () => {
    for (const id of ['inferno', 'magma'] as const) {
      const [first] = vertexColors(id, '#ffffff', 12);
      expect(brightness(first!)).toBeGreaterThan(100);
    }
  });
});
