import { describe, expect, it } from 'vitest';
import type { PointSystem } from '../src/core/system';
import { DensityBuffer, accumulate, renderToImage, type ToneMap } from '../src/render/density';
import { buildRamp, packRgb } from '../src/render/palette';
import { View } from '../src/render/view';

/** A PointSystem that replays a fixed list of points, each as [x, y, index?] (index defaults to 0). */
function replay(points: [number, number, number?][]): PointSystem {
  let i = -1;
  return {
    get x() {
      return points[i]![0];
    },
    get y() {
      return points[i]![1];
    },
    get index() {
      return points[i]![2] ?? 0;
    },
    step() {
      i++;
    },
  };
}

/** 4×4 screen showing world [0, 4]² with one world unit per pixel. */
function pixelView(): View {
  const v = new View();
  v.resize(4, 4);
  v.cx = 2;
  v.cy = 2;
  v.scale = 1;
  return v;
}

/** Minimal ImageData stand-in (the real one only exists in browsers). */
function fakeImage(w: number, h: number): ImageData {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as unknown as ImageData;
}

describe('accumulate', () => {
  it('counts hits per pixel and ignores points off screen', () => {
    const buf = new DensityBuffer(4, 4);
    const pts: [number, number][] = [
      [0.5, 3.5], // top-left pixel (0, 0)
      [0.5, 3.5],
      [3.5, 0.5], // bottom-right pixel (3, 3)
      [-1, 2], // off screen
      [2, 10], // off screen
    ];
    accumulate(replay(pts), pixelView(), buf, pts.length);
    expect(buf.counts[0]).toBe(2);
    expect(buf.counts[15]).toBe(1);
    expect(buf.counts.reduce((a, b) => a + b, 0)).toBe(3);
    expect(buf.max).toBe(2);
  });
});

describe('renderToImage', () => {
  const white = packRgb({ r: 255, g: 255, b: 255 });
  const black = packRgb({ r: 0, g: 0, b: 0 });
  const tone = (style: ToneMap['style']): ToneMap => ({
    style,
    background: black,
    dot: white,
    ramp: buildRamp('solid', '#ffffff', '#000000'),
    gamma: 1,
  });

  function bufferWith(counts: number[]): DensityBuffer {
    const buf = new DensityBuffer(counts.length, 1);
    buf.counts.set(counts);
    buf.max = Math.max(...counts);
    return buf;
  }

  it('dots style: any hit is full color', () => {
    const img = fakeImage(3, 1);
    renderToImage(bufferWith([0, 1, 50]), img, tone('dots'));
    expect(Array.from(img.data)).toEqual([0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
  });

  it('density style: brightness increases with hit count, max is full color', () => {
    const img = fakeImage(4, 1);
    renderToImage(bufferWith([0, 1, 10, 100]), img, tone('density'));
    const red = [0, 1, 2, 3].map((i) => img.data[i * 4]!);
    expect(red[0]).toBe(0);
    expect(red[1]).toBeGreaterThan(0);
    expect(red[2]).toBeGreaterThan(red[1]!);
    expect(red[3]).toBe(255);
  });

  it('fills an empty buffer with the background', () => {
    const img = fakeImage(2, 1);
    renderToImage(bufferWith([0, 0]), img, tone('density'));
    expect(Array.from(img.data)).toEqual([0, 0, 0, 255, 0, 0, 0, 255]);
  });
});
