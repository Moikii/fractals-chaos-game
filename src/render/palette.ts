import type { Rgb } from './density';

export type PaletteId = 'solid' | 'inferno' | 'magma' | 'viridis' | 'fire' | 'ocean' | 'ice' | 'spectral';

export interface Palette {
  id: PaletteId;
  name: string;
  /** Evenly spaced gradient stops from low to high density. Empty for 'solid' (uses the colour picker). */
  stops: readonly string[];
}

// inferno / magma / viridis are sampled from matplotlib's perceptually uniform colour maps (CC0).
export const PALETTES: readonly Palette[] = [
  { id: 'solid', name: 'Single colour', stops: [] },
  { id: 'inferno', name: 'Inferno', stops: ['#000004', '#320a5e', '#781c6d', '#bc3754', '#ed6925', '#fbb61a', '#fcffa4'] },
  { id: 'magma', name: 'Magma', stops: ['#000004', '#2c115f', '#721f81', '#b73779', '#f1605d', '#feb078', '#fcfdbf'] },
  { id: 'viridis', name: 'Viridis', stops: ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725'] },
  { id: 'fire', name: 'Fire', stops: ['#3b0000', '#8b0000', '#d62800', '#ff8c00', '#ffd700', '#ffffe0'] },
  { id: 'ocean', name: 'Ocean', stops: ['#03045e', '#0077b6', '#00b4d8', '#90e0ef', '#ffffff'] },
  { id: 'ice', name: 'Ice', stops: ['#1b2a4a', '#2f5f98', '#5fa8e0', '#b4dcf7', '#ffffff'] },
  {
    id: 'spectral',
    name: 'Spectral',
    stops: ['#5e4fa2', '#3288bd', '#66c2a5', '#abdda4', '#e6f598', '#fee08b', '#fdae61', '#f46d43', '#d53e4f'],
  },
];

export const PALETTE_IDS: readonly PaletteId[] = PALETTES.map((p) => p.id);

export function getPalette(id: string): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0]!;
}

export const RAMP_SIZE = 256;

export function parseHexColor(hex: string): Rgb {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) throw new Error(`Invalid colour: ${hex}`);
  return { r: parseInt(m[1]!, 16), g: parseInt(m[2]!, 16), b: parseInt(m[3]!, 16) };
}

/** Pack an opaque colour into a little-endian RGBA Uint32 (as ImageData stores it). */
export function packRgb({ r, g, b }: Rgb): number {
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}

/** Sample a piecewise-linear gradient at t in [0, 1]. */
export function sampleGradient(stops: readonly Rgb[], t: number): Rgb {
  if (stops.length === 1) return stops[0]!;
  const x = Math.min(Math.max(t, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2);
  return mix(stops[i]!, stops[i + 1]!, x - i);
}

/**
 * Lookup table from normalised density (0..1, quantised to RAMP_SIZE steps) to packed colour.
 *
 * - 'solid' blends linearly from the background to `color`.
 * - Gradients fade in from the background over the lowest quarter of the range, so faint
 *   regions blend into any background colour instead of showing the gradient's first stop.
 */
export function buildRamp(paletteId: PaletteId, color: string, background: string): Uint32Array {
  const bg = parseHexColor(background);
  const palette = getPalette(paletteId);
  const stops = palette.stops.length > 0 ? palette.stops.map(parseHexColor) : [bg, parseHexColor(color)];
  const solid = palette.stops.length === 0;

  const ramp = new Uint32Array(RAMP_SIZE);
  for (let i = 0; i < RAMP_SIZE; i++) {
    const t = i / (RAMP_SIZE - 1);
    const c = sampleGradient(stops, t);
    ramp[i] = packRgb(solid ? c : mix(bg, c, Math.min(1, t * 4)));
  }
  return ramp;
}

/** CSS gradient for previewing a palette in the UI. */
export function paletteCss(paletteId: PaletteId, color: string, background: string): string {
  const stops = getPalette(paletteId).stops;
  return `linear-gradient(to right, ${(stops.length > 0 ? stops : [background, color]).join(', ')})`;
}
