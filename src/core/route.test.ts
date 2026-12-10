import { describe, expect, it } from 'vitest';
import { parseRoute, roomHash } from './route';

describe('parseRoute', () => {
  it('parses room hashes and normalizes the code', () => {
    expect(parseRoute('#/room/abcdef')).toEqual({ name: 'room', code: 'ABCDEF' });
    expect(parseRoute(roomHash('XYZ234'))).toEqual({ name: 'room', code: 'XYZ234' });
  });

  it('falls back to the lobby', () => {
    for (const h of ['', '#/', '#/room/', '#/room/ABC', '#/room/OOOOOO', '#/other/ABCDEF'])
      expect(parseRoute(h)).toEqual({ name: 'lobby' });
  });
});
