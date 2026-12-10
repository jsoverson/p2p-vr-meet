import { describe, expect, it } from 'vitest';
import { POSE_BYTES, decodePose, encodePose, isNewerSeq, normalizeQuat, type Pose } from './pose';

const q = normalizeQuat([0.1, 0.7, -0.2, 0.68]);

const desktop: Pose = {
  seq: 42,
  root: { pos: [1.5, 0, -3.25], yaw: 1.2 },
  head: { pos: [1.5, 1.65, -3.25], rot: q },
  hands: null,
  locomotion: 'walk',
  speaking: 0.5,
};

const vr: Pose = {
  ...desktop,
  seq: 65535,
  hands: {
    left: { pos: [1.2, 1.1, -3], rot: [0, 0, 0, 1] },
    right: { pos: [1.8, 1.1, -3], rot: normalizeQuat([0.5, 0.5, 0.5, 0.5]) },
  },
  locomotion: 'run',
  speaking: 1,
};

const expectPoseClose = (a: Pose, b: Pose) => {
  expect(a.seq).toBe(b.seq);
  expect(a.locomotion).toBe(b.locomotion);
  expect(a.hands === null).toBe(b.hands === null);
  expect(a.root.yaw).toBeCloseTo(b.root.yaw, 5);
  expect(a.speaking).toBeCloseTo(b.speaking, 2);
  const flat = (p: Pose) => [
    ...p.root.pos,
    ...p.head.pos,
    ...p.head.rot,
    ...(p.hands
      ? [...p.hands.left.pos, ...p.hands.left.rot, ...p.hands.right.pos, ...p.hands.right.rot]
      : []),
  ];
  flat(a).forEach((v, i) => expect(v).toBeCloseTo(flat(b)[i]!, 3));
};

describe('pose codec', () => {
  it(`encodes to ${POSE_BYTES} bytes`, () => {
    expect(encodePose(desktop).byteLength).toBe(POSE_BYTES);
  });

  it('round-trips desktop and VR poses', () => {
    for (const p of [desktop, vr]) expectPoseClose(decodePose(encodePose(p))!, p);
  });

  it('wraps seq into u16 and clamps speaking', () => {
    const d = decodePose(encodePose({ ...desktop, seq: 65536 + 7, speaking: 3 }))!;
    expect(d.seq).toBe(7);
    expect(d.speaking).toBe(1);
  });

  it('decodes normalized quaternions', () => {
    const r = decodePose(encodePose(desktop))!.head.rot;
    expect(Math.hypot(...r)).toBeCloseTo(1, 6);
  });

  it('rejects wrong size, version, or non-finite values', () => {
    expect(decodePose(new ArrayBuffer(3))).toBeNull();
    const badVersion = encodePose(desktop);
    new DataView(badVersion).setUint8(0, 99);
    expect(decodePose(badVersion)).toBeNull();
    const nan = encodePose(desktop);
    new DataView(nan).setFloat32(4, NaN, true);
    expect(decodePose(nan)).toBeNull();
    const badLoco = encodePose(desktop);
    new DataView(badLoco).setUint8(1, 0b110);
    expect(decodePose(badLoco)).toBeNull();
  });
});

describe('isNewerSeq', () => {
  it('orders sequence numbers across wraparound', () => {
    expect(isNewerSeq(2, 1)).toBe(true);
    expect(isNewerSeq(1, 2)).toBe(false);
    expect(isNewerSeq(1, 1)).toBe(false);
    expect(isNewerSeq(0, 65535)).toBe(true);
    expect(isNewerSeq(65535, 0)).toBe(false);
  });
});
