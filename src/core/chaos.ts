import type { Vec2 } from './geometry';
import type { Rng } from './rng';
import type { PointSystem } from './system';

/**
 * Restriction on which vertex may be chosen next, relative to the previous one.
 * - `any`:         classic chaos game
 * - `no-repeat`:   the same vertex may not be chosen twice in a row
 * - `no-neighbor`: a vertex adjacent (in polygon order) to the previous one may not be chosen
 */
export type VertexRule = 'any' | 'no-repeat' | 'no-neighbor';

export interface ChaosConfig {
  vertices: readonly Vec2[];
  /** Fraction of the distance travelled towards the chosen vertex, in (0, 1]. */
  ratio: number;
  rule: VertexRule;
}

/**
 * The chaos game: repeatedly jump a fixed fraction of the way from the current
 * point towards a randomly chosen vertex.
 */
export class ChaosGame implements PointSystem {
  x: number;
  y: number;

  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  private readonly ratio: number;
  private readonly rule: VertexRule;
  private readonly rng: Rng;
  private last = -1;

  constructor(config: ChaosConfig, rng: Rng, start?: Vec2) {
    const n = config.vertices.length;
    if (n < 2) throw new Error('ChaosGame needs at least 2 vertices');
    if (!(config.ratio > 0 && config.ratio <= 1)) {
      throw new Error(`ratio must be in (0, 1], got ${config.ratio}`);
    }

    this.vx = Float64Array.from(config.vertices, (v) => v.x);
    this.vy = Float64Array.from(config.vertices, (v) => v.y);
    this.ratio = config.ratio;
    this.rule = config.rule;
    this.rng = rng;

    if (start) {
      this.x = start.x;
      this.y = start.y;
    } else {
      // Random convex combination of the vertices, so the start lies inside their hull.
      let wSum = 0;
      let x = 0;
      let y = 0;
      for (const v of config.vertices) {
        const w = rng() + 1e-9;
        wSum += w;
        x += w * v.x;
        y += w * v.y;
      }
      this.x = x / wSum;
      this.y = y / wSum;
    }
  }

  /** Index of the vertex chosen in the last step, or -1 before the first step. */
  get lastVertex(): number {
    return this.last;
  }

  step(): void {
    const i = this.pickVertex();
    this.x += (this.vx[i]! - this.x) * this.ratio;
    this.y += (this.vy[i]! - this.y) * this.ratio;
    this.last = i;
  }

  private pickVertex(): number {
    const n = this.vx.length;
    // Rejection sampling. Every rule always leaves at least one allowed vertex
    // (the previous one itself is never excluded by `no-neighbor`), so this terminates.
    for (;;) {
      const i = Math.floor(this.rng() * n);
      if (this.isAllowed(i, n)) return i;
    }
  }

  private isAllowed(i: number, n: number): boolean {
    const last = this.last;
    if (last < 0) return true;
    switch (this.rule) {
      case 'any':
        return true;
      case 'no-repeat':
        return i !== last;
      case 'no-neighbor': {
        const d = (i - last + n) % n;
        return d !== 1 && d !== n - 1;
      }
    }
  }
}
