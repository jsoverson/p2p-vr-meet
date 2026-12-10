import type { Vec3 } from './pose';
import type { Body } from './movement';

export const THIRD_PERSON_DISTANCE = 3;
export const THIRD_PERSON_HEIGHT = 0.6;

/** Third-person camera position: behind and above the eyes, along the view yaw. */
export const thirdPersonEye = (body: Body, eyeHeight: number): Vec3 => [
  body.pos[0] - Math.sin(body.yaw) * THIRD_PERSON_DISTANCE,
  body.pos[1] + eyeHeight + THIRD_PERSON_HEIGHT,
  body.pos[2] - Math.cos(body.yaw) * THIRD_PERSON_DISTANCE,
];
