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

/** Pack an opaque colour into a little-endian RGBA Uint32 (as ImageData stores it). */
export function packRgb({ r, g, b }: Rgb): number {
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function parseHexColor(hex: string): Rgb {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) throw new Error(`Invalid colour: ${hex}`);
  return { r: parseInt(m[1]!, 16), g: parseInt(m[2]!, 16), b: parseInt(m[3]!, 16) };
}

export interface ToneMapOptions {
  style: RenderStyle;
  foreground: Rgb;
  background: Rgb;
  /** Exponent applied to the normalised log density; < 1 brightens faint areas. */
  gamma: number;
}

/** Convert hit counts into pixels. */
export function renderToImage(buffer: DensityBuffer, image: ImageData, opts: ToneMapOptions): void {
  const out = new Uint32Array(image.data.buffer, image.data.byteOffset, image.data.byteLength >> 2);
  const counts = buffer.counts;
  const bg = packRgb(opts.background);
  const fg = packRgb(opts.foreground);

  if (buffer.max === 0) {
    out.fill(bg);
    return;
  }

  if (opts.style === 'dots') {
    for (let i = 0; i < counts.length; i++) out[i] = counts[i] ? fg : bg;
    return;
  }

  const { r: br, g: bgG, b: bb } = opts.background;
  const dr = opts.foreground.r - br;
  const dg = opts.foreground.g - bgG;
  const db = opts.foreground.b - bb;
  const invLogMax = 1 / Math.log1p(buffer.max);
  const gamma = opts.gamma;

  for (let i = 0; i < counts.length; i++) {
    const c = counts[i]!;
    if (c === 0) {
      out[i] = bg;
      continue;
    }
    const t = Math.pow(Math.log1p(c) * invLogMax, gamma);
    const r = (br + dr * t) | 0;
    const g = (bgG + dg * t) | 0;
    const b = (bb + db * t) | 0;
    out[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
}
