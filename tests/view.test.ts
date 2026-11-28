import { describe, expect, it } from 'vitest';
import { View } from '../src/render/view';

function makeView(): View {
  const v = new View();
  v.resize(800, 600);
  v.cx = 1;
  v.cy = -2;
  v.scale = 50;
  return v;
}

describe('View', () => {
  it('maps the view centre to the screen centre, with y pointing up', () => {
    const v = makeView();
    expect(v.toScreenX(1)).toBe(400);
    expect(v.toScreenY(-2)).toBe(300);
    expect(v.toScreenY(-1)).toBeLessThan(300); // larger world y → higher on screen
  });

  it('round-trips between world and screen coordinates', () => {
    const v = makeView();
    const w = v.toWorld(123, 456);
    expect(v.toScreenX(w.x)).toBeCloseTo(123);
    expect(v.toScreenY(w.y)).toBeCloseTo(456);
  });

  it('keeps the point under the cursor fixed while zooming', () => {
    const v = makeView();
    const before = v.toWorld(650, 120);
    v.zoomAt(650, 120, 3.7);
    const after = v.toWorld(650, 120);
    expect(after.x).toBeCloseTo(before.x, 12);
    expect(after.y).toBeCloseTo(before.y, 12);
    expect(v.scale).toBeCloseTo(185);
  });

  it('pans so that content follows the mouse', () => {
    const v = makeView();
    const sx = v.toScreenX(0);
    const sy = v.toScreenY(0);
    v.panBy(30, -20);
    expect(v.toScreenX(0)).toBeCloseTo(sx + 30);
    expect(v.toScreenY(0)).toBeCloseTo(sy - 20);
  });

  it('fits bounds into the screen, limited by the tighter axis', () => {
    const v = new View();
    v.resize(1000, 500);
    v.fit({ minX: -1, minY: -1, maxX: 1, maxY: 1 }, 0);
    expect(v.cx).toBe(0);
    expect(v.cy).toBe(0);
    expect(v.scale).toBe(250); // height 500 / world height 2
  });
});
