import { describe, expect, it } from 'vitest';
import { FALLOFF_CURVES, gainAt, isOutOfRange } from './falloff';

const base = { fullRadius: 2, silenceRadius: 10 } as const;

describe('gainAt', () => {
  for (const curve of FALLOFF_CURVES) {
    const f = { ...base, curve };
    it(`${curve}: 1 inside full radius, 0 at and past silence radius`, () => {
      expect(gainAt(0, f)).toBe(1);
      expect(gainAt(2, f)).toBe(1);
      expect(gainAt(10, f)).toBe(0);
      expect(gainAt(50, f)).toBe(0);
    });

    it(`${curve}: decreases monotonically and stays in [0, 1]`, () => {
      let prev = 1;
      for (let d = 2; d <= 10; d += 0.25) {
        const g = gainAt(d, f);
        expect(g).toBeLessThanOrEqual(prev);
        expect(g).toBeGreaterThanOrEqual(0);
        prev = g;
      }
    });
  }

  it('orders curves at the midpoint: inverse and exponential fall faster than linear', () => {
    const mid = (curve: (typeof FALLOFF_CURVES)[number]) => gainAt(6, { ...base, curve });
    expect(mid('linear')).toBeCloseTo(0.5);
    expect(mid('inverse')).toBeLessThan(mid('linear'));
    expect(mid('exponential')).toBeLessThan(mid('linear'));
  });

  it('acts as a hard cutoff when silence radius is not beyond full radius', () => {
    const f = { fullRadius: 5, silenceRadius: 5, curve: 'linear' } as const;
    expect(gainAt(5, f)).toBe(1);
    expect(gainAt(5.01, f)).toBe(0);
  });
});

describe('isOutOfRange', () => {
  it('is true at or past the silence radius', () => {
    const f = { ...base, curve: 'linear' } as const;
    expect(isOutOfRange(9.9, f)).toBe(false);
    expect(isOutOfRange(10, f)).toBe(true);
  });
});
