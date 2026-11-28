import { describe, expect, it } from 'vitest';
import { ChaosGame } from '../src/core/chaos';
import type { Vec2 } from '../src/core/geometry';
import { regularPolygon } from '../src/core/presets';
import { mulberry32 } from '../src/core/rng';
import { sequenceRng } from './helpers';

const triangle: Vec2[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0.5, y: 1 },
];

describe('ChaosGame', () => {
  it('rejects fewer than 2 vertices and invalid ratios', () => {
    const rng = mulberry32(1);
    expect(() => new ChaosGame({ vertices: [{ x: 0, y: 0 }], ratio: 0.5, rule: 'any' }, rng)).toThrow();
    expect(() => new ChaosGame({ vertices: triangle, ratio: 0, rule: 'any' }, rng)).toThrow();
    expect(() => new ChaosGame({ vertices: triangle, ratio: 1.5, rule: 'any' }, rng)).toThrow();
    expect(() => new ChaosGame({ vertices: triangle, ratio: NaN, rule: 'any' }, rng)).toThrow();
  });

  it('moves the given fraction of the way towards the chosen vertex', () => {
    // rng 0.4 → vertex index floor(0.4 * 3) = 1, i.e. (1, 0)
    const game = new ChaosGame({ vertices: triangle, ratio: 0.75, rule: 'any' }, sequenceRng([0.4]), { x: 0, y: 1 });
    game.step();
    expect(game.lastVertex).toBe(1);
    expect(game.x).toBeCloseTo(0.75);
    expect(game.y).toBeCloseTo(0.25);
  });

  it('never leaves the convex hull of the vertices', () => {
    const game = new ChaosGame({ vertices: triangle, ratio: 0.5, rule: 'any' }, mulberry32(9));
    for (let i = 0; i < 10_000; i++) {
      game.step();
      expect(game.y).toBeGreaterThanOrEqual(-1e-12);
      // Left and right edges: y <= 2x and y <= 2(1 - x)
      expect(game.y).toBeLessThanOrEqual(2 * game.x + 1e-12);
      expect(game.y).toBeLessThanOrEqual(2 * (1 - game.x) + 1e-12);
    }
  });

  it('produces the Sierpinski triangle: nothing lands in the central hole', () => {
    // With ratio 1/2 every new point lies in one of the three corner sub-triangles,
    // so the open middle triangle (spanned by the edge midpoints) is never hit.
    const game = new ChaosGame({ vertices: triangle, ratio: 0.5, rule: 'any' }, mulberry32(123));
    const eps = 1e-9; // tolerance for floating-point error on the boundary
    const insideMiddle = (x: number, y: number) => y < 0.5 - eps && y > 2 * x - 1 + eps && y > 1 - 2 * x + eps;
    for (let i = 0; i < 50_000; i++) {
      game.step();
      expect(insideMiddle(game.x, game.y)).toBe(false);
    }
  });

  it('uses every vertex for the "any" rule', () => {
    const game = new ChaosGame({ vertices: regularPolygon(5), ratio: 0.5, rule: 'any' }, mulberry32(5));
    const seen = new Set<number>();
    for (let i = 0; i < 1_000; i++) {
      game.step();
      seen.add(game.lastVertex);
    }
    expect(seen.size).toBe(5);
  });

  it('never repeats a vertex with the "no-repeat" rule', () => {
    const game = new ChaosGame({ vertices: regularPolygon(4), ratio: 0.5, rule: 'no-repeat' }, mulberry32(11));
    let prev = -1;
    for (let i = 0; i < 10_000; i++) {
      game.step();
      expect(game.lastVertex).not.toBe(prev);
      prev = game.lastVertex;
    }
  });

  it('never picks a neighbour of the previous vertex with the "no-neighbor" rule', () => {
    const n = 5;
    const game = new ChaosGame({ vertices: regularPolygon(n), ratio: 0.5, rule: 'no-neighbor' }, mulberry32(13));
    game.step();
    let prev = game.lastVertex;
    for (let i = 0; i < 10_000; i++) {
      game.step();
      const d = (game.lastVertex - prev + n) % n;
      expect(d === 1 || d === n - 1).toBe(false);
      prev = game.lastVertex;
    }
  });

  it('is reproducible with the same seed', () => {
    const make = () => new ChaosGame({ vertices: triangle, ratio: 0.5, rule: 'any' }, mulberry32(99));
    const a = make();
    const b = make();
    for (let i = 0; i < 1_000; i++) {
      a.step();
      b.step();
    }
    expect(a.x).toBe(b.x);
    expect(a.y).toBe(b.y);
  });
});
