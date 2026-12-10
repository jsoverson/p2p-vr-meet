import { describe, expect, it } from 'vitest';
import {
  BODY_RADIUS,
  MAX_PITCH,
  clampToRoom,
  intentFromKeys,
  look,
  step,
  type Body,
} from './movement';

const params = { walkSpeed: 2, runSpeed: 4, roomSize: 30 };
const origin: Body = { pos: [0, 0, 0], yaw: 0, pitch: 0 };
const keys = (...k: string[]) => new Set(k);

const expectPos = (b: Body, x: number, z: number) => {
  expect(b.pos[0]).toBeCloseTo(x);
  expect(b.pos[2]).toBeCloseTo(z);
};

describe('intentFromKeys', () => {
  it('maps WASD, arrows and shift', () => {
    expect(intentFromKeys(keys('KeyW', 'KeyD', 'ShiftLeft'))).toEqual({
      forward: 1,
      strafe: 1,
      run: true,
    });
    expect(intentFromKeys(keys('KeyW', 'KeyS'))).toMatchObject({ forward: 0 });
    expect(intentFromKeys(keys('ArrowDown', 'ArrowLeft'))).toEqual({
      forward: -1,
      strafe: -1,
      run: false,
    });
  });
});

describe('step', () => {
  it('stays idle with no input', () => {
    const r = step(origin, intentFromKeys(keys()), 1, params);
    expect(r).toEqual({ body: origin, locomotion: 'idle' });
  });

  it('walks forward along +Z at yaw 0 and +X at yaw 90deg', () => {
    expectPos(step(origin, intentFromKeys(keys('KeyW')), 1, params).body, 0, 2);
    const turned = { ...origin, yaw: Math.PI / 2 };
    expectPos(step(turned, intentFromKeys(keys('KeyW')), 1, params).body, 2, 0);
  });

  it('strafes right along +X at yaw 0', () => {
    expectPos(step(origin, intentFromKeys(keys('KeyD')), 1, params).body, 2, 0);
  });

  it('runs with shift and normalizes diagonals', () => {
    const r = step(origin, intentFromKeys(keys('KeyW', 'KeyD', 'ShiftLeft')), 1, params);
    expect(r.locomotion).toBe('run');
    expect(Math.hypot(r.body.pos[0], r.body.pos[2])).toBeCloseTo(4);
  });

  it('stops at the walls', () => {
    const r = step(origin, intentFromKeys(keys('KeyW')), 100, params);
    expect(r.body.pos[2]).toBeCloseTo(15 - BODY_RADIUS);
  });
});

describe('clampToRoom', () => {
  it('clamps x and z, leaves y', () => {
    expect(clampToRoom([-50, 3, 50], 10)).toEqual([-5 + BODY_RADIUS, 3, 5 - BODY_RADIUS]);
  });
});

describe('look', () => {
  it('turns right on positive dx and respects invertY', () => {
    expect(look(origin, 100, 0, 0.01, false).yaw).toBeCloseTo(1);
    expect(look(origin, 0, 10, 0.01, false).pitch).toBeCloseTo(0.1);
    expect(look(origin, 0, 10, 0.01, true).pitch).toBeCloseTo(-0.1);
  });

  it('clamps pitch', () => {
    expect(look(origin, 0, 1e6, 0.01, false).pitch).toBe(MAX_PITCH);
    expect(look(origin, 0, -1e6, 0.01, false).pitch).toBe(-MAX_PITCH);
  });
});
