import { describe, expect, it } from 'vitest';
import { defaultSettings, type Settings } from '../src/state/settings';
import { decodeState, encodeState } from '../src/state/url';

function roundTrip(settings: Settings, view: { cx: number; cy: number; span: number } | null = null) {
  return decodeState(encodeState(settings, view));
}

describe('URL state', () => {
  it('encodes default settings as an empty query', () => {
    expect(encodeState(defaultSettings(), null)).toBe('');
    expect(decodeState('')).toEqual({ settings: defaultSettings(), view: null });
  });

  it('round-trips chaos game settings', () => {
    const s: Settings = {
      ...defaultSettings(),
      shape: 'pentagon',
      ratio: 0.618034,
      rule: 'no-neighbor',
      totalPoints: 5_000_000,
      animate: true,
      speed: 70,
      style: 'dots',
      colorMode: 'vertex',
      gamma: 0.85,
      color: '#12abef',
      background: '#ffffff',
      showVertices: false,
    };
    expect(roundTrip(s).settings).toEqual(s);
  });

  it('round-trips random vertices via their seed', () => {
    const s: Settings = { ...defaultSettings(), shape: 'random', randomCount: 7, randomSeed: 3_141_592_653 };
    expect(roundTrip(s).settings).toEqual(s);
  });

  it('round-trips custom vertices', () => {
    const s: Settings = {
      ...defaultSettings(),
      shape: 'custom',
      customVertices: [
        { x: -0.5, y: 0.25 },
        { x: 0.123456789, y: -0.987654321 },
        { x: 1e-7, y: 3 },
      ],
    };
    expect(roundTrip(s).settings.customVertices).toEqual(s.customVertices);
  });

  it('stores IFS presets by name and edited maps in full', () => {
    const preset: Settings = { ...defaultSettings(), shape: 'ifs', ifsPreset: 'dragon' };
    const presetQuery = encodeState(preset, null);
    expect(presetQuery).toContain('ifs=dragon');
    expect(presetQuery).not.toContain('maps=');
    expect(decodeState(presetQuery).settings.ifsMaps).toHaveLength(2);

    const custom: Settings = {
      ...defaultSettings(),
      shape: 'ifs',
      ifsPreset: 'custom',
      ifsMaps: [
        { a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0, p: 1 },
        { a: 0.5, b: 0.1, c: -0.1, d: 0.5, e: 0.5, f: 0.25, p: 2 },
      ],
    };
    expect(roundTrip(custom).settings).toEqual(custom);
  });

  it('round-trips the view with high precision for deep zooms', () => {
    const view = { cx: 0.123456789012345, cy: -0.5, span: 1.5e-9 };
    const decoded = roundTrip(defaultSettings(), view).view!;
    expect(decoded.cx).toBeCloseTo(view.cx, 14);
    expect(decoded.cy).toBe(view.cy);
    expect(decoded.span).toBeCloseTo(view.span, 15);
  });

  it('produces readable links', () => {
    const s: Settings = {
      ...defaultSettings(),
      shape: 'custom',
      customVertices: [
        { x: 0, y: 1 },
        { x: 1, y: 0 },
      ],
    };
    expect(encodeState(s, null)).toBe('s=custom&pts=0,1;1,0');
  });

  it('ignores or clamps invalid values instead of failing', () => {
    const { settings, view } = decodeState(
      's=hexagram&r=7&rule=sometimes&n=-5&g=abc&c=red&k=99&pts=1,2;3&ifs=custom&col=banana&maps=1,2&x=1&y=2',
    );
    const d = defaultSettings();
    expect(settings.shape).toBe(d.shape);
    expect(settings.ratio).toBe(1); // clamped to the maximum
    expect(settings.rule).toBe(d.rule);
    expect(settings.totalPoints).toBe(1_000); // clamped to the minimum
    expect(settings.gamma).toBe(d.gamma);
    expect(settings.colorMode).toBe(d.colorMode);
    expect(settings.color).toBe(d.color);
    expect(settings.randomCount).toBe(12);
    expect(settings.customVertices).toEqual([]); // malformed row
    expect(settings.ifsPreset).toBe('fern'); // malformed maps
    expect(view).toBeNull(); // span missing
  });
});
