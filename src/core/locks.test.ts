import { describe, expect, it } from 'vitest';
import { canGrab, holderColor, locksByShape, mustRelease } from './locks';
import { PALETTE } from './roomDoc';

const st = (sessionId: string, heldShapeId?: string) => ({
  sessionId,
  name: sessionId,
  heldShapeId,
});

describe('locksByShape', () => {
  it('maps held shapes to other holders, ignoring self and junk', () => {
    const locks = locksByShape([st('a', 's1'), st('me', 's2'), st('b'), null, { x: 1 }], 'me');
    expect([...locks.keys()]).toEqual(['s1']);
    expect(locks.get('s1')).toMatchObject({ sessionId: 'a', name: 'a' });
  });

  it('picks the lowest sessionId on contention', () => {
    expect(locksByShape([st('c', 's'), st('b', 's')], 'me').get('s')?.sessionId).toBe('b');
  });
});

describe('canGrab / mustRelease', () => {
  it('blocks grabbing a shape someone else holds', () => {
    expect(canGrab([st('a', 's')], 'me', 's')).toBe(false);
    expect(canGrab([st('a', 'other')], 'me', 's')).toBe(true);
    expect(canGrab([st('me', 's')], 'me', 's')).toBe(true);
  });

  it('makes the higher sessionId yield after a simultaneous grab', () => {
    const states = [st('a', 's'), st('b', 's')];
    expect(mustRelease(states, 'b', 's')).toBe(true);
    expect(mustRelease(states, 'a', 's')).toBe(false);
  });
});

describe('holderColor', () => {
  it('is stable and from the palette', () => {
    expect(holderColor('abc')).toBe(holderColor('abc'));
    expect(PALETTE).toContain(holderColor('xyz'));
  });
});
