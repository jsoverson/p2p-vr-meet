import { describe, expect, it } from 'vitest';
import {
  createSample,
  lerpAngle,
  pushSnapshot,
  sampleInto,
  wrapAngle,
  type SnapshotBuffer,
} from './interpolate';
import type { Pose } from './pose';

const pose = (seq: number, x: number, yaw = 0, extra: Partial<Pose> = {}): Pose => ({
  seq,
  root: { pos: [x, 0, 0], yaw },
  head: { pos: [x, 1.65, 0], rot: [0, 0, 0, 1] },
  hands: null,
  locomotion: 'idle',
  speaking: 0,
  ...extra,
});

const buffer = (...snaps: Array<[number, Pose]>): SnapshotBuffer =>
  snaps.reduce<SnapshotBuffer>((b, [t, p]) => pushSnapshot(b, { t, pose: p }), []);

describe('pushSnapshot', () => {
  it('drops stale or duplicate sequence numbers', () => {
    const b = buffer([0, pose(5, 0)], [50, pose(4, 9)], [60, pose(5, 9)]);
    expect(b.map((s) => s.pose.seq)).toEqual([5]);
  });

  it('accepts wraparound and keeps time monotonic', () => {
    const b = buffer([100, pose(65535, 0)], [90, pose(0, 1)]);
    expect(b.map((s) => [s.t, s.pose.seq])).toEqual([
      [100, 65535],
      [100, 0],
    ]);
  });

  it('caps the buffer length', () => {
    let b: SnapshotBuffer = [];
    for (let i = 0; i < 20; i++) b = pushSnapshot(b, { t: i, pose: pose(i, i) }, 4);
    expect(b.map((s) => s.pose.seq)).toEqual([16, 17, 18, 19]);
  });
});

describe('sampleInto', () => {
  const b = buffer([0, pose(1, 0, 0)], [100, pose(2, 10, 1, { locomotion: 'walk', speaking: 1 })]);

  it('returns false on an empty buffer', () => {
    expect(sampleInto(createSample(), [], 0)).toBe(false);
  });

  it('interpolates between surrounding snapshots', () => {
    const out = createSample();
    sampleInto(out, b, 25);
    expect(out.rootPos[0]).toBeCloseTo(2.5);
    expect(out.rootYaw).toBeCloseTo(0.25);
    expect(out.speaking).toBeCloseTo(0.25);
    expect(out.locomotion).toBe('idle');
    sampleInto(out, b, 75);
    expect(out.locomotion).toBe('walk');
  });

  it('clamps before the first and after the last snapshot', () => {
    const out = createSample();
    sampleInto(out, b, -50);
    expect(out.rootPos[0]).toBe(0);
    sampleInto(out, b, 500);
    expect(out.rootPos[0]).toBe(10);
  });

  it('keeps quaternions normalized and on the short arc', () => {
    const flipped = buffer(
      [0, pose(1, 0)],
      [100, pose(2, 0, 0, { head: { pos: [0, 0, 0], rot: [0, 0, 0, -1] } })],
    );
    const out = createSample();
    sampleInto(out, flipped, 50);
    expect(out.headRot.map((v) => Math.abs(v))).toEqual([0, 0, 0, 1]);
  });

  it('uses whichever snapshot has hands when only one does', () => {
    const hands = {
      left: { pos: [1, 1, 1] as const, rot: [0, 0, 0, 1] as const },
      right: { pos: [2, 2, 2] as const, rot: [0, 0, 0, 1] as const },
    };
    const mixed = buffer([0, pose(1, 0)], [100, pose(2, 0, 0, { hands })]);
    const out = createSample();
    sampleInto(out, mixed, 10);
    expect(out.leftPos).toEqual([1, 1, 1]);
    expect(out.hasHands).toBe(false);
    sampleInto(out, mixed, 90);
    expect(out.hasHands).toBe(true);
  });
});

describe('angles', () => {
  it('wraps into (-PI, PI]', () => {
    expect(wrapAngle(Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(3 * Math.PI + 0.5)).toBeCloseTo(-Math.PI + 0.5);
  });

  it('lerps across the +/-PI seam the short way', () => {
    const a = Math.PI - 0.1;
    const b = -Math.PI + 0.1;
    expect(Math.abs(lerpAngle(a, b, 0.5))).toBeCloseTo(Math.PI);
  });
});
