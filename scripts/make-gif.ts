/**
 * Renders docs/demo.gif with the app's own engine code (same iteration, same tone mapping).
 * Run with:  npm run gif
 */
import { writeFileSync } from 'node:fs';
import gifenc from 'gifenc'; // CommonJS package: named ESM imports are not available
import { ChaosGame, type VertexRule } from '../src/core/chaos';
import { boundsOf, type Bounds } from '../src/core/geometry';
import { Ifs, estimateBounds } from '../src/core/ifs';
import { getIfsPreset, type IfsPresetId } from '../src/core/ifs-presets';
import { regularPolygon } from '../src/core/presets';
import { mulberry32 } from '../src/core/rng';
import type { PointSystem } from '../src/core/system';
import { vertexColors, type ColorMode } from '../src/render/color-mode';
import { DensityBuffer, accumulate, colorTable, renderToImage } from '../src/render/density';
import { toneMapFor } from '../src/render/engine';
import type { PaletteId } from '../src/render/palette';
import { View } from '../src/render/view';

const WIDTH = 560;
const HEIGHT = 380;
const FRAMES_PER_SCENE = 36;
const FRAME_DELAY_MS = 70;
const HOLD_MS = 1600;
const START_POINTS = 20;
const BACKGROUND = '#0b0d12';
const OUT = 'docs/demo.gif';

interface Scene {
  name: string;
  make(seed: number): PointSystem;
  bounds: Bounds;
  total: number;
  palette: PaletteId;
  color: string;
  colorMode: ColorMode;
  /** Number of vertices / maps, for vertex coloring. */
  indexCount: number;
  /** Higher values darken mid densities; useful for attractors that fill their area evenly. */
  gamma: number;
}

function chaosScene(
  name: string,
  n: number,
  ratio: number,
  rule: VertexRule,
  palette: PaletteId,
  color: string,
  gamma = 0.6,
): Scene {
  const rotation = n === 4 ? Math.PI / 4 : Math.PI / 2;
  const vertices = regularPolygon(n, 1, rotation);
  return {
    name,
    make: (seed) => new ChaosGame({ vertices, ratio, rule }, mulberry32(seed)),
    bounds: boundsOf(vertices)!,
    total: 4_000_000,
    palette,
    color,
    colorMode: 'palette',
    indexCount: n,
    gamma,
  };
}

function ifsScene(id: IfsPresetId, palette: PaletteId, color: string, colorMode: ColorMode, gamma = 0.6): Scene {
  const preset = getIfsPreset(id)!;
  return {
    name: preset.name,
    make: (seed) => new Ifs(preset, mulberry32(seed)),
    bounds: estimateBounds(new Ifs(preset, mulberry32(1)), 100_000),
    total: 4_000_000,
    palette,
    color,
    colorMode,
    indexCount: preset.maps.length,
    gamma,
  };
}

const scenes: Scene[] = [
  chaosScene('Sierpinski triangle', 3, 0.5, 'any', 'solid', '#ffb347'),
  ifsScene('fern', 'spectral', '#8be37a', 'vertex'),
  chaosScene('Pentagon, no-neighbor rule', 5, 0.618034, 'no-neighbor', 'magma', '#ff7eb6'),
  ifsScene('dragon', 'ocean', '#7fd6ff', 'palette', 2.2),
];

// ImageData only exists in browsers; renderToImage just needs the pixel array.
const image = { width: WIDTH, height: HEIGHT, data: new Uint8ClampedArray(WIDTH * HEIGHT * 4) } as unknown as ImageData;
const { GIFEncoder, applyPalette, quantize } = gifenc;
const gif = GIFEncoder();

scenes.forEach((scene, sceneIndex) => {
  const view = new View();
  view.resize(WIDTH, HEIGHT);
  view.fit(scene.bounds, 0.06);

  const buffer = new DensityBuffer(WIDTH, HEIGHT);
  const system = scene.make(1000 + sceneIndex);
  for (let i = 0; i < 256; i++) system.step();

  const { palette, color, colorMode, gamma } = scene;
  const tone = toneMapFor({ style: 'density', colorMode, palette, color, background: BACKGROUND, gamma });
  let indexColors: Float32Array | null = null;
  if (colorMode === 'vertex') {
    buffer.enableColors();
    indexColors = colorTable(vertexColors(palette, color, scene.indexCount));
  }
  let drawn = 0;

  for (let f = 0; f < FRAMES_PER_SCENE; f++) {
    // Exponential schedule: individual dots first, then the structure fills in.
    const target = Math.round(START_POINTS * (scene.total / START_POINTS) ** (f / (FRAMES_PER_SCENE - 1)));
    accumulate(system, view, buffer, target - drawn, indexColors);
    drawn = target;

    renderToImage(buffer, image, tone);
    const rgba = image.data as unknown as Uint8Array;
    const palette = quantize(rgba, 256);
    const index = applyPalette(rgba, palette);
    const last = f === FRAMES_PER_SCENE - 1;
    gif.writeFrame(index, WIDTH, HEIGHT, { palette, delay: last ? HOLD_MS : FRAME_DELAY_MS });
  }
  console.log(`${scene.name}: ${drawn.toLocaleString('en-US')} points`);
});

gif.finish();
writeFileSync(OUT, gif.bytes());
console.log(`Wrote ${OUT}`);
