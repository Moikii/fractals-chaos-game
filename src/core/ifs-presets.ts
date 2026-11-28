import { BARNSLEY_FERN, type AffineMap } from './ifs';

export type IfsPresetId = 'fern' | 'dragon' | 'levy' | 'koch' | 'carpet' | 'tree';

export interface IfsPreset {
  id: IfsPresetId;
  name: string;
  maps: readonly AffineMap[];
}

const S3 = Math.sqrt(3) / 6; // sin(60°) / 3

/** Similarity map: scale by s, rotate by 0, translate by (e, f). */
function scaled(s: number, e: number, f: number, p = 1): AffineMap {
  return { a: s, b: 0, c: 0, d: s, e, f, p };
}

export const IFS_PRESETS: readonly IfsPreset[] = [
  { id: 'fern', name: 'Barnsley fern', maps: BARNSLEY_FERN.maps },
  {
    // f1(z) = (1+i)z/2,  f2(z) = 1 - (1-i)z/2
    id: 'dragon',
    name: 'Heighway dragon',
    maps: [
      { a: 0.5, b: -0.5, c: 0.5, d: 0.5, e: 0, f: 0, p: 1 },
      { a: -0.5, b: -0.5, c: 0.5, d: -0.5, e: 1, f: 0, p: 1 },
    ],
  },
  {
    // f1(z) = (1-i)z/2,  f2(z) = 1 + (1+i)(z-1)/2
    id: 'levy',
    name: 'Lévy C curve',
    maps: [
      { a: 0.5, b: 0.5, c: -0.5, d: 0.5, e: 0, f: 0, p: 1 },
      { a: 0.5, b: -0.5, c: 0.5, d: 0.5, e: 0.5, f: -0.5, p: 1 },
    ],
  },
  {
    id: 'koch',
    name: 'Koch curve',
    maps: [
      scaled(1 / 3, 0, 0),
      { a: 1 / 6, b: -S3, c: S3, d: 1 / 6, e: 1 / 3, f: 0, p: 1 }, // rotate +60°
      { a: 1 / 6, b: S3, c: -S3, d: 1 / 6, e: 0.5, f: S3, p: 1 }, // rotate -60°
      scaled(1 / 3, 2 / 3, 0),
    ],
  },
  {
    id: 'carpet',
    name: 'Sierpinski carpet',
    maps: [0, 1, 2].flatMap((i) =>
      [0, 1, 2].filter((j) => !(i === 1 && j === 1)).map((j) => scaled(1 / 3, i / 3, j / 3)),
    ),
  },
  {
    id: 'tree',
    name: 'Fractal tree',
    maps: [
      { a: 0, b: 0, c: 0, d: 0.5, e: 0, f: 0, p: 0.05 },
      { a: 0.42, b: -0.42, c: 0.42, d: 0.42, e: 0, f: 0.2, p: 0.4 },
      { a: 0.42, b: 0.42, c: -0.42, d: 0.42, e: 0, f: 0.2, p: 0.4 },
      { a: 0.1, b: 0, c: 0, d: 0.1, e: 0, f: 0.2, p: 0.15 },
    ],
  },
];

export function getIfsPreset(id: string): IfsPreset | undefined {
  return IFS_PRESETS.find((p) => p.id === id);
}
