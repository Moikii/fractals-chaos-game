# Chaos Game: Fractals from Noise

An interactive, browser-based explorer for the **chaos game** and **iterated function systems**.
Start at a random point, jump a fixed fraction of the way toward a randomly chosen vertex, plot, and
repeat. Out of pure randomness, structures like the Sierpinski triangle and the Barnsley fern appear.

### ▶ [Live demo](https://moikii.github.io/fractals-chaos-game/)

![Animation: fractals emerging from random points](docs/demo.gif)

## Features

- **Chaos game** on triangles, squares, pentagons, hexagons, random vertices, or **your own points** (click to place)
- **Vertex rules** such as "never the same vertex twice" or "never a neighbor of the last one", which turn simple shapes into intricate patterns
- **IFS fractals:** Barnsley fern, Heighway dragon, Lévy C curve, Koch curve, Sierpinski carpet, fractal tree, and an **editor** for designing your own affine maps
- **Density rendering:** pixels are colored by log(hit count), which shows far more structure than plain dots
- **Color palettes:** single color or gradients (Inferno, Magma, Viridis, Fire, Ocean, Ice, Spectral), with adjustable gamma
- **Color by vertex:** every point takes the color of the vertex (or IFS map) it jumped to, which makes the self-similar copies visible, e.g. [the fern's four maps](https://moikii.github.io/fractals-chaos-game/?s=ifs&ifs=fern&col=vertex&pal=spectral)
- **Zoom & pan** (scroll / drag) with full float64 precision
- **Shareable links:** the URL always encodes the current fractal, colors and view, e.g. [this dragon](https://moikii.github.io/fractals-chaos-game/?s=ifs&ifs=dragon&c=7fd6ff)
- **Smooth at 100 million points:** iteration and rendering run in a Web Worker on an `OffscreenCanvas`, so the UI never blocks
- Animated or instant drawing, PNG export

![Gallery of fractals rendered with the app](docs/gallery.png)

![Screenshot of the app](docs/screenshot.png)

## How it works

```
 main thread                                   web worker
┌───────────────────────────────┐   postMessage   ┌───────────────────────────────┐
│ UI, settings, URL sync        │ ──────────────▶ │ RenderEngine                  │
│ View (zoom / pan)             │  JobSpec: what  │  PointSystem.step() × N       │
│ overlay (fixed points)        │  to draw, where │  → hit histogram (Uint32)     │
│                               │ ◀────────────── │    + average vertex color     │
│                               │    progress     │  → log tone mapping           │
│                               │                 │  → OffscreenCanvas            │
└───────────────────────────────┘                 └───────────────────────────────┘
```

| Module | Responsibility |
| --- | --- |
| `src/core/` | Pure math, no DOM: chaos game, IFS, presets, seedable PRNG |
| `src/render/view.ts` | World ↔ screen transform (zoom / pan) |
| `src/render/density.ts` | Per-pixel hit histogram (plus average vertex color) and tone mapping |
| `src/render/palette.ts` | Gradient palettes, baked into 256-entry lookup tables |
| `src/render/color-mode.ts` | Color modes and the per-vertex colors (palette samples or a hue wheel) |
| `src/render/engine.ts` | Frame-budgeted render loop; runs unchanged in a worker or on the main thread |
| `src/render/client.ts` | Worker client, with a main-thread fallback when `OffscreenCanvas` is unavailable |
| `src/state/` | Typed settings with validation, and URL encoding / decoding |
| `src/ui/` | IFS map editor |
| `src/main.ts` | Wires the UI to the renderer |
| `scripts/make-gif.ts` | Renders the README animation in Node, using the same engine code |

Notes on a few design decisions:

- **The chaos game is a special case of an IFS.** Jumping a fraction *r* toward vertex *v* is the affine map
  *p ↦ (1 − r)·p + r·v*. Both share a minimal `PointSystem` interface (`step()`, `x`, `y`, and `index`, the vertex or map
  just used) that allocates nothing per step, because it is called hundreds of millions of times.
- **Zoom is a view transform.** Points are always generated in world coordinates, and only the mapping to
  pixels changes. The original version moved the (integer) fixed points instead, which lost precision with every zoom step.
- **Rendering is budgeted per frame.** The worker iterates for about 14 ms, presents the frame, and yields.
  New jobs (from zooming, panning or changed settings) cancel the old one immediately.
- **Vertex colors are a running average.** Each pixel stores the mean color of its hits, updated as
  *avg += (color − avg) / count*. Unlike a sum, it can't lose precision or overflow, however dense a pixel gets.
- **URL state is validated.** Malformed or out-of-range values from a link fall back to defaults instead of
  breaking the app. Only non-default values are written, to keep links short.

The core is covered by unit tests. Among other things, the tests check that no point ever lands in the
Sierpinski triangle's (or carpet's) central hole, that zooming keeps the point under the cursor fixed, and
that every setting survives a round trip through the URL.

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev      # dev server with hot reload
npm test         # unit tests (Vitest)
npm run build    # type-check and production build into dist/
npm run gif      # regenerate docs/demo.gif
```

Every push to `main` is tested and deployed to GitHub Pages via GitHub Actions.

## Background

This is a ground-up rewrite of an earlier C# / WinForms version of mine. Compared to the original, it:

- runs in any browser instead of only on Windows
- uses floating-point coordinates (the original rounded every jump to integer pixels)
- zooms via a view transform instead of moving the fixed points
- draws incrementally instead of redrawing everything on each timer tick (which was O(n²))
- adds density rendering, vertex rules, IFS presets and an editor, shareable links, and a working PNG export
