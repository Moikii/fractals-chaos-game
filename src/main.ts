import './style.css';
import type { VertexRule } from './core/chaos';
import { boundsOf, type Bounds, type Vec2 } from './core/geometry';
import { Ifs, estimateBounds, type AffineMap } from './core/ifs';
import { IFS_PRESETS, getIfsPreset } from './core/ifs-presets';
import { randomVertices, regularPolygon } from './core/presets';
import { mulberry32, randomSeed } from './core/rng';
import { createRenderClient } from './render/client';
import type { RenderStyle, Rgb } from './render/density';
import { swatchesCss, vertexColors, type ColorMode } from './render/color-mode';
import { PALETTES, paletteCss, type PaletteId } from './render/palette';
import type { Progress, StyleSpec, SystemSpec } from './render/engine';
import { View } from './render/view';
import { LIMITS, clamp, cloneMaps, pointsPerFrame, type Shape } from './state/settings';
import { decodeState, encodeState, type ViewParams } from './state/url';
import { IfsEditor } from './ui/ifs-editor';

const DRAG_THRESHOLD_PX = 4;
const URL_UPDATE_DELAY_MS = 300;
const DEFAULT_BOUNDS: Bounds = { minX: -1, minY: -1, maxX: 1, maxY: 1 };

// ---------------------------------------------------------------- state

const initial = decodeState(location.search.slice(1));
const settings = initial.settings;
/** View from the URL, applied once the canvas size is known. */
let pendingView: ViewParams | null = initial.view;
/** True once the user zoomed or panned; only then is the view written to the URL. */
let viewCustomized = initial.view !== null;

const view = new View();
let vertices: Vec2[] = [];
let jobId = 0;
let progress: Progress | null = null;
let hasSystem = false;
let systemError = '';
let paused = false;
let message = '';
let messageTimer: number | undefined;

// ---------------------------------------------------------------- DOM

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const stage = el<HTMLElement>('stage');
const canvas = el<HTMLCanvasElement>('fractal');
const overlay = el<HTMLCanvasElement>('overlay');
const overlayCtx = overlay.getContext('2d')!;

const ui = {
  shapeRadios: document.querySelectorAll<HTMLInputElement>('input[name="shape"]'),
  randomControls: el<HTMLElement>('random-controls'),
  randomCount: el<HTMLInputElement>('random-count'),
  reroll: el<HTMLButtonElement>('reroll'),
  customControls: el<HTMLElement>('custom-controls'),
  undoPoint: el<HTMLButtonElement>('undo-point'),
  clearPoints: el<HTMLButtonElement>('clear-points'),
  ifsControls: el<HTMLElement>('ifs-controls'),
  ifsPreset: el<HTMLSelectElement>('ifs-preset'),
  ifsEditor: el<HTMLElement>('ifs-editor'),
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
  colorModeField: el<HTMLElement>('color-mode-field'),
  colorMode: el<HTMLSelectElement>('color-mode'),
  paletteField: el<HTMLElement>('palette-field'),
  palette: el<HTMLSelectElement>('palette'),
  palettePreview: el<HTMLElement>('palette-preview'),
  gammaField: el<HTMLElement>('gamma-field'),
  gamma: el<HTMLInputElement>('gamma'),
  gammaValue: el<HTMLOutputElement>('gamma-value'),
  color: el<HTMLInputElement>('color'),
  background: el<HTMLInputElement>('background'),
  showVertices: el<HTMLInputElement>('show-vertices'),
  pause: el<HTMLButtonElement>('pause'),
  redraw: el<HTMLButtonElement>('redraw'),
  fitView: el<HTMLButtonElement>('fit-view'),
  copyLink: el<HTMLButtonElement>('copy-link'),
  save: el<HTMLButtonElement>('save'),
  status: el<HTMLElement>('status'),
  hint: el<HTMLElement>('hint'),
};

const ifsEditor = new IfsEditor(ui.ifsEditor, {
  maxMaps: LIMITS.ifsMaps,
  onChange(maps) {
    settings.ifsMaps = maps;
    settings.ifsPreset = 'custom';
    ui.ifsPreset.value = 'custom';
    fitView();
    restart();
  },
});

function styleSpec(): StyleSpec {
  return {
    style: settings.style,
    colorMode: settings.colorMode,
    palette: settings.palette,
    color: settings.color,
    background: settings.background,
    gamma: settings.gamma,
  };
}

const renderer = createRenderClient(canvas, styleSpec(), {
  onProgress(p) {
    if (p.jobId !== jobId) return; // stale message from a job we already replaced
    progress = p;
    updateStatus();
  },
  onError(text) {
    flash(`Render error: ${text}`);
  },
});

// ---------------------------------------------------------------- fractal setup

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
      return randomVertices(settings.randomCount, mulberry32(settings.randomSeed));
    case 'custom':
      return settings.customVertices;
    case 'ifs':
      return [];
  }
}

/** Validate the current IFS once per set of maps: does it converge, and where does it live? */
let ifsCheck: { maps: AffineMap[]; bounds: Bounds | null; error: string } | null = null;

function checkIfs(): { bounds: Bounds | null; error: string } {
  if (ifsCheck?.maps === settings.ifsMaps) return ifsCheck;
  let bounds: Bounds | null = null;
  let error = '';
  try {
    const b = estimateBounds(new Ifs({ maps: settings.ifsMaps }, mulberry32(1)));
    const finite = [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite);
    if (finite && b.maxX - b.minX < 1e6 && b.maxY - b.minY < 1e6) bounds = b;
    else error = "These maps don't converge. Make them shrink (smaller a, b, c, d).";
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  ifsCheck = { maps: settings.ifsMaps, bounds, error };
  return ifsCheck;
}

function buildSystemSpec(): SystemSpec | null {
  systemError = '';
  if (settings.shape === 'ifs') {
    const { error } = checkIfs();
    if (error) {
      systemError = error;
      return null;
    }
    return { kind: 'ifs', maps: settings.ifsMaps };
  }
  if (vertices.length < 2) return null;
  return { kind: 'chaos', vertices, ratio: settings.ratio, rule: settings.rule };
}

function fitView(): void {
  let bounds: Bounds | null;
  if (settings.shape === 'ifs') bounds = checkIfs().bounds;
  else if (settings.shape === 'custom')
    bounds = settings.customVertices.length >= 2 ? boundsOf(settings.customVertices) : null;
  else bounds = boundsOf(verticesFor(settings.shape));
  view.fit(bounds ?? DEFAULT_BOUNDS, 0.06);
  viewCustomized = false;
}

/** Start a fresh render job from the current settings and view. */
function restart(): void {
  vertices = verticesFor(settings.shape);
  const system = buildSystemSpec();
  hasSystem = system !== null;
  paused = false;
  jobId++;
  progress = { jobId, drawn: 0, total: settings.totalPoints, done: !system };

  renderer.start({
    id: jobId,
    system,
    seed: randomSeed(),
    view: { cx: view.cx, cy: view.cy, scale: view.scale, width: view.width, height: view.height },
    total: settings.totalPoints,
    animate: settings.animate,
    pointsPerFrame: pointsPerFrame(settings.speed),
  });

  drawOverlay();
  updateControls();
  scheduleUrlUpdate();
}

/** The vertex / map colors for the current shape in vertex color mode, else null. */
function currentVertexColors(): Rgb[] | null {
  if (settings.colorMode !== 'vertex') return null;
  const n = settings.shape === 'ifs' ? settings.ifsMaps.length : vertices.length;
  return n > 0 ? vertexColors(settings.palette, settings.color, n) : null;
}

function drawOverlay(): void {
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  if (!settings.showVertices) return;
  const dpr = window.devicePixelRatio || 1;
  // In vertex mode each marker gets its vertex color, so the markers double as a legend.
  const colors = currentVertexColors();
  overlayCtx.lineWidth = (colors ? 2.5 : 1.5) * dpr;
  overlayCtx.fillStyle = settings.background;
  for (const [i, v] of vertices.entries()) {
    const c = colors?.[i];
    overlayCtx.strokeStyle = c ? `rgb(${c.r} ${c.g} ${c.b})` : settings.color;
    overlayCtx.beginPath();
    overlayCtx.arc(view.toScreenX(v.x), view.toScreenY(v.y), 4 * dpr, 0, 2 * Math.PI);
    overlayCtx.fill();
    overlayCtx.stroke();
  }
}

// ---------------------------------------------------------------- URL sync

function currentViewParams(): ViewParams | null {
  return viewCustomized ? { cx: view.cx, cy: view.cy, span: view.height / view.scale } : null;
}

let urlTimer: number | undefined;

function writeUrl(): void {
  window.clearTimeout(urlTimer);
  const query = encodeState(settings, currentViewParams());
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
}

function scheduleUrlUpdate(): void {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(writeUrl, URL_UPDATE_DELAY_MS);
}

// ---------------------------------------------------------------- UI state

const numberFormat = new Intl.NumberFormat('en-US');

/** Reflect settings in the form controls (on start-up, e.g. from a shared link). */
function syncForm(): void {
  ui.shapeRadios.forEach((r) => (r.checked = r.value === settings.shape));
  ui.randomCount.value = String(settings.randomCount);
  ui.ifsPreset.value = settings.ifsPreset;
  ifsEditor.setMaps(settings.ifsMaps);
  ui.ratio.value = String(settings.ratio);
  ui.ratioValue.textContent = settings.ratio.toFixed(3);
  ui.rule.value = settings.rule;
  ui.points.value = String(settings.totalPoints);
  ui.animate.checked = settings.animate;
  ui.speed.value = String(settings.speed);
  ui.style.value = settings.style;
  ui.colorMode.value = settings.colorMode;
  ui.palette.value = settings.palette;
  ui.gamma.value = String(settings.gamma);
  ui.gammaValue.textContent = settings.gamma.toFixed(2);
  ui.color.value = settings.color;
  ui.background.value = settings.background;
  ui.showVertices.checked = settings.showVertices;
  stage.style.background = settings.background;
}

function updateControls(): void {
  const shape = settings.shape;
  const isIfs = shape === 'ifs';

  ui.randomControls.hidden = shape !== 'random';
  ui.customControls.hidden = shape !== 'custom';
  ui.ifsControls.hidden = !isIfs;
  ui.undoPoint.disabled = settings.customVertices.length === 0;
  ui.clearPoints.disabled = settings.customVertices.length === 0;

  ui.ratio.disabled = isIfs;
  ui.rule.disabled = isIfs;
  ui.ratioPresets.forEach((b) => (b.disabled = isIfs));
  ui.ruleSection.title = isIfs ? 'IFS fractals are defined by their own affine maps' : '';

  ui.speed.disabled = !settings.animate;
  ui.speedValue.textContent = `${numberFormat.format(pointsPerFrame(settings.speed))} / frame`;
  const density = settings.style === 'density';
  const vertexMode = settings.colorMode === 'vertex';
  ui.gammaField.hidden = !density;
  // The palette also picks the vertex colors, so it matters in vertex mode even for dots.
  ui.paletteField.hidden = !density && !vertexMode;
  const swatches = currentVertexColors();
  ui.palettePreview.style.background = swatches
    ? swatchesCss(swatches)
    : paletteCss(settings.palette, settings.color, settings.background);
  ui.showVertices.disabled = isIfs;

  ui.redraw.disabled = !hasSystem;
  ui.save.disabled = !hasSystem;

  ui.hint.hidden = !(shape === 'custom' && settings.customVertices.length < 2);
  stage.classList.toggle('placing', shape === 'custom');

  updateStatus();
}

function updateStatus(): void {
  const done = progress?.done ?? true;
  ui.pause.disabled = !hasSystem || done;
  ui.pause.textContent = paused ? 'Resume' : 'Pause';

  if (message) {
    ui.status.textContent = message;
  } else if (systemError) {
    ui.status.textContent = systemError;
  } else if (!hasSystem || !progress) {
    ui.status.textContent = 'Place at least 2 fixed points.';
  } else {
    const state = done ? 'done' : paused ? 'paused' : 'drawing…';
    ui.status.textContent =
      `${numberFormat.format(progress.drawn)} / ${numberFormat.format(progress.total)} points · ${state}`;
  }
}

function flash(text: string): void {
  message = text;
  updateStatus();
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message = '';
    updateStatus();
  }, 2500);
}

function clampInt(value: string, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? clamp(n, min, max) : fallback;
}

// ---------------------------------------------------------------- event wiring

for (const preset of IFS_PRESETS) ui.ifsPreset.add(new Option(preset.name, preset.id));
for (const palette of PALETTES) ui.palette.add(new Option(palette.name, palette.id));

ui.shapeRadios.forEach((radio) =>
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    settings.shape = radio.value as Shape;
    fitView();
    restart();
  }),
);

ui.randomCount.addEventListener('change', () => {
  const { min, max } = LIMITS.randomCount;
  settings.randomCount = clampInt(ui.randomCount.value, min, max, settings.randomCount);
  ui.randomCount.value = String(settings.randomCount);
  fitView();
  restart();
});

ui.reroll.addEventListener('click', () => {
  settings.randomSeed = randomSeed();
  fitView();
  restart();
});

ui.undoPoint.addEventListener('click', () => {
  settings.customVertices = settings.customVertices.slice(0, -1);
  restart();
});

ui.clearPoints.addEventListener('click', () => {
  settings.customVertices = [];
  restart();
});

ui.ifsPreset.addEventListener('change', () => {
  const preset = getIfsPreset(ui.ifsPreset.value);
  if (!preset) return;
  settings.ifsPreset = preset.id;
  settings.ifsMaps = cloneMaps(preset.maps);
  ifsEditor.setMaps(settings.ifsMaps);
  fitView();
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
  const { min, max } = LIMITS.points;
  settings.totalPoints = clampInt(ui.points.value, min, max, settings.totalPoints);
  ui.points.value = String(settings.totalPoints);
  // The renderer continues the current image when the count grows, and restarts when it shrinks.
  renderer.setTotal(settings.totalPoints);
  paused = false;
  scheduleUrlUpdate();
});

ui.animate.addEventListener('change', () => {
  settings.animate = ui.animate.checked;
  restart();
});

ui.speed.addEventListener('input', () => {
  settings.speed = Number(ui.speed.value);
  renderer.setPointsPerFrame(pointsPerFrame(settings.speed));
  updateControls();
  scheduleUrlUpdate();
});

function restyle(): void {
  renderer.setStyle(styleSpec());
  drawOverlay();
  updateControls();
  scheduleUrlUpdate();
}

ui.style.addEventListener('change', () => {
  settings.style = ui.style.value as RenderStyle;
  restyle();
});

ui.colorMode.addEventListener('change', () => {
  settings.colorMode = ui.colorMode.value as ColorMode;
  restyle();
});

ui.palette.addEventListener('change', () => {
  settings.palette = ui.palette.value as PaletteId;
  restyle();
});

ui.gamma.addEventListener('input', () => {
  settings.gamma = Number(ui.gamma.value);
  ui.gammaValue.textContent = settings.gamma.toFixed(2);
  restyle();
});

ui.color.addEventListener('input', () => {
  settings.color = ui.color.value;
  restyle();
});

ui.background.addEventListener('input', () => {
  settings.background = ui.background.value;
  stage.style.background = settings.background;
  restyle();
});

ui.showVertices.addEventListener('change', () => {
  settings.showVertices = ui.showVertices.checked;
  drawOverlay();
  updateControls();
  scheduleUrlUpdate();
});

ui.pause.addEventListener('click', () => {
  paused = !paused;
  if (paused) renderer.pause();
  else renderer.resume();
  updateStatus();
});

ui.redraw.addEventListener('click', restart);

ui.fitView.addEventListener('click', () => {
  fitView();
  restart();
});

ui.copyLink.addEventListener('click', () => {
  writeUrl();
  navigator.clipboard.writeText(location.href).then(
    () => flash('Link copied to clipboard.'),
    () => flash('Could not copy. Use the address bar instead.'),
  );
});

ui.save.addEventListener('click', () => void savePng());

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
    // deltaMode 1 = lines (some mice / Firefox); normalize to roughly pixels.
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    view.zoomAt(sx, sy, Math.exp(-delta * 0.0015));
    viewCustomized = true;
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
  viewCustomized = true;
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
  if (settings.customVertices.length >= LIMITS.customVertices) {
    flash(`Maximum of ${LIMITS.customVertices} fixed points reached.`);
    return;
  }
  const { sx, sy } = toCanvasPixels(e);
  settings.customVertices = [...settings.customVertices, view.toWorld(sx, sy)];
  restart();
}

// ---------------------------------------------------------------- export

async function savePng(): Promise<void> {
  const fractal = await renderer.exportPng();
  if (!fractal) {
    flash('Export failed.');
    return;
  }

  let blob: Blob | null = fractal;
  if (settings.showVertices && vertices.length > 0) {
    // Composite the fixed points (drawn on the main-thread overlay) onto the image.
    const bitmap = await createImageBitmap(fractal);
    const out = document.createElement('canvas');
    out.width = bitmap.width;
    out.height = bitmap.height;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    ctx.drawImage(overlay, 0, 0);
    blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
  }
  if (!blob) return;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const name = settings.shape === 'ifs' ? settings.ifsPreset : settings.shape;
  a.href = url;
  a.download = `chaos-game-${name}-${stamp}.png`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- sizing & start

let initialized = false;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(stage.clientWidth * dpr));
  const height = Math.max(1, Math.round(stage.clientHeight * dpr));
  if (initialized && width === overlay.width && height === overlay.height) return;

  // The fractal canvas itself is sized by the renderer (it may live in a worker).
  overlay.width = width;
  overlay.height = height;
  view.resize(width, height);

  if (!initialized) {
    initialized = true;
    if (pendingView) {
      view.cx = pendingView.cx;
      view.cy = pendingView.cy;
      view.scale = height / pendingView.span;
      pendingView = null;
    } else {
      fitView();
    }
  } else if (!viewCustomized) {
    fitView();
  }
  restart();
}

syncForm();
new ResizeObserver(resize).observe(stage);
