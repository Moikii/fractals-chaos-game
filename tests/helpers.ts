import type { Rng } from '../src/core/rng';

/** An Rng that returns the given values in order, cycling forever. */
export function sequenceRng(values: number[]): Rng {
  let i = 0;
  return () => values[i++ % values.length]!;
}
