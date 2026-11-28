import './style.css';
import { ChaosGame, type VertexRule } from './core/chaos';
import { boundsOf, type Bounds, type Vec2 } from './core/geometry';
import { BARNSLEY_FERN, Ifs, estimateBounds } from './core/ifs';
import { randomVertices, regularPolygon } from './core/presets';
import { mulberry32, randomSeed } from './core/rng';
import type { PointSystem } from './core/system';
import { DensityBuffer, accumulate, parseHexColor, renderToImage, type RenderStyle } from './render/density';
import { View } from './render/view';

type Shape = 'triangle' | 'square' | 'pentagon' | 'hexagon' | 'random' | 'custom' | 'fern';

const MIN_POINTS = 1_000;
const MAX_POINTS = 100_000_000;
const MAX_CUSTOM_VERTICES = 32;
/** Iterations discarded before plotting, so the transient path to the attractor is not drawn. */
const WARMUP_STEPS = 256;
/** In instant mode, how long each frame may spend iterating before yielding to the browser. */
const FRAME_BUDGET_MS = 12;
const BATCH_SIZE = 50_000;
const DRAG_THRESHOLD_PX = 4;
const DEFAULT_BOUNDS: Bounds = { minX: -1, minY: -1, maxX: 1, maxY: 1 };

// ---------------------------------------------------------------- state

const settings = {
  shape: 'triangle' as Shape,
  randomCount: 5,
  ratio: 0.5,
  rule: 'any' as VertexRule,
  totalPoints: 2_000_000,
  animate: false,
  /** Slider position 0..100, mapped exponentially to points per frame. */
  speed: 40,
  style: 'density' as RenderStyle,
  gamma: 0.6,
  color: '#ffb347',
  background: '#0b0d12',
  showVertices: true,
};

let randomVertexSeed = randomSeed();
let customVertices: Vec2[] = [];
let vertices: Vec2[] = [];
let system: PointSystem | null = null;
let drawn = 0;
let paused = false;
let rafId = 0;
let message = '';

const view = new View();
let buffer = new DensityBuffer(1, 1);

// ---------------------------------------------------------------- DOM

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const stage = el<HTMLElement>('stage');
const canvas = el<HTMLCanvasElement>('fractal');
const overlay = el<HTMLCanvasElement>('overlay');
const ctx = canvas.getContext('2d')!;
const overlayCtx = overlay.getContext('2d')!;
let image = ctx.createImageData(1, 1);

const ui = {
  shapeRadios: document.querySelectorAll<HTMLInputElement>('input[name="shape"]'),
  randomControls: el<HTMLElement>('random-controls'),
  randomCount: el<HTMLInputElement>('random-count'),
  reroll: el<HTMLButtonElement>('reroll'),
  customControls: el<HTMLElement>('custom-controls'),
  undoPoint: el<HTMLButtonElement>('undo-point'),
  clearPoints: el<HTMLButtonElement>('clear-points'),
  ruleSection: el<HTMLElement>('rule-section'),
  ratio: el<HTMLInputElement>('ratio'),
  ratioValue: el<HTMLOutputElement>('ratio-value'),
  ratioPresets: document.querySelectorAll<HTMLButtonElement>('.ratio-preset'),
  rule: el<HTMLSelectElement>('rule'),
  points: el<HTMLInputElement>('points'),
  animate: el<HTMLInputElement>('animate'),
  speed: el<HTMLInputElement>('speed'),
  speedValue: el<HTMLOutputElement>('speed-value'),
  style: el<HTMLSelectElement>('style'),
  gammaField: el<HTMLElement>('gamma-field'),
  gamma: el<HTMLInputElement>('gamma'),
  gammaValue: el<HTMLOutputElement>('gamma-value'),
  color: el<HTMLInputElement>('color'),
  background: el<HTMLInputElement>('background'),
  showVertices: el<HTMLInputElement>('show-vertices'),
  pause: el<HTMLButtonElement>('pause'),
  redraw: el<HTMLButtonElement>('redraw'),
  fitView: el<HTMLButtonElement>('fit-view'),
  save: el<HTMLButtonElement>('save'),
  status: el<HTMLElement>('status'),
  hint: el<HTMLElement>('hint'),
};

// ---------------------------------------------------------------- fractal setup

function pointsPerFrame(): number {
  // 0 → 10, 100 → 100 000 points per frame
  return Math.round(10 ** (1 + settings.speed / 25));
}

function verticesFor(shape: Shape): Vec2[] {
  switch (shape) {
    case 'triangle':
      return regularPolygon(3);
    case 'square':
      return regularPolygon(4, 1, Math.PI / 4);
    case 'pentagon':
      return regularPolygon(5);
    case 'hexagon':
      return regularPolygon(6);
    case 'random':
      return randomVertices(settings.randomCount, mulberry32(randomVertexSeed));
    case 'custom':
      return customVertices;
    case 'fern':
      return [];
  }
}

function createSystem(): PointSystem | null {
  const rng = mulberry32(randomSeed());
  if (settings.shape === 'fern') return new Ifs(BARNSLEY_FERN, rng);
  if (vertices.length < 2) return null;
  return new ChaosGame({ vertices, ratio: settings.ratio, rule: settings.rule }, rng);
}

function fitView(): void {
  let bounds: Bounds | null;
  if (settings.shape === 'fern') {
    bounds = estimateBounds(new Ifs(BARNSLEY_FERN, mulberry32(1)));
  } else if (settings.shape === 'custom') {
    bounds = customVertices.length >= 2 ? boundsOf(customVertices) : DEFAULT_BOUNDS;
  } else {
    bounds = boundsOf(verticesFor(settings.shape));
  }
  view.fit(bounds ?? DEFAULT_BOUNDS, 0.06);
}

// ---------------------------------------------------------------- render loop

/** Throw away the current image and start iterating from scratch. */
function restart(): void {
  cancelAnimationFrame(rafId);
  rafId = 0;
  buffer.clear();
  drawn = 0;
  paused = false;

  vertices = verticesFor(settings.shape);
  system = createSystem();
  if (system) {
    for (let i = 0; i < WARMUP_STEPS; i++) system.step();
  }

  drawOverlay();
  blit();
  updateControls();
  if (system) rafId = requestAnimationFrame(frame);
}

function resume(): void {
  if (!rafId && system && !paused && drawn < settings.totalPoints) {
    rafId = requestAnimationFrame(frame);
  }
  updateControls();
}

function frame(): void {
  rafId = 0;
  if (!system || paused) return;

  if (settings.animate) {
    const n = Math.min(pointsPerFrame(), settings.totalPoints - drawn);
    accumulate(system, view, buffer, n);
    drawn += n;
  } else {
    const start = performance.now();
    while (drawn < settings.totalPoints && performance.now() - start < FRAME_BUDGET_MS) {
      const n = Math.min(BATCH_SIZE, settings.totalPoints - drawn);
      accumulate(system, view, buffer, n);
      drawn += n;
    }
  }

  blit();
  if (drawn < settings.totalPoints) rafId = requestAnimationFrame(frame);
  updateControls();
}

/** Tone-map the hit counts onto the visible canvas. */
function blit(): void {
  renderToImage(buffer, image, {
    style: settings.style,
    foreground: parseHexColor(settings.color),
    background: parseHexColor(settings.background),
    gamma: settings.gamma,
  });
  ctx.putImageData(image, 0, 0);
}

function drawOverlay(): void {
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  if (!settings.showVertices) return;
  const dpr = window.devicePixelRatio || 1;
  overlayCtx.lineWidth = 1.5 * dpr;
  overlayCtx.strokeStyle = settings.color;
  overlayCtx.fillStyle = settings.background;
  for (const v of vertices) {
    overlayCtx.beginPath();
    overlayCtx.arc(view.toScreenX(v.x), view.toScreenY(v.y), 4 * dpr, 0, 2 * Math.PI);
    overlayCtx.fill();
    overlayCtx.stroke();
  }
}

// ---------------------------------------------------------------- UI state

const numberFormat = new Intl.NumberFormat('en-US');

function updateControls(): void {
  const shape = settings.shape;
  const isFern = shape === 'fern';
  const finished = system !== null && drawn >= settings.totalPoints;

  ui.randomControls.hidden = shape !== 'random';
  ui.customControls.hidden = shape !== 'custom';
  ui.undoPoint.disabled = customVertices.length === 0;
  ui.clearPoints.disabled = customVertices.length === 0;

  ui.ratio.disabled = isFern;
  ui.rule.disabled = isFern;
  ui.ratioPresets.forEach((b) => (b.disabled = isFern));
  ui.ruleSection.title = isFern ? 'The fern is defined by its own affine maps' : '';

  ui.speed.disabled = !settings.animate;
  ui.speedValue.textContent = `${numberFormat.format(pointsPerFrame())} / frame`;
  ui.gammaField.hidden = settings.style !== 'density';
  ui.showVertices.disabled = isFern;

  ui.pause.disabled = !system || finished;
  ui.pause.textContent = paused ? 'Resume' : 'Pause';
  ui.redraw.disabled = !system;
  ui.save.disabled = !system;

  const needsPoints = shape === 'custom' && customVertices.length < 2;
  ui.hint.hidden = !needsPoints;
  stage.classList.toggle('placing', shape === 'custom');

  if (message) {
    ui.status.textContent = message;
  } else if (!system) {
    ui.status.textContent = 'Place at least 2 fixed points.';
  } else {
    const state = finished ? 'done' : paused ? 'paused' : 'drawing…';
    ui.status.textContent =
      `${numberFormat.format(drawn)} / ${numberFormat.format(settings.totalPoints)} points · ${state}`;
  }
}

function flash(text: string): void {
  message = text;
  updateControls();
  window.setTimeout(() => {
    message = '';
    updateControls();
  }, 2500);
}

function clampInt(value: string, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// ---------------------------------------------------------------- event wiring

ui.shapeRadios.forEach((radio) =>
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    settings.shape = radio.value as Shape;
    fitView();
    restart();
  }),
);

ui.randomCount.addEventListener('change', () => {
  settings.randomCount = clampInt(ui.randomCount.value, 2, 12, settings.randomCount);
  ui.randomCount.value = String(settings.randomCount);
  fitView();
  restart();
});

ui.reroll.addEventListener('click', () => {
  randomVertexSeed = randomSeed();
  fitView();
  restart();
});

ui.undoPoint.addEventListener('click', () => {
  customVertices = customVertices.slice(0, -1);
  restart();
});

ui.clearPoints.addEventListener('click', () => {
  customVertices = [];
  restart();
});

function setRatio(ratio: number): void {
  settings.ratio = ratio;
  ui.ratio.value = String(ratio);
  ui.ratioValue.textContent = ratio.toFixed(3);
  restart();
}

ui.ratio.addEventListener('input', () => setRatio(Number(ui.ratio.value)));
ui.ratioPresets.forEach((b) => b.addEventListener('click', () => setRatio(Number(b.dataset.ratio))));

ui.rule.addEventListener('change', () => {
  settings.rule = ui.rule.value as VertexRule;
  restart();
});

ui.points.addEventListener('change', () => {
  settings.totalPoints = clampInt(ui.points.value, MIN_POINTS, MAX_POINTS, settings.totalPoints);
  ui.points.value = String(settings.totalPoints);
  // More points: keep going from where we are. Fewer: start over.
  if (drawn > settings.totalPoints) restart();
  else resume();
});

ui.animate.addEventListener('change', () => {
  settings.animate = ui.animate.checked;
  restart();
});

ui.speed.addEventListener('input', () => {
  settings.speed = Number(ui.speed.value);
  updateControls();
});

ui.style.addEventListener('change', () => {
  settings.style = ui.style.value as RenderStyle;
  blit();
  updateControls();
});

ui.gamma.addEventListener('input', () => {
  settings.gamma = Number(ui.gamma.value);
  ui.gammaValue.textContent = settings.gamma.toFixed(2);
  blit();
});

ui.color.addEventListener('input', () => {
  settings.color = ui.color.value;
  blit();
  drawOverlay();
});

ui.background.addEventListener('input', () => {
  settings.background = ui.background.value;
  stage.style.background = settings.background;
  blit();
  drawOverlay();
});

ui.showVertices.addEventListener('change', () => {
  settings.showVertices = ui.showVertices.checked;
  drawOverlay();
});

ui.pause.addEventListener('click', () => {
  paused = !paused;
  if (paused) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  resume();
});

ui.redraw.addEventListener('click', restart);

ui.fitView.addEventListener('click', () => {
  fitView();
  restart();
});

ui.save.addEventListener('click', savePng);

// ---------------------------------------------------------------- canvas interaction

function toCanvasPixels(e: MouseEvent): { sx: number; sy: number } {
  const rect = stage.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  return { sx: (e.clientX - rect.left) * dpr, sy: (e.clientY - rect.top) * dpr };
}

stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const { sx, sy } = toCanvasPixels(e);
    // deltaMode 1 = lines (some mice / Firefox); normalise to roughly pixels.
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    view.zoomAt(sx, sy, Math.exp(-delta * 0.0015));
    restart();
  },
  { passive: false },
);

let drag: { id: number; lastX: number; lastY: number; startX: number; startY: number; moved: boolean } | null = null;

stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  stage.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY, startX: e.clientX, startY: e.clientY, moved: false };
});

stage.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > DRAG_THRESHOLD_PX) {
    drag.moved = true;
    stage.classList.add('panning');
  }
  if (!drag.moved) return;
  const dpr = window.devicePixelRatio || 1;
  view.panBy((e.clientX - drag.lastX) * dpr, (e.clientY - drag.lastY) * dpr);
  drag.lastX = e.clientX;
  drag.lastY = e.clientY;
  restart();
});

function endDrag(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return;
  const wasClick = !drag.moved;
  drag = null;
  stage.classList.remove('panning');
  if (wasClick && e.type === 'pointerup' && settings.shape === 'custom') addCustomVertex(e);
}

stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

function addCustomVertex(e: MouseEvent): void {
  if (customVertices.length >= MAX_CUSTOM_VERTICES) {
    flash(`Maximum of ${MAX_CUSTOM_VERTICES} fixed points reached.`);
    return;
  }
  const { sx, sy } = toCanvasPixels(e);
  customVertices = [...customVertices, view.toWorld(sx, sy)];
  restart();
}

// ---------------------------------------------------------------- export

function savePng(): void {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const outCtx = out.getContext('2d')!;
  outCtx.drawImage(canvas, 0, 0);
  if (settings.showVertices && settings.shape !== 'fern') outCtx.drawImage(overlay, 0, 0);

  out.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    a.href = url;
    a.download = `chaos-game-${settings.shape}-${stamp}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

// ---------------------------------------------------------------- sizing & start

let initialised = false;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(stage.clientWidth * dpr));
  const height = Math.max(1, Math.round(stage.clientHeight * dpr));
  if (width === canvas.width && height === canvas.height && initialised) return;

  for (const c of [canvas, overlay]) {
    c.width = width;
    c.height = height;
  }
  view.resize(width, height);
  buffer = new DensityBuffer(width, height);
  image = ctx.createImageData(width, height);

  if (!initialised) {
    initialised = true;
    fitView();
  }
  restart();
}

stage.style.background = settings.background;
new ResizeObserver(resize).observe(stage);
