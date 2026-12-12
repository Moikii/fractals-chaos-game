import type { VertexRule } from '../core/chaos';
import type { Vec2 } from '../core/geometry';
import type { AffineMap } from '../core/ifs';
import { getIfsPreset, type IfsPresetId } from '../core/ifs-presets';
import type { RenderStyle } from '../render/density';
import type { ColorMode } from '../render/color-mode';
import type { PaletteId } from '../render/palette';

export type Shape = 'triangle' | 'square' | 'pentagon' | 'hexagon' | 'random' | 'custom' | 'ifs';

export const SHAPES: readonly Shape[] = ['triangle', 'square', 'pentagon', 'hexagon', 'random', 'custom', 'ifs'];
export const VERTEX_RULES: readonly VertexRule[] = ['any', 'no-repeat', 'no-neighbor'];
export const RENDER_STYLES: readonly RenderStyle[] = ['density', 'dots'];
export const COLOR_MODES: readonly ColorMode[] = ['palette', 'vertex'];

export const LIMITS = {
  points: { min: 1_000, max: 100_000_000 },
  randomCount: { min: 2, max: 12 },
  ratio: { min: 0.01, max: 1 },
  gamma: { min: 0.2, max: 1.5 },
  speed: { min: 0, max: 100 },
  customVertices: 32,
  ifsMaps: 12,
} as const;

export interface Settings {
  shape: Shape;
  randomCount: number;
  randomSeed: number;
  customVertices: Vec2[];
  /** Which IFS preset is selected, or 'custom' once the maps have been edited. */
  ifsPreset: IfsPresetId | 'custom';
  ifsMaps: AffineMap[];
  ratio: number;
  rule: VertexRule;
  totalPoints: number;
  animate: boolean;
  /** Slider position 0..100, mapped exponentially to points per frame. */
  speed: number;
  style: RenderStyle;
  colorMode: ColorMode;
  palette: PaletteId;
  gamma: number;
  color: string;
  background: string;
  showVertices: boolean;
}

export function cloneMaps(maps: readonly AffineMap[]): AffineMap[] {
  return maps.map((m) => ({ ...m }));
}

export function defaultSettings(): Settings {
  return {
    shape: 'triangle',
    randomCount: 5,
    randomSeed: 1,
    customVertices: [],
    ifsPreset: 'fern',
    ifsMaps: cloneMaps(getIfsPreset('fern')!.maps),
    ratio: 0.5,
    rule: 'any',
    totalPoints: 2_000_000,
    animate: false,
    speed: 40,
    style: 'density',
    colorMode: 'palette',
    palette: 'solid',
    gamma: 0.6,
    color: '#ffb347',
    background: '#0b0d12',
    showVertices: true,
  };
}

/** Points iterated per animation frame for a speed slider position (0 → 10, 100 → 100 000). */
export function pointsPerFrame(speed: number): number {
  return Math.round(10 ** (1 + speed / 25));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
