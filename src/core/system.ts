/**
 * Anything that produces an endless sequence of points in world space.
 * After each `step()` the new point is available in `x` / `y`.
 *
 * Kept deliberately minimal (no allocation per step) because the renderer
 * calls `step()` millions of times per second.
 */
export interface PointSystem {
  readonly x: number;
  readonly y: number;
  readonly index: number;
  step(): void;
}
