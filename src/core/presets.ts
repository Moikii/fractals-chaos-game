import type { Vec2 } from './geometry';
import type { Rng } from './rng';

/**
 * Vertices of a regular n-gon centered on the origin (y axis pointing up).
 * The default rotation puts the first vertex at the top.
 */
export function regularPolygon(n: number, radius = 1, rotation = Math.PI / 2): Vec2[] {
  return Array.from({ length: n }, (_, i) => {
    const angle = rotation + (2 * Math.PI * i) / n;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
}

/** n random vertices in the square [-1, 1]². */
export function randomVertices(n: number, rng: Rng): Vec2[] {
  return Array.from({ length: n }, () => ({ x: rng() * 2 - 1, y: rng() * 2 - 1 }));
}
