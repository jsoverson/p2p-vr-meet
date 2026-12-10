import type { Vec3 } from './pose';
import type { Body } from './movement';

/** Line segments for a square floor grid centered on the origin. */
export const gridLines = (size: number, spacing: number): ReadonlyArray<readonly [Vec3, Vec3]> => {
  const half = size / 2;
  const n = Math.max(1, Math.floor(size / spacing));
  return Array.from({ length: n + 1 }, (_, i) => -half + (i * size) / n).flatMap((v) => [
    [
      [v, 0, -half],
      [v, 0, half],
    ] as const,
    [
      [-half, 0, v],
      [half, 0, v],
    ] as const,
  ]);
};

export const THIRD_PERSON_DISTANCE = 3;
export const THIRD_PERSON_HEIGHT = 0.6;

/** Third-person camera position: behind and above the eyes, along the view yaw. */
export const thirdPersonEye = (body: Body, eyeHeight: number): Vec3 => [
  body.pos[0] - Math.sin(body.yaw) * THIRD_PERSON_DISTANCE,
  body.pos[1] + eyeHeight + THIRD_PERSON_HEIGHT,
  body.pos[2] - Math.cos(body.yaw) * THIRD_PERSON_DISTANCE,
];
