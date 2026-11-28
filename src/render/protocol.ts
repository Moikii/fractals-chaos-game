import type { JobSpec, Progress, StyleSpec } from './engine';

/** Messages from the main thread to the render worker. */
export type ToWorker =
  | { type: 'init'; canvas: OffscreenCanvas; style: StyleSpec }
  | { type: 'start'; job: JobSpec }
  | { type: 'style'; style: StyleSpec }
  | { type: 'total'; total: number }
  | { type: 'speed'; pointsPerFrame: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'export'; requestId: number };

/** Messages from the render worker to the main thread. */
export type FromWorker =
  | { type: 'progress'; progress: Progress }
  | { type: 'export'; requestId: number; blob: Blob | null }
  | { type: 'error'; message: string };
