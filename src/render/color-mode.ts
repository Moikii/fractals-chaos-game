import type { Rgb } from './density';
import { getPalette, parseHexColor, sampleGradient, type PaletteId } from './palette';

/**
 * How hit pixels get their color:
 * `palette`: by density, through the palette ramp (see palette.ts).
 * `vertex`:  by the vertex (chaos game) or map (IFS) that produced the point, averaged per pixel.
 */
export type ColorMode = 'palette' | 'vertex';

/**
 * Gradient palettes are sampled from MIN_T to 1 only: several start near black
 * (inferno, magma), which would make a vertex invisible on a dark background.
 */
const MIN_T = 0.25;

/** Saturation and lightness of the hue wheel used for the single-color palette. */
const WHEEL_SATURATION = 0.85;
const WHEEL_LIGHTNESS = 0.6;

/**
 * One color per vertex / IFS map, for the 'vertex' color mode.
 *
 * Gradient palettes: n samples at the centers of n equal slices of [MIN_T, 1].
 * Single color ('solid'): n hues evenly spaced around the color wheel, starting
 * at the hue of the picked color, so vertex 0 keeps (roughly) the user's color.
 */
export function vertexColors(paletteId: PaletteId, color: string, n: number): Rgb[] {
  const stops = getPalette(paletteId).stops.map(parseHexColor);
  const colors: Rgb[] = [];

  if (stops.length === 0) {
    const startHue = hueOf(parseHexColor(color));
    for (let i = 0; i < n; i++) {
      colors.push(hslToRgb(startHue + (i * 360) / n, WHEEL_SATURATION, WHEEL_LIGHTNESS));
    }
    return colors;
  }

  for (let i = 0; i < n; i++) {
    const t = MIN_T + (1 - MIN_T) * ((i + 0.5) / n);
    colors.push(sampleGradient(stops, t));
  }
  return colors;
}

/** Hue of an RGB color in degrees [0, 360); 0 for grays. */
export function hueOf({ r, g, b }: Rgb): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** HSL (hue in degrees, any value; saturation and lightness in 0..1) to 8-bit RGB. */
export function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const channel = (offset: number): number => {
    const k = (offset + hue / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return { r: channel(0), g: channel(8), b: channel(4) };
}

/** CSS gradient with one hard-edged band per color, for the palette preview in vertex mode. */
export function swatchesCss(colors: readonly Rgb[]): string {
  const n = colors.length;
  const bands = colors.map(
    ({ r, g, b }, i) => `rgb(${r} ${g} ${b}) ${((i / n) * 100).toFixed(2)}% ${(((i + 1) / n) * 100).toFixed(2)}%`,
  );
  return `linear-gradient(to right, ${bands.join(', ')})`;
}
