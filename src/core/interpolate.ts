/**
 * Snapshot interpolation for remote avatars. Poses arrive ~20 Hz over an unreliable channel;
 * we render each remote avatar `INTERP_DELAY_MS` in the past and blend between the two
 * snapshots around that time.
 */
import { isNewerSeq, type Locomotion, type Pose, type Quat, type Vec3 } from './pose';

/** Two packet intervals at 20 Hz, so one lost packet does not cause a stall. */
export const INTERP_DELAY_MS = 100;
export const MAX_SNAPSHOTS = 8;

export type Snapshot = { readonly t: number; readonly pose: Pose };
export type SnapshotBuffer = readonly Snapshot[];

/** Appends a snapshot if it is newer than the last one; keeps at most `max`. */
export const pushSnapshot = (
  buf: SnapshotBuffer,
  snap: Snapshot,
  max: number = MAX_SNAPSHOTS,
): SnapshotBuffer => {
  const last = buf[buf.length - 1];
  if (last && !isNewerSeq(snap.pose.seq, last.pose.seq)) return buf;
  const t = last ? Math.max(snap.t, last.t) : snap.t;
  return [...buf, { t, pose: snap.pose }].slice(-max);
};

/** Mutable render-side pose, reused every frame to avoid allocation. */
export type PoseSample = {
  rootPos: [number, number, number];
  rootYaw: number;
  headPos: [number, number, number];
  headRot: [number, number, number, number];
  leftPos: [number, number, number];
  leftRot: [number, number, number, number];
  rightPos: [number, number, number];
  rightRot: [number, number, number, number];
  hasHands: boolean;
  locomotion: Locomotion;
  speaking: number;
};

export const createSample = (): PoseSample => ({
  rootPos: [0, 0, 0],
  rootYaw: 0,
  headPos: [0, 0, 0],
  headRot: [0, 0, 0, 1],
  leftPos: [0, 0, 0],
  leftRot: [0, 0, 0, 1],
  rightPos: [0, 0, 0],
  rightRot: [0, 0, 0, 1],
  hasHands: false,
  locomotion: 'idle',
  speaking: 0,
});

const TAU = Math.PI * 2;

/** Wraps an angle to (-PI, PI]. */
export const wrapAngle = (a: number): number => {
  const w = (((a + Math.PI) % TAU) + TAU) % TAU;
  return w === 0 ? Math.PI : w - Math.PI;
};

export const lerpAngle = (a: number, b: number, t: number): number =>
  wrapAngle(a + wrapAngle(b - a) * t);

const lerpVec3Into = (out: number[], a: Vec3, b: Vec3, t: number) => {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
};

/** Normalized lerp along the shorter arc. Accurate enough for the small steps between packets. */
const nlerpQuatInto = (out: number[], a: Quat, b: Quat, t: number) => {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  let len = 0;
  for (let i = 0; i < 4; i++) {
    const v = a[i]! + (b[i]! * sign - a[i]!) * t;
    out[i] = v;
    len += v * v;
  }
  len = Math.sqrt(len) || 1;
  for (let i = 0; i < 4; i++) out[i] = out[i]! / len;
};

const IDENTITY_HAND = { pos: [0, 0, 0] as Vec3, rot: [0, 0, 0, 1] as Quat };

/**
 * Writes the pose at `renderTime` into `out`. Holds the newest snapshot rather than
 * extrapolating past it. Returns false (leaving `out` untouched) if the buffer is empty.
 */
export const sampleInto = (out: PoseSample, buf: SnapshotBuffer, renderTime: number): boolean => {
  const first = buf[0];
  if (!first) return false;

  let a = first;
  let b = first;
  for (let i = 1; i < buf.length; i++) {
    const s = buf[i]!;
    b = s;
    if (s.t >= renderTime) break;
    a = s;
  }
  const span = b.t - a.t;
  const t = span > 0 ? Math.min(1, Math.max(0, (renderTime - a.t) / span)) : 1;
  const pa = a.pose;
  const pb = b.pose;
  const near = t < 0.5 ? pa : pb;

  lerpVec3Into(out.rootPos, pa.root.pos, pb.root.pos, t);
  out.rootYaw = lerpAngle(pa.root.yaw, pb.root.yaw, t);
  lerpVec3Into(out.headPos, pa.head.pos, pb.head.pos, t);
  nlerpQuatInto(out.headRot, pa.head.rot, pb.head.rot, t);

  const la = pa.hands ?? pb.hands;
  const lb = pb.hands ?? pa.hands;
  lerpVec3Into(
    out.leftPos,
    la?.left.pos ?? IDENTITY_HAND.pos,
    lb?.left.pos ?? IDENTITY_HAND.pos,
    t,
  );
  nlerpQuatInto(
    out.leftRot,
    la?.left.rot ?? IDENTITY_HAND.rot,
    lb?.left.rot ?? IDENTITY_HAND.rot,
    t,
  );
  lerpVec3Into(
    out.rightPos,
    la?.right.pos ?? IDENTITY_HAND.pos,
    lb?.right.pos ?? IDENTITY_HAND.pos,
    t,
  );
  nlerpQuatInto(
    out.rightRot,
    la?.right.rot ?? IDENTITY_HAND.rot,
    lb?.right.rot ?? IDENTITY_HAND.rot,
    t,
  );

  out.hasHands = near.hands !== null;
  out.locomotion = near.locomotion;
  out.speaking = pa.speaking + (pb.speaking - pa.speaking) * t;
  return true;
};
