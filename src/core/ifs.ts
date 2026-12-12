import type { Bounds } from './geometry';
import type { Rng } from './rng';
import type { PointSystem } from './system';

/**
 * Affine map  x' = a·x + b·y + e,  y' = c·x + d·y + f,
 * chosen with relative probability p.
 */
export interface AffineMap {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  p: number;
}

export interface IfsConfig {
  maps: readonly AffineMap[];
}

/** Iterated function system rendered with the random-iteration algorithm. */
export class Ifs implements PointSystem {
  x = 0;
  y = 0;
  index = -1;

  private readonly maps: readonly AffineMap[];
  /** Cumulative, normalized probabilities; the last entry is exactly 1. */
  private readonly cumulative: Float64Array;
  private readonly rng: Rng;

  constructor(config: IfsConfig, rng: Rng) {
    if (config.maps.length === 0) throw new Error('IFS needs at least one map');
    const total = config.maps.reduce((sum, m) => sum + m.p, 0);
    if (!(total > 0) || config.maps.some((m) => m.p < 0)) {
      throw new Error('IFS probabilities must be non-negative with a positive sum');
    }

    this.maps = config.maps;
    this.rng = rng;
    this.cumulative = new Float64Array(config.maps.length);
    let acc = 0;
    config.maps.forEach((m, i) => {
      acc += m.p / total;
      this.cumulative[i] = acc;
    });
    this.cumulative[this.cumulative.length - 1] = 1;
  }

  /** Index of the map chosen for random value r in [0, 1). */
  mapIndexFor(r: number): number {
    const cum = this.cumulative;
    let i = 0;
    while (r >= cum[i]!) i++;
    return i;
  }

  step(): void {
    this.index = this.mapIndexFor(this.rng());
    const m = this.maps[this.index]!;
    const x = this.x;
    const y = this.y;
    this.x = m.a * x + m.b * y + m.e;
    this.y = m.c * x + m.d * y + m.f;
  }
}

/** Barnsley's fern, with the classic coefficients. */
export const BARNSLEY_FERN: IfsConfig = {
  maps: [
    { a: 0, b: 0, c: 0, d: 0.16, e: 0, f: 0, p: 0.01 }, // stem
    { a: 0.85, b: 0.04, c: -0.04, d: 0.85, e: 0, f: 1.6, p: 0.85 }, // successive leaflets
    { a: 0.2, b: -0.26, c: 0.23, d: 0.22, e: 0, f: 1.6, p: 0.07 }, // largest left leaflet
    { a: -0.15, b: 0.28, c: 0.26, d: 0.24, e: 0, f: 0.44, p: 0.07 }, // largest right leaflet
  ],
};

/** Estimate the attractor's bounding box by sampling it. */
export function estimateBounds(system: PointSystem, samples = 20_000, warmup = 100): Bounds {
  for (let i = 0; i < warmup; i++) system.step();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < samples; i++) {
    system.step();
    const { x, y } = system;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}
