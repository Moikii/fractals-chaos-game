import { describe, expect, it } from 'vitest';
import { BARNSLEY_FERN, Ifs, estimateBounds } from '../src/core/ifs';
import { mulberry32 } from '../src/core/rng';
import { sequenceRng } from './helpers';

describe('Ifs', () => {
  it('rejects empty or invalid probability sets', () => {
    const rng = mulberry32(1);
    expect(() => new Ifs({ maps: [] }, rng)).toThrow();
    expect(() => new Ifs({ maps: [{ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, p: 0 }] }, rng)).toThrow();
    expect(() => new Ifs({ maps: [{ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, p: -1 }] }, rng)).toThrow();
  });

  it('selects maps according to their probabilities', () => {
    const ifs = new Ifs(BARNSLEY_FERN, mulberry32(1));
    // Cumulative: 0.01, 0.86, 0.93, 1.0
    expect(ifs.mapIndexFor(0)).toBe(0);
    expect(ifs.mapIndexFor(0.005)).toBe(0);
    expect(ifs.mapIndexFor(0.01)).toBe(1);
    expect(ifs.mapIndexFor(0.85)).toBe(1);
    expect(ifs.mapIndexFor(0.9)).toBe(2);
    expect(ifs.mapIndexFor(0.95)).toBe(3);
    expect(ifs.mapIndexFor(0.999999)).toBe(3);
  });

  it('reports the index of the map used in the last step', () => {
    const ifs = new Ifs(BARNSLEY_FERN, sequenceRng([0.999999, 0.2]));
    expect(ifs.index).toBe(-1);   // before any step

    ifs.step();
    expect(ifs.index).toBe(3);   // map picked by the first value

    ifs.step();
    expect(ifs.index).toBe(1);   // map picked by the second value
  });

  it('normalizes probabilities that do not sum to 1', () => {
    const map = { a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0 };
    const ifs = new Ifs({ maps: [{ ...map, p: 1 }, { ...map, p: 3 }] }, mulberry32(1));
    expect(ifs.mapIndexFor(0.2)).toBe(0);
    expect(ifs.mapIndexFor(0.3)).toBe(1);
  });

  it('applies the affine map x\' = ax + by + e, y\' = cx + dy + f', () => {
    const ifs = new Ifs({ maps: [{ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, p: 1 }] }, sequenceRng([0.5]));
    ifs.x = 1;
    ifs.y = 1;
    ifs.step();
    expect(ifs.x).toBe(8);
    expect(ifs.y).toBe(13);
  });

  it('draws the Barnsley fern inside its well-known bounding box', () => {
    const b = estimateBounds(new Ifs(BARNSLEY_FERN, mulberry32(42)), 200_000);
    expect(b.minX).toBeGreaterThan(-2.2);
    expect(b.maxX).toBeLessThan(2.7);
    expect(b.minY).toBeGreaterThanOrEqual(0);
    expect(b.maxY).toBeLessThan(10);
    // ...and actually fills most of it
    expect(b.maxX - b.minX).toBeGreaterThan(4);
    expect(b.maxY).toBeGreaterThan(9.5);
  });
});
