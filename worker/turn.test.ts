import { describe, expect, it } from 'vitest';
import { iceServers } from './turn';

describe('iceServers', () => {
  it('splits comma-separated STUN urls', () => {
    expect(iceServers({ STUN_URLS: 'stun:a:1, stun:b:2' })).toEqual([
      { urls: ['stun:a:1', 'stun:b:2'] },
    ]);
  });

  it('returns no servers when unset', () => {
    expect(iceServers({})).toEqual([]);
    expect(iceServers({ STUN_URLS: ' ' })).toEqual([]);
  });
});
