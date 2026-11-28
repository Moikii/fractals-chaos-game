import { RenderEngine, type JobSpec, type Progress, type StyleSpec } from './engine';
import type { FromWorker, ToWorker } from './protocol';

/** What the UI needs from a renderer, wherever it runs. */
export interface RenderClient {
  /** Where the iteration runs, for display / debugging. */
  readonly mode: 'worker' | 'main-thread';
  start(job: JobSpec): void;
  setStyle(style: StyleSpec): void;
  setTotal(total: number): void;
  setPointsPerFrame(n: number): void;
  pause(): void;
  resume(): void;
  exportPng(): Promise<Blob | null>;
}

export interface RenderHandlers {
  onProgress(progress: Progress): void;
  onError(message: string): void;
}

/** Runs the engine in a Web Worker that draws straight into an OffscreenCanvas. */
class WorkerClient implements RenderClient {
  readonly mode = 'worker';
  private readonly worker: Worker;
  private nextRequestId = 1;
  private readonly pendingExports = new Map<number, (blob: Blob | null) => void>();

  constructor(canvas: HTMLCanvasElement, style: StyleSpec, handlers: RenderHandlers) {
    const offscreen = canvas.transferControlToOffscreen();
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const msg = e.data;
      if (msg.type === 'progress') handlers.onProgress(msg.progress);
      else if (msg.type === 'error') handlers.onError(msg.message);
      else {
        this.pendingExports.get(msg.requestId)?.(msg.blob);
        this.pendingExports.delete(msg.requestId);
      }
    };
    this.worker.onerror = (e) => handlers.onError(e.message || 'Render worker failed');
    this.send({ type: 'init', canvas: offscreen, style }, [offscreen]);
  }

  private send(message: ToWorker, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer);
  }

  start(job: JobSpec): void {
    this.send({ type: 'start', job });
  }
  setStyle(style: StyleSpec): void {
    this.send({ type: 'style', style });
  }
  setTotal(total: number): void {
    this.send({ type: 'total', total });
  }
  setPointsPerFrame(pointsPerFrame: number): void {
    this.send({ type: 'speed', pointsPerFrame });
  }
  pause(): void {
    this.send({ type: 'pause' });
  }
  resume(): void {
    this.send({ type: 'resume' });
  }
  exportPng(): Promise<Blob | null> {
    const requestId = this.nextRequestId++;
    return new Promise((resolve) => {
      this.pendingExports.set(requestId, resolve);
      this.send({ type: 'export', requestId });
    });
  }
}

/** Fallback for browsers without OffscreenCanvas: same engine, on the main thread. */
class MainThreadClient implements RenderClient {
  readonly mode = 'main-thread';
  private readonly engine: RenderEngine;
  private readonly handlers: RenderHandlers;

  constructor(canvas: HTMLCanvasElement, style: StyleSpec, handlers: RenderHandlers) {
    this.handlers = handlers;
    this.engine = new RenderEngine(canvas, style, handlers.onProgress);
  }

  private guard(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      this.handlers.onError(err instanceof Error ? err.message : String(err));
    }
  }

  start(job: JobSpec): void {
    this.guard(() => this.engine.start(job));
  }
  setStyle(style: StyleSpec): void {
    this.guard(() => this.engine.setStyle(style));
  }
  setTotal(total: number): void {
    this.guard(() => this.engine.setTotal(total));
  }
  setPointsPerFrame(n: number): void {
    this.engine.setPointsPerFrame(n);
  }
  pause(): void {
    this.engine.pause();
  }
  resume(): void {
    this.engine.resume();
  }
  exportPng(): Promise<Blob | null> {
    return this.engine.exportPng();
  }
}

export function createRenderClient(
  canvas: HTMLCanvasElement,
  style: StyleSpec,
  handlers: RenderHandlers,
): RenderClient {
  const supportsWorker =
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    'transferControlToOffscreen' in canvas;
  if (supportsWorker) {
    try {
      return new WorkerClient(canvas, style, handlers);
    } catch (err) {
      console.warn('Falling back to main-thread rendering:', err);
    }
  }
  return new MainThreadClient(canvas, style, handlers);
}
