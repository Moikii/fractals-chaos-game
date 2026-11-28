import type { PointSystem } from '../core/system';
import type { View } from './view';

/**
 * `dots`:    every pixel that was hit at least once gets the full colour (the classic look).
 * `density`: brightness grows with log(hits), revealing the attractor's structure.
 */
export type RenderStyle = 'dots' | 'density';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Hit counter per pixel. */
export class DensityBuffer {
  readonly counts: Uint32Array;
  max = 0;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.counts = new Uint32Array(width * height);
  }

  clear(): void {
    this.counts.fill(0);
    this.max = 0;
  }
}

/** Advance `system` by `n` steps and record every point that lands on screen. */
export function accumulate(system: PointSystem, view: View, buffer: DensityBuffer, n: number): void {
  const { width, height, counts } = buffer;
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
  }

  buffer.max = max;
}

export interface ToneMap {
  style: RenderStyle;
  /** Packed colour for pixels without hits. */
  background: number;
  /** Packed colour for every hit pixel in 'dots' style. */
  dot: number;
  /** Density → packed colour lookup table (see palette.ts), used in 'density' style. */
  ramp: Uint32Array;
  /** Exponent applied to the normalised log density; < 1 brightens faint areas. */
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
