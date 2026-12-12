import type { PointSystem } from '../core/system';
import type { ColorMode } from './color-mode';
import type { View } from './view';

/**
 * `dots`:    every pixel that was hit at least once gets the full color (the classic look).
 * `density`: brightness grows with log(hits), revealing the attractor's structure.
 */
export type RenderStyle = 'dots' | 'density';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/**
 * Hit counter per pixel, plus (only when vertex coloring is enabled) the average
 * color of the hits per pixel, stored interleaved as r, g, b.
 */
export class DensityBuffer {
  readonly counts: Uint32Array;
  /** Running average color per pixel (3 floats each); null until enableColors(). */
  colors: Float32Array | null = null;
  max = 0;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.counts = new Uint32Array(width * height);
  }

  /** Allocate the color averages. Costs 12 bytes per pixel, so it is only done in vertex mode. */
  enableColors(): void {
    this.colors ??= new Float32Array(this.counts.length * 3);
  }

  clear(): void {
    this.counts.fill(0);
    this.colors?.fill(0);
    this.max = 0;
  }
}

/** Vertex colors as a flat r, g, b table, so the hot loop can index it without objects. */
export function colorTable(colors: readonly Rgb[]): Float32Array {
  const table = new Float32Array(colors.length * 3);
  colors.forEach((c, i) => table.set([c.r, c.g, c.b], i * 3));
  return table;
}

/**
 * Advance `system` by `n` steps and record every point that lands on screen.
 *
 * With an `indexColors` table (see colorTable) and an enabled color buffer, each hit
 * also folds the color of `system.index` into the pixel's running average. The system
 * must have stepped at least once before (index >= 0); the engine's warmup ensures that.
 */
export function accumulate(
  system: PointSystem,
  view: View,
  buffer: DensityBuffer,
  n: number,
  indexColors: Float32Array | null = null,
): void {
  const { width, height, counts } = buffer;
  const avg = indexColors ? buffer.colors : null;
  // Inline the view transform: screen = world * scale + offset.
  const s = view.scale;
  const ox = view.width / 2 - view.cx * s;
  const oy = view.height / 2 + view.cy * s;
  let max = buffer.max;

  for (let i = 0; i < n; i++) {
    system.step();
    const px = Math.floor(system.x * s + ox);
    const py = Math.floor(oy - system.y * s);
    // Written as a negated range check so NaN (from diverging maps) is rejected too.
    if (!(px >= 0 && py >= 0 && px < width && py < height)) continue;
    const idx = py * width + px;
    const c = counts[idx]! + 1;
    counts[idx] = c;
    if (c > max) max = c;

    if (avg) {
      // Running mean: avg += (new - avg) / count. Unlike a plain sum it cannot lose
      // precision or overflow, however many hits a pixel gets.
      const k = system.index * 3;
      const o = idx * 3;
      const w = 1 / c;
      avg[o] = avg[o]! + (indexColors![k]! - avg[o]!) * w;
      avg[o + 1] = avg[o + 1]! + (indexColors![k + 1]! - avg[o + 1]!) * w;
      avg[o + 2] = avg[o + 2]! + (indexColors![k + 2]! - avg[o + 2]!) * w;
    }
  }

  buffer.max = max;
}

export interface ToneMap {
  style: RenderStyle;
  /** 'vertex' uses the buffer's average colors (if enabled) instead of `dot` / `ramp`. */
  colorMode: ColorMode;
  /** Packed color for pixels without hits. */
  background: number;
  /** The same background as RGB, for blending average colors into it. */
  backgroundRgb: Rgb;
  /** Packed color for every hit pixel in 'dots' style. */
  dot: number;
  /** Density → packed color lookup table (see palette.ts), used in 'density' style. */
  ramp: Uint32Array;
  /** Exponent applied to the normalized log density; < 1 brightens faint areas. */
  gamma: number;
}

/** Convert hit counts into pixels. */
export function renderToImage(buffer: DensityBuffer, image: ImageData, tone: ToneMap): void {
  const out = new Uint32Array(image.data.buffer, image.data.byteOffset, image.data.byteLength >> 2);
  const counts = buffer.counts;
  const bg = tone.background;

  if (buffer.max === 0) {
    out.fill(bg);
    return;
  }

  if (tone.colorMode === 'vertex' && buffer.colors) {
    renderVertexColors(buffer, buffer.colors, out, tone);
    return;
  }

  if (tone.style === 'dots') {
    const dot = tone.dot;
    for (let i = 0; i < counts.length; i++) out[i] = counts[i] ? dot : bg;
    return;
  }

  const ramp = tone.ramp;
  const top = ramp.length - 1;
  const invLogMax = 1 / Math.log1p(buffer.max);
  const gamma = tone.gamma;

  for (let i = 0; i < counts.length; i++) {
    const c = counts[i]!;
    out[i] = c === 0 ? bg : ramp[(Math.pow(Math.log1p(c) * invLogMax, gamma) * top + 0.5) | 0]!;
  }
}

/**
 * Vertex color mode: every hit pixel shows the average color of the vertices that
 * produced its points. In 'dots' style at full strength; in 'density' style blended
 * from the background by the same log-density brightness the palettes use.
 */
function renderVertexColors(buffer: DensityBuffer, avg: Float32Array, out: Uint32Array, tone: ToneMap): void {
  const counts = buffer.counts;
  const bg = tone.background;
  const { r: bgR, g: bgG, b: bgB } = tone.backgroundRgb;
  const dots = tone.style === 'dots';
  const invLogMax = 1 / Math.log1p(buffer.max);
  const gamma = tone.gamma;

  for (let i = 0; i < counts.length; i++) {
    const c = counts[i]!;
    if (c === 0) {
      out[i] = bg;
      continue;
    }
    const t = dots ? 1 : Math.pow(Math.log1p(c) * invLogMax, gamma);
    const o = i * 3;
    const r = (bgR + (avg[o]! - bgR) * t + 0.5) | 0;
    const g = (bgG + (avg[o + 1]! - bgG) * t + 0.5) | 0;
    const b = (bgB + (avg[o + 2]! - bgB) * t + 0.5) | 0;
    // Same packing as packRgb (little-endian RGBA), inlined for speed.
    out[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
}
