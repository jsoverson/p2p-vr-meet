import { describe, expect, it } from 'vitest';
import { gridLines, thirdPersonEye, THIRD_PERSON_DISTANCE } from './environment';

describe('gridLines', () => {
  it('covers the room edge to edge in both directions', () => {
    const lines = gridLines(4, 1);
    expect(lines).toHaveLength(10);
    expect(lines[0]).toEqual([
      [-2, 0, -2],
      [-2, 0, 2],
    ]);
    expect(lines.at(-1)).toEqual([
      [-2, 0, 2],
      [2, 0, 2],
    ]);
  });
});

describe('thirdPersonEye', () => {
  it('sits behind the body along its yaw', () => {
    const e = thirdPersonEye({ pos: [0, 0, 0], yaw: 0, pitch: 0 }, 1.65);
    expect(e[0]).toBeCloseTo(0);
    expect(e[2]).toBeCloseTo(-THIRD_PERSON_DISTANCE);
    expect(e[1]).toBeGreaterThan(1.65);
  });
});
