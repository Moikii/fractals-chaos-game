import { describe, expect, it } from 'vitest';
import { randomVertices, regularPolygon } from '../src/core/presets';
import { mulberry32 } from '../src/core/rng';

describe('regularPolygon', () => {
  it('places n vertices on a circle of the given radius', () => {
    const pts = regularPolygon(6, 2);
    expect(pts).toHaveLength(6);
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeCloseTo(2);
  });

  it('puts the first vertex at the top by default', () => {
    const [top] = regularPolygon(3);
    expect(top!.x).toBeCloseTo(0);
    expect(top!.y).toBeCloseTo(1);
  });

  it('has equal side lengths', () => {
    const pts = regularPolygon(5);
    const side = (i: number) => {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    for (let i = 1; i < pts.length; i++) expect(side(i)).toBeCloseTo(side(0));
  });
});

describe('randomVertices', () => {
  it('generates n points inside [-1, 1]²', () => {
    const pts = randomVertices(50, mulberry32(3));
    expect(pts).toHaveLength(50);
    for (const p of pts) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
    }
  });
});
