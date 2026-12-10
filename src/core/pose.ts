/**
 * Avatar pose packet for the unreliable `pose` data channel (SPEC.md section 4).
 *
 * Layout (little-endian, fixed size):
 *   u8  version
 *   u8  flags        bit 0: hands tracked (VR); bits 1-2: locomotion
 *   u16 seq          wraps; receivers drop stale packets
 *   f32 root x, y, z, yaw
 *   f32 head x, y, z; i16 head quat x, y, z, w
 *   f32 left hand x, y, z; i16 quat x, y, z, w
 *   f32 right hand x, y, z; i16 quat x, y, z, w
 *   u8  speaking level (0..255 maps to 0..1)
 */

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];
export type Transform = { readonly pos: Vec3; readonly rot: Quat };

export const LOCOMOTION = ['idle', 'walk', 'run'] as const;
export type Locomotion = (typeof LOCOMOTION)[number];

export type Pose = {
  readonly seq: number;
  readonly root: { readonly pos: Vec3; readonly yaw: number };
  readonly head: Transform;
  /** Null when hands are not tracked (desktop). */
  readonly hands: { readonly left: Transform; readonly right: Transform } | null;
  readonly locomotion: Locomotion;
  /** 0..1 */
  readonly speaking: number;
};

export const POSE_VERSION = 1;
const TRANSFORM_BYTES = 3 * 4 + 4 * 2;
export const POSE_BYTES = 4 + 4 * 4 + TRANSFORM_BYTES * 3 + 1;

const QUAT_SCALE = 32767;
const FLAG_HANDS = 1;
const LOCO_SHIFT = 1;
const LOCO_MASK = 0b11;

const IDENTITY: Transform = { pos: [0, 0, 0], rot: [0, 0, 0, 1] };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const writeTransform = (view: DataView, offset: number, t: Transform): number => {
  t.pos.forEach((v, i) => view.setFloat32(offset + i * 4, v, true));
  t.rot.forEach((v, i) =>
    view.setInt16(offset + 12 + i * 2, Math.round(clamp(v, -1, 1) * QUAT_SCALE), true),
  );
  return offset + TRANSFORM_BYTES;
};

const readTransform = (view: DataView, offset: number): Transform => ({
  pos: [
    view.getFloat32(offset, true),
    view.getFloat32(offset + 4, true),
    view.getFloat32(offset + 8, true),
  ],
  rot: normalizeQuat([
    view.getInt16(offset + 12, true) / QUAT_SCALE,
    view.getInt16(offset + 14, true) / QUAT_SCALE,
    view.getInt16(offset + 16, true) / QUAT_SCALE,
    view.getInt16(offset + 18, true) / QUAT_SCALE,
  ]),
});

export const normalizeQuat = (q: Quat): Quat => {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  return len === 0 ? [0, 0, 0, 1] : [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
};

export const encodePose = (pose: Pose): ArrayBuffer => {
  const buf = new ArrayBuffer(POSE_BYTES);
  const view = new DataView(buf);
  const loco = LOCOMOTION.indexOf(pose.locomotion);
  view.setUint8(0, POSE_VERSION);
  view.setUint8(1, (pose.hands ? FLAG_HANDS : 0) | ((loco & LOCO_MASK) << LOCO_SHIFT));
  view.setUint16(2, pose.seq & 0xffff, true);
  [...pose.root.pos, pose.root.yaw].forEach((v, i) => view.setFloat32(4 + i * 4, v, true));
  let o = writeTransform(view, 20, pose.head);
  o = writeTransform(view, o, pose.hands?.left ?? IDENTITY);
  o = writeTransform(view, o, pose.hands?.right ?? IDENTITY);
  view.setUint8(o, Math.round(clamp(pose.speaking, 0, 1) * 255));
  return buf;
};

/** Returns null for packets of the wrong size or version, or with non-finite numbers. */
export const decodePose = (buf: ArrayBuffer): Pose | null => {
  if (buf.byteLength !== POSE_BYTES) return null;
  const view = new DataView(buf);
  if (view.getUint8(0) !== POSE_VERSION) return null;
  const flags = view.getUint8(1);
  const loco = LOCOMOTION[(flags >> LOCO_SHIFT) & LOCO_MASK];
  if (!loco) return null;

  const f = (o: number) => view.getFloat32(o, true);
  const root = { pos: [f(4), f(8), f(12)] as Vec3, yaw: f(16) };
  const head = readTransform(view, 20);
  const left = readTransform(view, 20 + TRANSFORM_BYTES);
  const right = readTransform(view, 20 + TRANSFORM_BYTES * 2);
  const finite = [...root.pos, root.yaw, ...head.pos, ...left.pos, ...right.pos].every(
    Number.isFinite,
  );
  if (!finite) return null;

  return {
    seq: view.getUint16(2, true),
    root,
    head,
    hands: flags & FLAG_HANDS ? { left, right } : null,
    locomotion: loco,
    speaking: view.getUint8(POSE_BYTES - 1) / 255,
  };
};

/** True if `seq` is newer than `prev`, treating the u16 counter as wrapping. */
export const isNewerSeq = (seq: number, prev: number): boolean => {
  const diff = (seq - prev) & 0xffff;
  return diff !== 0 && diff < 0x8000;
};
