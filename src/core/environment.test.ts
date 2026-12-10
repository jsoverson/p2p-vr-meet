import { describe, expect, it } from 'vitest';
import { thirdPersonEye, THIRD_PERSON_DISTANCE } from './environment';

describe('thirdPersonEye', () => {
  it('sits behind the body along its yaw', () => {
    const e = thirdPersonEye({ pos: [0, 0, 0], yaw: 0, pitch: 0 }, 1.65);
    expect(e[0]).toBeCloseTo(0);
    expect(e[2]).toBeCloseTo(-THIRD_PERSON_DISTANCE);
    expect(e[1]).toBeGreaterThan(1.65);
  });
});
