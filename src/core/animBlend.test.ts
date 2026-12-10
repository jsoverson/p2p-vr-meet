import { describe, expect, it } from 'vitest';
import { IDLE_WEIGHTS, blendToward, type Weights } from './animBlend';

const sum = (w: Weights) => w.idle + w.walk + w.run;

describe('blendToward', () => {
  it('reaches the target after the blend time', () => {
    let w = IDLE_WEIGHTS;
    for (let i = 0; i < 11; i++) w = blendToward(w, 'walk', 0.02, 0.2);
    expect(w.walk).toBeCloseTo(1, 10);
    expect(w.idle).toBeCloseTo(0, 10);
    expect(w.run).toBeCloseTo(0, 10);
  });

  it('is partway and sums to 1 mid-blend', () => {
    const w = blendToward(IDLE_WEIGHTS, 'run', 0.05, 0.2);
    expect(w.run).toBeGreaterThan(0);
    expect(w.idle).toBeLessThan(1);
    expect(sum(w)).toBeCloseTo(1);
  });

  it('snaps with zero blend time and ignores negative dt', () => {
    expect(blendToward(IDLE_WEIGHTS, 'run', 0.01, 0)).toEqual({ idle: 0, walk: 0, run: 1 });
    expect(blendToward(IDLE_WEIGHTS, 'run', -1, 0.2)).toEqual(IDLE_WEIGHTS);
  });
});
