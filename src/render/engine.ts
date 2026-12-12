import { ChaosGame, type VertexRule } from '../core/chaos';
import type { Vec2 } from '../core/geometry';
import { Ifs, type AffineMap } from '../core/ifs';
import { mulberry32 } from '../core/rng';
import type { PointSystem } from '../core/system';
import { DensityBuffer, accumulate, renderToImage, type RenderStyle, type ToneMap } from './density';
import { type ColorMode } from './color-mode';
import { buildRamp, packRgb, parseHexColor, type PaletteId } from './palette';
import { View } from './view';

// Everything in a job is plain data, so it can be posted to a worker unchanged.

export type SystemSpec =
  | { kind: 'chaos'; vertices: Vec2[]; ratio: number; rule: VertexRule }
  | { kind: 'ifs'; maps: AffineMap[] };

export interface ViewSpec {
  cx: number;
  cy: number;
  scale: number;
  width: number;
  height: number;
}

export interface StyleSpec {
  style: RenderStyle;
  colorMode: ColorMode;
  palette: PaletteId;
  color: string;
  background: string;
  gamma: number;
}

export interface JobSpec {
  id: number;
  /** null renders an empty canvas (e.g. custom mode with too few points). */
  system: SystemSpec | null;
  seed: number;
  view: ViewSpec;
  total: number;
  animate: boolean;
  pointsPerFrame: number;
}

export interface Progress {
  jobId: number;
  drawn: number;
  total: number;
  done: boolean;
}

export function createSystem(spec: SystemSpec, seed: number): PointSystem {
  const rng = mulberry32(seed);
  return spec.kind === 'chaos'
    ? new ChaosGame({ vertices: spec.vertices, ratio: spec.ratio, rule: spec.rule }, rng)
    : new Ifs({ maps: spec.maps }, rng);
}

export function toneMapFor(style: StyleSpec): ToneMap {
  return {
    style: style.style,
    background: packRgb(parseHexColor(style.background)),
    dot: packRgb(parseHexColor(style.color)),
    ramp: buildRamp(style.palette, style.color, style.background),
    gamma: style.gamma,
  };
}

/** Iterations discarded before plotting, so the transient path to the attractor is not drawn. */
const WARMUP_STEPS = 256;
/** In instant mode, how long each frame may spend iterating before presenting. */
const FRAME_BUDGET_MS = 14;
const BATCH_SIZE = 50_000;

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// requestAnimationFrame exists in windows and (in modern browsers) dedicated workers.
const hasRaf = typeof globalThis.requestAnimationFrame === 'function';
const requestFrame = (cb: () => void): number =>
  hasRaf ? globalThis.requestAnimationFrame(cb) : (globalThis.setTimeout(cb, 16) as unknown as number);
const cancelFrame = (id: number): void =>
  hasRaf ? globalThis.cancelAnimationFrame(id) : globalThis.clearTimeout(id);

/**
 * Owns the iteration, the hit buffer and the canvas. Has no knowledge of the DOM
 * around it, so it runs identically in a worker (OffscreenCanvas) or on the main thread.
 */
export class RenderEngine {
  private readonly ctx: Context2D;
  private readonly view = new View();
  private buffer = new DensityBuffer(1, 1);
  private image: ImageData;
  private tone: ToneMap;

  private job: JobSpec | null = null;
  private system: PointSystem | null = null;
  private drawn = 0;
  private paused = false;
  private frameId: number | null = null;

  constructor(
    private readonly canvas: AnyCanvas,
    style: StyleSpec,
    private readonly onProgress: (p: Progress) => void,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false }) as Context2D | null;
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.image = ctx.createImageData(1, 1);
    this.tone = toneMapFor(style);
  }

  start(job: JobSpec): void {
    this.stopLoop();
    this.job = { ...job };
    this.ensureSize(job.view.width, job.view.height);
    Object.assign(this.view, job.view);
    this.buffer.clear();
    this.drawn = 0;
    this.paused = false;

    this.system = job.system ? createSystem(job.system, job.seed) : null;
    if (this.system) for (let i = 0; i < WARMUP_STEPS; i++) this.system.step();

    this.present();
    this.report();
    this.scheduleLoop();
  }

  setStyle(style: StyleSpec): void {
    this.tone = toneMapFor(style);
    this.present();
  }

  /** Change the target point count. Raising it continues the current image; lowering restarts. */
  setTotal(total: number): void {
    if (!this.job) return;
    if (total < this.drawn) {
      this.start({ ...this.job, total });
      return;
    }
    this.job.total = total;
    this.report();
    this.scheduleLoop();
  }

  setPointsPerFrame(n: number): void {
    if (this.job) this.job.pointsPerFrame = n;
  }

  pause(): void {
    this.paused = true;
    this.stopLoop();
    this.report();
  }

  resume(): void {
    this.paused = false;
    this.scheduleLoop();
    this.report();
  }

  async exportPng(): Promise<Blob | null> {
    const c = this.canvas;
    if ('convertToBlob' in c) return c.convertToBlob({ type: 'image/png' });
    return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
  }

  // ------------------------------------------------------------ internals

  private ensureSize(width: number, height: number): void {
    if (this.buffer.width === width && this.buffer.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.buffer = new DensityBuffer(width, height);
    this.image = this.ctx.createImageData(width, height);
  }

  private get finished(): boolean {
    return !this.system || !this.job || this.drawn >= this.job.total;
  }

  private scheduleLoop(): void {
    if (this.frameId === null && !this.paused && !this.finished) {
      this.frameId = requestFrame(() => this.frame());
    }
  }

  private stopLoop(): void {
    if (this.frameId !== null) cancelFrame(this.frameId);
    this.frameId = null;
  }

  private frame(): void {
    this.frameId = null;
    const job = this.job;
    const system = this.system;
    if (!job || !system || this.paused) return;

    if (job.animate) {
      const n = Math.min(job.pointsPerFrame, job.total - this.drawn);
      accumulate(system, this.view, this.buffer, n);
      this.drawn += n;
    } else {
      const start = performance.now();
      while (this.drawn < job.total && performance.now() - start < FRAME_BUDGET_MS) {
        const n = Math.min(BATCH_SIZE, job.total - this.drawn);
        accumulate(system, this.view, this.buffer, n);
        this.drawn += n;
      }
    }

    this.present();
    this.report();
    this.scheduleLoop();
  }

  private present(): void {
    renderToImage(this.buffer, this.image, this.tone);
    this.ctx.putImageData(this.image, 0, 0);
  }

  private report(): void {
    if (!this.job) return;
    this.onProgress({ jobId: this.job.id, drawn: this.drawn, total: this.job.total, done: this.finished });
  }
}
