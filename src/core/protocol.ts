/**
 * Signaling protocol (JSON over WebSocket), shared by the client and the Durable Object.
 * See SPEC.md section 4.
 */

export const MAX_ROOM_CAPACITY = 8;
export const MAX_NAME_LENGTH = 32;
export const MAX_SESSION_ID_LENGTH = 64;
export const MAX_SIGNAL_MESSAGE_BYTES = 64 * 1024;

export type ErrorCode =
  'ROOM_FULL' | 'LOCKED' | 'BAD_PASSWORD' | 'BANNED' | 'DUPLICATE_SESSION' | 'BAD_REQUEST';

export type PeerInfo = { readonly sessionId: string; readonly name: string };
export type RoomConfig = { readonly capacity: number };

export type SessionDescription = { readonly type: 'offer' | 'answer'; readonly sdp: string };
export type IceCandidate = {
  readonly candidate: string;
  readonly sdpMid?: string | null;
  readonly sdpMLineIndex?: number | null;
  readonly usernameFragment?: string | null;
};

// Client -> server
export type HelloMessage = {
  readonly type: 'hello';
  readonly name: string;
  readonly sessionId: string;
};
export type DescriptionMessage = {
  readonly type: 'description';
  readonly to: string;
  readonly description: SessionDescription;
};
export type IceMessage = {
  readonly type: 'ice';
  readonly to: string;
  readonly candidate: IceCandidate;
};
export type SignalMessage = DescriptionMessage | IceMessage;
export type ClientMessage = HelloMessage | SignalMessage;

// Server -> client
export type WelcomeMessage = {
  readonly type: 'welcome';
  readonly self: PeerInfo;
  readonly peers: readonly PeerInfo[];
  readonly roomConfig: RoomConfig;
};
export type PeerJoinedMessage = { readonly type: 'peer-joined'; readonly peer: PeerInfo };
export type PeerLeftMessage = { readonly type: 'peer-left'; readonly sessionId: string };
export type RelayedSignal = SignalMessage & { readonly from: string };
export type ErrorMessage = { readonly type: 'error'; readonly code: ErrorCode };
export type ServerMessage =
  WelcomeMessage | PeerJoinedMessage | PeerLeftMessage | RelayedSignal | ErrorMessage;

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isBoundedString = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max;
const isNullableString = (v: unknown): boolean => v == null || typeof v === 'string';
const isNullableNumber = (v: unknown): boolean => v == null || typeof v === 'number';

const parseJson = (raw: string): Json | null => {
  if (raw.length > MAX_SIGNAL_MESSAGE_BYTES) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return isObject(v) ? v : null;
  } catch {
    return null;
  }
};

const isDescription = (v: unknown): v is SessionDescription =>
  isObject(v) && (v.type === 'offer' || v.type === 'answer') && typeof v.sdp === 'string';

const isCandidate = (v: unknown): v is IceCandidate =>
  isObject(v) &&
  typeof v.candidate === 'string' &&
  isNullableString(v.sdpMid) &&
  isNullableNumber(v.sdpMLineIndex) &&
  isNullableString(v.usernameFragment);

const isPeerInfo = (v: unknown): v is PeerInfo =>
  isObject(v) && isBoundedString(v.sessionId, MAX_SESSION_ID_LENGTH) && typeof v.name === 'string';

/** Trims and truncates a display name; falls back to "Guest" when empty. */
export const sanitizeName = (name: string): string =>
  name.trim().slice(0, MAX_NAME_LENGTH) || 'Guest';

export const parseClientMessage = (raw: string): ClientMessage | null => {
  const m = parseJson(raw);
  if (!m) return null;
  switch (m.type) {
    case 'hello':
      return isBoundedString(m.sessionId, MAX_SESSION_ID_LENGTH) && typeof m.name === 'string'
        ? { type: 'hello', sessionId: m.sessionId, name: sanitizeName(m.name) }
        : null;
    case 'description':
      return isBoundedString(m.to, MAX_SESSION_ID_LENGTH) && isDescription(m.description)
        ? { type: 'description', to: m.to, description: m.description }
        : null;
    case 'ice':
      return isBoundedString(m.to, MAX_SESSION_ID_LENGTH) && isCandidate(m.candidate)
        ? { type: 'ice', to: m.to, candidate: m.candidate }
        : null;
    default:
      return null;
  }
};

const ERROR_CODES: ReadonlySet<string> = new Set<ErrorCode>([
  'ROOM_FULL',
  'LOCKED',
  'BAD_PASSWORD',
  'BANNED',
  'DUPLICATE_SESSION',
  'BAD_REQUEST',
]);

export const parseServerMessage = (raw: string): ServerMessage | null => {
  const m = parseJson(raw);
  if (!m) return null;
  switch (m.type) {
    case 'welcome':
      return isPeerInfo(m.self) &&
        Array.isArray(m.peers) &&
        m.peers.every(isPeerInfo) &&
        isObject(m.roomConfig) &&
        typeof m.roomConfig.capacity === 'number'
        ? (m as unknown as WelcomeMessage)
        : null;
    case 'peer-joined':
      return isPeerInfo(m.peer) ? (m as unknown as PeerJoinedMessage) : null;
    case 'peer-left':
      return isBoundedString(m.sessionId, MAX_SESSION_ID_LENGTH)
        ? (m as unknown as PeerLeftMessage)
        : null;
    case 'description':
      return isBoundedString(m.from, MAX_SESSION_ID_LENGTH) && isDescription(m.description)
        ? (m as unknown as RelayedSignal)
        : null;
    case 'ice':
      return isBoundedString(m.from, MAX_SESSION_ID_LENGTH) && isCandidate(m.candidate)
        ? (m as unknown as RelayedSignal)
        : null;
    case 'error':
      return typeof m.code === 'string' && ERROR_CODES.has(m.code)
        ? (m as unknown as ErrorMessage)
        : null;
    default:
      return null;
  }
};

/**
 * Perfect-negotiation role: the peer with the greater sessionId is polite (yields on offer
 * collision). Both sides compute the same answer, so exactly one is impolite.
 */
export const isPolite = (selfId: string, otherId: string): boolean => selfId > otherId;
