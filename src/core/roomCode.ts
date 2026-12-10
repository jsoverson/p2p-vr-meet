/** Unambiguous alphabet: no 0/O/1/I/L. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_MAX_LENGTH = 16;

const ALPHABET_SET = new Set(ROOM_CODE_ALPHABET);
/** Largest multiple of the alphabet size that fits in a byte; bytes at or above it are rejected to avoid modulo bias. */
const BYTE_LIMIT = Math.floor(256 / ROOM_CODE_ALPHABET.length) * ROOM_CODE_ALPHABET.length;

/**
 * Builds a room code from random bytes. Returns null if the bytes run out before the code is
 * complete (rejection sampling discards biased bytes), so callers can retry with more bytes.
 */
export const roomCodeFromBytes = (
  bytes: Uint8Array,
  length: number = ROOM_CODE_LENGTH,
): string | null => {
  const chars: string[] = [];
  for (const b of bytes) {
    if (chars.length === length) break;
    if (b < BYTE_LIMIT) chars.push(ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]!);
  }
  return chars.length === length ? chars.join('') : null;
};

export const generateRoomCode = (
  randomBytes: (n: number) => Uint8Array,
  length: number = ROOM_CODE_LENGTH,
): string => {
  for (;;) {
    const code = roomCodeFromBytes(randomBytes(length * 2), length);
    if (code) return code;
  }
};

/** Uppercases and strips whitespace and dashes so "abc-def" and "ABC DEF" match "ABCDEF". */
export const normalizeRoomCode = (input: string): string =>
  input.toUpperCase().replace(/[\s-]/g, '');

export const isValidRoomCode = (code: string): boolean =>
  code.length >= ROOM_CODE_LENGTH &&
  code.length <= ROOM_CODE_MAX_LENGTH &&
  [...code].every((c) => ALPHABET_SET.has(c));
