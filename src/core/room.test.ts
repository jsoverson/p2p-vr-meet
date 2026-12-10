import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_CONFIG, join, leave, relay, type Member } from './room';
import { MAX_ROOM_CAPACITY, type HelloMessage } from './protocol';

const hello = (sessionId: string, name = sessionId): HelloMessage => ({
  type: 'hello',
  sessionId,
  name,
});
const member = (sessionId: string, joinedAt: number): Member => ({
  sessionId,
  name: sessionId,
  joinedAt,
});

describe('join', () => {
  it('welcomes the first member with no peers', () => {
    const d = join([], hello('a'), DEFAULT_ROOM_CONFIG, 1);
    expect(d).toEqual({
      ok: true,
      member: member('a', 1),
      effects: [
        {
          to: 'a',
          msg: {
            type: 'welcome',
            self: { sessionId: 'a', name: 'a' },
            peers: [],
            roomConfig: DEFAULT_ROOM_CONFIG,
          },
        },
      ],
    });
  });

  it('lists existing peers in join order and announces the newcomer to each', () => {
    const d = join([member('c', 5), member('b', 2)], hello('z'), DEFAULT_ROOM_CONFIG, 9);
    if (!d.ok) throw new Error('expected ok');
    const [welcome, ...announcements] = d.effects;
    expect(welcome?.msg).toMatchObject({
      type: 'welcome',
      peers: [
        { sessionId: 'b', name: 'b' },
        { sessionId: 'c', name: 'c' },
      ],
    });
    expect(announcements).toEqual([
      { to: 'b', msg: { type: 'peer-joined', peer: { sessionId: 'z', name: 'z' } } },
      { to: 'c', msg: { type: 'peer-joined', peer: { sessionId: 'z', name: 'z' } } },
    ]);
  });

  it(`rejects the ${MAX_ROOM_CAPACITY + 1}th joiner with ROOM_FULL`, () => {
    const full = Array.from({ length: MAX_ROOM_CAPACITY }, (_, i) => member(`p${i}`, i));
    expect(join(full, hello('late'), DEFAULT_ROOM_CONFIG, 99)).toEqual({
      ok: false,
      code: 'ROOM_FULL',
    });
    expect(join(full.slice(1), hello('late'), DEFAULT_ROOM_CONFIG, 99).ok).toBe(true);
  });

  it('honors a lower configured capacity but never exceeds the hard cap', () => {
    const two = [member('a', 1), member('b', 2)];
    expect(join(two, hello('c'), { capacity: 2 }, 3)).toEqual({ ok: false, code: 'ROOM_FULL' });
    const eight = Array.from({ length: 8 }, (_, i) => member(`p${i}`, i));
    expect(join(eight, hello('x'), { capacity: 50 }, 9).ok).toBe(false);
  });

  it('rejects a duplicate sessionId', () => {
    expect(join([member('a', 1)], hello('a'), DEFAULT_ROOM_CONFIG, 2)).toEqual({
      ok: false,
      code: 'DUPLICATE_SESSION',
    });
  });
});

describe('leave', () => {
  it('tells every remaining member', () => {
    expect(leave([member('a', 1), member('b', 2)], 'gone')).toEqual([
      { to: 'a', msg: { type: 'peer-left', sessionId: 'gone' } },
      { to: 'b', msg: { type: 'peer-left', sessionId: 'gone' } },
    ]);
  });
});

describe('relay', () => {
  const members = [member('a', 1), member('b', 2)];
  const sig = {
    type: 'ice',
    to: 'b',
    candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 },
  } as const;

  it('forwards to the target with a from stamp', () => {
    expect(relay(members, 'a', sig)).toEqual([{ to: 'b', msg: { ...sig, from: 'a' } }]);
  });

  it('drops signals to unknown targets or to self', () => {
    expect(relay(members, 'a', { ...sig, to: 'nobody' })).toEqual([]);
    expect(relay(members, 'b', sig)).toEqual([]);
  });

  it('overrides a spoofed from field', () => {
    const spoofed = { ...sig, from: 'b' } as typeof sig;
    expect(relay(members, 'a', spoofed)[0]?.msg).toMatchObject({ from: 'a' });
  });
});
