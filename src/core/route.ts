import { isValidRoomCode, normalizeRoomCode } from './roomCode';

export type Route = { readonly name: 'lobby' } | { readonly name: 'room'; readonly code: string };

const ROOM_HASH = /^#\/room\/([^/?#]+)$/;

/** Parses `location.hash`. Unknown or invalid room hashes fall back to the lobby. */
export const parseRoute = (hash: string): Route => {
  const m = ROOM_HASH.exec(hash);
  if (!m) return { name: 'lobby' };
  const code = normalizeRoomCode(decodeURIComponent(m[1]!));
  return isValidRoomCode(code) ? { name: 'room', code } : { name: 'lobby' };
};

export const roomHash = (code: string): string => `#/room/${code}`;
