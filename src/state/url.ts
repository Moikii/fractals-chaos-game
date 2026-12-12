import type { Vec2 } from '../core/geometry';
import type { AffineMap } from '../core/ifs';
import { getIfsPreset } from '../core/ifs-presets';
import { PALETTE_IDS } from '../render/palette';
import {
  LIMITS,
  RENDER_STYLES,
  COLOR_MODES,
  SHAPES,
  VERTEX_RULES,
  clamp,
  cloneMaps,
  defaultSettings,
  type Settings,
} from './settings';

/**
 * The visible region, independent of screen size and pixel density:
 * world coordinates of the center plus the visible world height.
 */
export interface ViewParams {
  cx: number;
  cy: number;
  span: number;
}

export interface UrlState {
  settings: Settings;
  view: ViewParams | null;
}

/** Shortest decimal representation with at most `digits` significant digits. */
function num(n: number, digits = 10): string {
  return String(Number(n.toPrecision(digits)));
}

function encodeVertices(points: readonly Vec2[]): string {
  return points.map((p) => `${num(p.x)},${num(p.y)}`).join(';');
}

function encodeMaps(maps: readonly AffineMap[]): string {
  return maps.map((m) => [m.a, m.b, m.c, m.d, m.e, m.f, m.p].map((v) => num(v, 8)).join(',')).join(';');
}

/**
 * Serialise settings (and optionally the view) into a query string.
 * Only values that differ from the defaults are written, to keep links short.
 */
export function encodeState(settings: Settings, view: ViewParams | null): string {
  const d = defaultSettings();
  const q = new URLSearchParams();
  const s = settings;

  if (s.shape !== d.shape) q.set('s', s.shape);
  if (s.shape === 'random') {
    q.set('k', String(s.randomCount));
    q.set('seed', String(s.randomSeed));
  }
  if (s.shape === 'custom' && s.customVertices.length > 0) q.set('pts', encodeVertices(s.customVertices));
  if (s.shape === 'ifs') {
    q.set('ifs', s.ifsPreset);
    if (s.ifsPreset === 'custom') q.set('maps', encodeMaps(s.ifsMaps));
  }
  if (s.shape !== 'ifs') {
    if (s.ratio !== d.ratio) q.set('r', num(s.ratio, 6));
    if (s.rule !== d.rule) q.set('rule', s.rule);
  }
  if (s.totalPoints !== d.totalPoints) q.set('n', String(s.totalPoints));
  if (s.animate) {
    q.set('anim', '1');
    if (s.speed !== d.speed) q.set('speed', String(s.speed));
  }
  if (s.style !== d.style) q.set('style', s.style);
  if (s.colorMode !== d.colorMode) q.set('col', s.colorMode);
  if (s.palette !== d.palette) q.set('pal', s.palette);
  if (s.gamma !== d.gamma) q.set('g', num(s.gamma, 3));
  if (s.color !== d.color) q.set('c', s.color.replace('#', ''));
  if (s.background !== d.background) q.set('bg', s.background.replace('#', ''));
  if (!s.showVertices) q.set('v', '0');

  if (view) {
    q.set('x', num(view.cx, 15));
    q.set('y', num(view.cy, 15));
    q.set('span', num(view.span, 6));
  }

  // URLSearchParams escapes ',' and ';', which is valid but ugly; both are safe in a query string.
  return q.toString().replace(/%2C/gi, ',').replace(/%3B/gi, ';');
}

// ---------------------------------------------------------------- decoding

function parseNumber(raw: string | null, min = -Infinity, max = Infinity): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? clamp(n, min, max) : undefined;
}

function parseEnum<T extends string>(raw: string | null, allowed: readonly T[]): T | undefined {
  return allowed.find((v) => v === raw);
}

function parseColor(raw: string | null): string | undefined {
  return raw && /^[0-9a-f]{6}$/i.test(raw) ? `#${raw.toLowerCase()}` : undefined;
}

/** Parse "1,2;3,4;..." into rows of exactly `width` finite numbers, or undefined if malformed. */
function parseRows(raw: string | null, width: number, maxRows: number): number[][] | undefined {
  if (!raw) return undefined;
  const rows = raw.split(';').map((row) => row.split(',').map(Number));
  if (rows.length > maxRows) return undefined;
  if (rows.some((r) => r.length !== width || r.some((v) => !Number.isFinite(v)))) return undefined;
  return rows;
}

/** Restore state from a query string. Invalid or missing values fall back to defaults. */
export function decodeState(query: string): UrlState {
  const q = new URLSearchParams(query);
  const s = defaultSettings();

  s.shape = parseEnum(q.get('s'), SHAPES) ?? s.shape;
  s.randomCount = Math.round(
    parseNumber(q.get('k'), LIMITS.randomCount.min, LIMITS.randomCount.max) ?? s.randomCount,
  );
  s.randomSeed = (parseNumber(q.get('seed')) ?? s.randomSeed) >>> 0;

  const pts = parseRows(q.get('pts'), 2, LIMITS.customVertices);
  if (pts) s.customVertices = pts.map(([x, y]) => ({ x: x!, y: y! }));

  const ifs = q.get('ifs');
  const preset = ifs ? getIfsPreset(ifs) : undefined;
  if (preset) {
    s.ifsPreset = preset.id;
    s.ifsMaps = cloneMaps(preset.maps);
  } else if (ifs === 'custom') {
    const rows = parseRows(q.get('maps'), 7, LIMITS.ifsMaps);
    if (rows) {
      s.ifsPreset = 'custom';
      s.ifsMaps = rows.map(([a, b, c, d, e, f, p]) => ({ a: a!, b: b!, c: c!, d: d!, e: e!, f: f!, p: p! }));
    }
  }

  s.ratio = parseNumber(q.get('r'), LIMITS.ratio.min, LIMITS.ratio.max) ?? s.ratio;
  s.rule = parseEnum(q.get('rule'), VERTEX_RULES) ?? s.rule;
  s.totalPoints = Math.round(parseNumber(q.get('n'), LIMITS.points.min, LIMITS.points.max) ?? s.totalPoints);
  s.animate = q.get('anim') === '1';
  s.speed = Math.round(parseNumber(q.get('speed'), LIMITS.speed.min, LIMITS.speed.max) ?? s.speed);
  s.style = parseEnum(q.get('style'), RENDER_STYLES) ?? s.style;
  s.colorMode = parseEnum(q.get('col'), COLOR_MODES) ?? s.colorMode;
  s.palette = parseEnum(q.get('pal'), PALETTE_IDS) ?? s.palette;
  s.gamma = parseNumber(q.get('g'), LIMITS.gamma.min, LIMITS.gamma.max) ?? s.gamma;
  s.color = parseColor(q.get('c')) ?? s.color;
  s.background = parseColor(q.get('bg')) ?? s.background;
  s.showVertices = q.get('v') !== '0';

  const cx = parseNumber(q.get('x'));
  const cy = parseNumber(q.get('y'));
  const span = parseNumber(q.get('span'));
  const view = cx !== undefined && cy !== undefined && span !== undefined && span > 0 ? { cx, cy, span } : null;

  return { settings: s, view };
}
