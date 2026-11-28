import { describe, expect, it } from 'vitest';
import { Ifs, estimateBounds } from '../src/core/ifs';
import { IFS_PRESETS, getIfsPreset } from '../src/core/ifs-presets';
import { mulberry32 } from '../src/core/rng';

describe('IFS presets', () => {
  it('have unique ids', () => {
    const ids = IFS_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(IFS_PRESETS.map((p) => [p.id, p] as const))('%s converges to a bounded attractor', (_, preset) => {
    const b = estimateBounds(new Ifs(preset, mulberry32(1)), 50_000);
    for (const v of [b.minX, b.minY, b.maxX, b.maxY]) expect(Number.isFinite(v)).toBe(true);
    expect(b.maxX - b.minX).toBeLessThan(20);
    expect(b.maxY - b.minY).toBeLessThan(20);
  });

  it('Koch curve spans [0, 1] with height √3/6', () => {
    const b = estimateBounds(new Ifs(getIfsPreset('koch')!, mulberry32(2)), 100_000);
    expect(b.minX).toBeCloseTo(0, 2);
    expect(b.maxX).toBeCloseTo(1, 2);
    expect(b.minY).toBeGreaterThan(-1e-9);
    expect(b.maxY).toBeCloseTo(Math.sqrt(3) / 6, 2);
  });

  it('Sierpinski carpet never hits the central square', () => {
    const ifs = new Ifs(getIfsPreset('carpet')!, mulberry32(3));
    const eps = 1e-9;
    for (let i = 0; i < 50_000; i++) {
      ifs.step();
      const inCentre = ifs.x > 1 / 3 + eps && ifs.x < 2 / 3 - eps && ifs.y > 1 / 3 + eps && ifs.y < 2 / 3 - eps;
      expect(inCentre).toBe(false);
    }
  });
});
