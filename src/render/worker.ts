import { RenderEngine } from './engine';
import type { FromWorker, ToWorker } from './protocol';

// Typed view of the dedicated worker scope (the project compiles against the DOM lib).
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker): void;
};

let engine: RenderEngine | null = null;

function post(message: FromWorker): void {
  scope.postMessage(message);
}

scope.onmessage = (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      engine = new RenderEngine(msg.canvas, msg.style, (progress) => post({ type: 'progress', progress }));
      return;
    }
    if (!engine) throw new Error('Render worker used before init');

    switch (msg.type) {
      case 'start':
        engine.start(msg.job);
        break;
      case 'style':
        engine.setStyle(msg.style);
        break;
      case 'total':
        engine.setTotal(msg.total);
        break;
      case 'speed':
        engine.setPointsPerFrame(msg.pointsPerFrame);
        break;
      case 'pause':
        engine.pause();
        break;
      case 'resume':
        engine.resume();
        break;
      case 'export':
        void engine.exportPng().then((blob) => post({ type: 'export', requestId: msg.requestId, blob }));
        break;
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
