# Chaos Game: Fractals from Noise

An interactive, browser-based explorer for the **chaos game** and **iterated function systems**.
Start at a random point, jump a fixed fraction of the way towards a randomly chosen vertex, plot, and
repeat. Out of pure randomness, structures like the Sierpinski triangle and the Barnsley fern appear.

**Live demo:** https://moikii.github.io/fractals-chaos-game/

## Features

- Presets: triangle, square, pentagon, hexagon, random vertices, the Barnsley fern
- **Custom mode:** click on the canvas to place your own fixed points
- Adjustable jump distance and vertex-choice rules ("never the same vertex twice", "never a neighbour")
- **Density rendering:** pixels are coloured by log(hit count), which shows far more structure than plain dots
- Zoom towards the cursor (scroll) and pan (drag), using full float64 precision
- Instant or animated drawing, up to 100 million points, without freezing the UI
- Export as PNG

## How it works

| Module | Responsibility |
| --- | --- |
| `src/core/chaos.ts` | Chaos game iteration and vertex rules |
| `src/core/ifs.ts` | Iterated function systems (random-iteration algorithm), Barnsley fern |
| `src/core/rng.ts` | Seedable PRNG (Mulberry32) for reproducible runs |
| `src/render/view.ts` | World ↔ screen transform (zoom / pan) |
| `src/render/density.ts` | Per-pixel hit histogram and tone mapping |
| `src/main.ts` | UI wiring and the frame-budgeted render loop |

The core is free of DOM dependencies and covered by unit tests. Among other things, the tests check
that with ratio ½ no point ever lands in the Sierpinski triangle's central hole.

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev      # dev server with hot reload
npm test         # unit tests (Vitest)
npm run build    # type-check and production build into dist/
```

Every push to `main` is tested and deployed to GitHub Pages via GitHub Actions.

## Background

This is a ground-up rewrite of an earlier C# / WinForms version of mine. Compared to the original, it:

- runs in any browser instead of only on Windows
- uses floating-point coordinates (the original rounded every jump to integer pixels)
- zooms via a view transform instead of moving the fixed points
- draws incrementally instead of redrawing everything on each timer tick (which was O(n²))
- adds density rendering, vertex rules, more presets, and a working PNG export
