import { describe, expect, it } from 'vitest';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomCodeFromBytes,
} from './roomCode';

describe('room code alphabet', () => {
  it('excludes ambiguous characters', () => {
    for (const c of '0O1IL') expect(ROOM_CODE_ALPHABET).not.toContain(c);
  });
});

describe('roomCodeFromBytes', () => {
  it('maps bytes onto the alphabet', () => {
    expect(roomCodeFromBytes(new Uint8Array([0, 1, 2, 3, 4, 5]))).toBe('ABCDEF');
  });

  it('skips biased bytes and returns null when bytes run out', () => {
    expect(roomCodeFromBytes(new Uint8Array([255, 0, 1, 2, 3, 4, 5]))).toBe('ABCDEF');
    expect(roomCodeFromBytes(new Uint8Array([255, 255, 0]))).toBeNull();
  });
});

describe('generateRoomCode', () => {
  it('retries until it has enough unbiased bytes', () => {
    let calls = 0;
    const rand = (n: number) => new Uint8Array(n).fill(calls++ === 0 ? 255 : 7);
    expect(generateRoomCode(rand)).toBe('H'.repeat(ROOM_CODE_LENGTH));
    expect(calls).toBe(2);
  });

  it('produces valid codes from crypto randomness', () => {
    const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
    for (let i = 0; i < 200; i++) expect(isValidRoomCode(generateRoomCode(rand))).toBe(true);
  });
});

describe('normalizeRoomCode / isValidRoomCode', () => {
  it('normalizes case, spaces and dashes', () => {
    expect(normalizeRoomCode(' abc-def ')).toBe('ABCDEF');
  });

  it('rejects short, long, or ambiguous codes', () => {
    expect(isValidRoomCode('ABCDE')).toBe(false);
    expect(isValidRoomCode('ABCDE0')).toBe(false);
    expect(isValidRoomCode('A'.repeat(17))).toBe(false);
    expect(isValidRoomCode('ABCDEF')).toBe(true);
  });
});
