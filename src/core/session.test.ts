import { describe, expect, it } from 'vitest';
import { initialStatus, nextStatus } from './session';

const self = { sessionId: 'a', name: 'A' };
const welcome = {
  kind: 'message',
  msg: { type: 'welcome', self, peers: [], roomConfig: { capacity: 8 } },
} as const;
const roomFull = { kind: 'message', msg: { type: 'error', code: 'ROOM_FULL' } } as const;

describe('nextStatus', () => {
  it('moves connecting -> joined on welcome', () => {
    expect(nextStatus(initialStatus, welcome)).toEqual({ phase: 'joined', self });
  });

  it('moves to rejected on error and stays there after the socket closes', () => {
    const rejected = nextStatus(initialStatus, roomFull);
    expect(rejected).toEqual({ phase: 'rejected', code: 'ROOM_FULL' });
    expect(nextStatus(rejected, { kind: 'closed' })).toBe(rejected);
  });

  it('moves joined -> disconnected on close', () => {
    expect(nextStatus(nextStatus(initialStatus, welcome), { kind: 'closed' })).toEqual({
      phase: 'disconnected',
    });
  });

  it('ignores peer traffic', () => {
    const joined = nextStatus(initialStatus, welcome);
    const msg = { type: 'peer-left', sessionId: 'b' } as const;
    expect(nextStatus(joined, { kind: 'message', msg })).toBe(joined);
  });
});
