import { describe, expect, it } from 'vitest';
import { HEAD_LENGTH_RATIO, SHAPE_SIZE, boundingRadius, routeArrow } from './arrowRoute';

const unit = [1, 1, 1] as const;
const near = (a: readonly number[], b: readonly number[]) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!));

describe('routeArrow', () => {
  it('runs between sphere surfaces along the center line', () => {
    const r = routeArrow({ pos: [0, 1, 0], scale: unit }, { pos: [4, 1, 0], scale: unit }, 0.025)!;
    const rad = SHAPE_SIZE / 2;
    near(r.start, [rad, 1, 0]);
    near(r.tip, [4 - rad, 1, 0]);
    near(r.dir, [1, 0, 0]);
    expect(r.headLength).toBeCloseTo(0.025 * HEAD_LENGTH_RATIO);
    expect(r.shaftLength + r.headLength).toBeCloseTo(4 - 2 * rad);
    near(r.shaftEnd, [4 - rad - r.headLength, 1, 0]);
  });

  it('accounts for scale', () => {
    expect(boundingRadius([1, 3, 2])).toBeCloseTo((SHAPE_SIZE / 2) * 3);
    const r = routeArrow(
      { pos: [0, 0, 0], scale: [2, 2, 2] },
      { pos: [0, 0, 5], scale: unit },
      0.01,
    )!;
    near(r.start, [0, 0, SHAPE_SIZE]);
  });

  it('shrinks the head on short arrows and returns null when shapes overlap', () => {
    const short = routeArrow(
      { pos: [0, 0, 0], scale: unit },
      { pos: [0.6, 0, 0], scale: unit },
      0.05,
    )!;
    expect(short.headLength).toBeCloseTo(0.05);
    expect(
      routeArrow({ pos: [0, 0, 0], scale: unit }, { pos: [0.4, 0, 0], scale: unit }, 0.01),
    ).toBeNull();
    expect(
      routeArrow({ pos: [1, 1, 1], scale: unit }, { pos: [1, 1, 1], scale: unit }, 0.01),
    ).toBeNull();
  });
});
