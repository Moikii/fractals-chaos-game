import type { Bounds, Vec2 } from '../core/geometry';

/**
 * Maps world coordinates (y up) to screen pixels (y down).
 *
 * Points are always generated in world space; zooming and panning only change
 * this mapping. That keeps full float64 precision for deep zooms and avoids
 * mutating the fractal's defining points.
 */
export class View {
  /** World coordinate shown at the centre of the screen. */
  cx = 0;
  cy = 0;
  /** Pixels per world unit. */
  scale = 100;
  /** Screen size in (device) pixels. */
  width = 1;
  height = 1;

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  toScreenX(x: number): number {
    return this.width / 2 + (x - this.cx) * this.scale;
  }

  toScreenY(y: number): number {
    return this.height / 2 - (y - this.cy) * this.scale;
  }

  toWorld(sx: number, sy: number): Vec2 {
    return {
      x: this.cx + (sx - this.width / 2) / this.scale,
      y: this.cy - (sy - this.height / 2) / this.scale,
    };
  }

  /** Centre `bounds` on screen and scale it to fit, leaving `padding` (fraction) free on each side. */
  fit(bounds: Bounds, padding = 0.05): void {
    const w = Math.max(bounds.maxX - bounds.minX, 1e-9);
    const h = Math.max(bounds.maxY - bounds.minY, 1e-9);
    const usable = 1 - 2 * padding;
    this.cx = (bounds.minX + bounds.maxX) / 2;
    this.cy = (bounds.minY + bounds.maxY) / 2;
    this.scale = Math.min((this.width * usable) / w, (this.height * usable) / h);
  }

  /** Zoom by `factor` while keeping the world point under (sx, sy) fixed on screen. */
  zoomAt(sx: number, sy: number, factor: number): void {
    const anchor = this.toWorld(sx, sy);
    this.scale *= factor;
    this.cx = anchor.x - (sx - this.width / 2) / this.scale;
    this.cy = anchor.y + (sy - this.height / 2) / this.scale;
  }

  /** Move the view by a screen-space delta (e.g. a mouse drag). */
  panBy(dx: number, dy: number): void {
    this.cx -= dx / this.scale;
    this.cy += dy / this.scale;
  }
}
