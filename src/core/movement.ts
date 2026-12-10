/**
 * Desktop locomotion: keys -> intent -> body. Babylon convention (left-handed, Y up):
 * yaw rotates about +Y, yaw 0 faces +Z, forward = (sin yaw, 0, cos yaw), right = (cos yaw, 0, -sin yaw).
 */
import type { Locomotion, Vec3 } from './pose';

export type Body = { readonly pos: Vec3; readonly yaw: number; readonly pitch: number };
/** forward and strafe are in [-1, 1]; strafe > 0 is to the right. */
export type MoveIntent = {
  readonly forward: number;
  readonly strafe: number;
  readonly run: boolean;
};
export type MoveParams = {
  readonly walkSpeed: number;
  readonly runSpeed: number;
  /** Room is a square centered on the origin. */
  readonly roomSize: number;
};

/** Keeps the body this far from the walls. */
export const BODY_RADIUS = 0.3;
export const MAX_PITCH = (85 * Math.PI) / 180;

const axis = (keys: ReadonlySet<string>, pos: string, neg: string) =>
  (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);

/** Maps pressed `KeyboardEvent.code`s to a movement intent. */
export const intentFromKeys = (keys: ReadonlySet<string>): MoveIntent => ({
  forward: axis(keys, 'KeyW', 'KeyS') || axis(keys, 'ArrowUp', 'ArrowDown'),
  strafe: axis(keys, 'KeyD', 'KeyA') || axis(keys, 'ArrowRight', 'ArrowLeft'),
  run: keys.has('ShiftLeft') || keys.has('ShiftRight'),
});

export const clampToRoom = (pos: Vec3, roomSize: number): Vec3 => {
  const half = Math.max(0, roomSize / 2 - BODY_RADIUS);
  const c = (v: number) => Math.min(half, Math.max(-half, v));
  return [c(pos[0]), pos[1], c(pos[2])];
};

/** Advances the body by `dt` seconds. Diagonal input is normalized so it is not faster. */
export const step = (
  body: Body,
  intent: MoveIntent,
  dt: number,
  params: MoveParams,
): { readonly body: Body; readonly locomotion: Locomotion } => {
  const len = Math.hypot(intent.forward, intent.strafe);
  if (len === 0 || dt <= 0) return { body, locomotion: 'idle' };

  const speed = intent.run ? params.runSpeed : params.walkSpeed;
  const f = (intent.forward / len) * speed * dt;
  const r = (intent.strafe / len) * speed * dt;
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  const pos = clampToRoom(
    [body.pos[0] + sin * f + cos * r, body.pos[1], body.pos[2] + cos * f - sin * r],
    params.roomSize,
  );
  return { body: { ...body, pos }, locomotion: intent.run ? 'run' : 'walk' };
};

/** Applies a mouse delta in pixels. Moving right turns right; moving up looks up unless inverted. */
export const look = (
  body: Body,
  dx: number,
  dy: number,
  sensitivity: number,
  invertY: boolean,
): Body => {
  const pitch = body.pitch + dy * sensitivity * (invertY ? -1 : 1);
  return {
    ...body,
    yaw: body.yaw + dx * sensitivity,
    pitch: Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch)),
  };
};
