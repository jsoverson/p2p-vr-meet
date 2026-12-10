import { describe, expect, it } from 'vitest';
import { decodeFrame, encodeFrame } from './syncFrame';
import type { Profile } from './avatarLook';

const profile: Profile = {
  avatar: 'Suit_Female',
  colors: { skin: '#aa8866', shirt: '#123456', pants: '#000000', hair: '#ffffff' },
};

describe('sync frames', () => {
  it('round-trips a profile', () => {
    expect(decodeFrame(encodeFrame({ kind: 'profile', profile }))).toEqual({
      kind: 'profile',
      profile,
    });
  });

  it('sanitizes bad fields and rejects unknown tags or junk', () => {
    const bad = new TextEncoder().encode(
      JSON.stringify({ avatar: 'Robot', colors: { skin: 'x' } }),
    );
    const framed = new Uint8Array([1, ...bad]).buffer;
    expect(decodeFrame(framed)?.profile.avatar).toBe('Casual_Male');
    expect(decodeFrame(new Uint8Array([9, 1, 2]).buffer)).toBeNull();
    expect(decodeFrame(new Uint8Array([1, 0x7b]).buffer)).toBeNull();
    expect(decodeFrame(new Uint8Array([1, ...new TextEncoder().encode('3')]).buffer)).toBeNull();
  });
});
