import type { ErrorCode, PeerInfo, ServerMessage } from './protocol';

export type SessionStatus =
  | { readonly phase: 'connecting' }
  | { readonly phase: 'joined'; readonly self: PeerInfo }
  | { readonly phase: 'rejected'; readonly code: ErrorCode }
  | { readonly phase: 'disconnected' };

export type SessionEvent =
  { readonly kind: 'message'; readonly msg: ServerMessage } | { readonly kind: 'closed' };

export const initialStatus: SessionStatus = { phase: 'connecting' };

/** Connection lifecycle of one signaling session. A rejection is terminal. */
export const nextStatus = (status: SessionStatus, event: SessionEvent): SessionStatus => {
  if (status.phase === 'rejected') return status;
  if (event.kind === 'closed') return { phase: 'disconnected' };
  const { msg } = event;
  if (msg.type === 'welcome') return { phase: 'joined', self: msg.self };
  if (msg.type === 'error') return { phase: 'rejected', code: msg.code };
  return status;
};

export const ERROR_TEXT: Readonly<Record<ErrorCode, string>> = {
  ROOM_FULL: 'Room full',
  LOCKED: 'Room is locked',
  BAD_PASSWORD: 'Wrong password',
  BANNED: 'You were removed from this room',
  DUPLICATE_SESSION: 'Already connected in another tab',
  BAD_REQUEST: 'Connection error',
};
