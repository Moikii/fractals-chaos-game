import { describe, expect, it } from 'vitest';
import {
  PALETTES,
  RAMP_SIZE,
  buildRamp,
  getPalette,
  packRgb,
  parseHexColor,
  sampleGradient,
} from '../src/render/palette';

function unpack(c: number) {
  return { r: c & 255, g: (c >>> 8) & 255, b: (c >>> 16) & 255, a: c >>> 24 };
}

describe('colour helpers', () => {
  it('parses hex colours', () => {
    expect(parseHexColor('#ff8000')).toEqual({ r: 255, g: 128, b: 0 });
    expect(parseHexColor('0a0B0c')).toEqual({ r: 10, g: 11, b: 12 });
    expect(() => parseHexColor('#fff')).toThrow();
  });

  it('packs RGB as little-endian RGBA', () => {
    const bytes = new Uint8Array(new Uint32Array([packRgb({ r: 1, g: 2, b: 3 })]).buffer);
    expect(Array.from(bytes)).toEqual([1, 2, 3, 255]);
  });

  it('samples gradients piecewise-linearly', () => {
    const stops = [
      { r: 0, g: 0, b: 0 },
      { r: 200, g: 100, b: 0 },
      { r: 200, g: 200, b: 200 },
    ];
    expect(sampleGradient(stops, 0)).toEqual(stops[0]);
    expect(sampleGradient(stops, 0.25)).toEqual({ r: 100, g: 50, b: 0 });
    expect(sampleGradient(stops, 0.5)).toEqual(stops[1]);
    expect(sampleGradient(stops, 1)).toEqual(stops[2]);
    expect(sampleGradient(stops, 7)).toEqual(stops[2]); // clamped
  });
});

describe('palettes', () => {
  it('all have valid colours and unique ids', () => {
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length);
    for (const p of PALETTES) for (const stop of p.stops) expect(() => parseHexColor(stop)).not.toThrow();
  });

  it('falls back to the single-colour palette for unknown ids', () => {
    expect(getPalette('nope').id).toBe('solid');
  });

  it('solid ramp runs from background to the chosen colour', () => {
    const ramp = buildRamp('solid', '#ff0000', '#000000');
    expect(ramp).toHaveLength(RAMP_SIZE);
    expect(unpack(ramp[0]!)).toEqual({ r: 0, g: 0, b: 0, a: 255 });
    expect(unpack(ramp[RAMP_SIZE - 1]!)).toEqual({ r: 255, g: 0, b: 0, a: 255 });
  });

  it('gradient ramps fade in from the background and end on the last stop', () => {
    const ramp = buildRamp('ocean', '#000000', '#102030');
    expect(unpack(ramp[0]!)).toEqual({ r: 16, g: 32, b: 48, a: 255 });
    expect(unpack(ramp[RAMP_SIZE - 1]!)).toEqual({ r: 255, g: 255, b: 255, a: 255 });
  });
});
