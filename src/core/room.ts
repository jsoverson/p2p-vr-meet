/**
 * Pure room state machine run by the Durable Object. The DO derives `members` from its
 * accepted sockets, calls these functions, and executes the returned effects.
 */
import type {
  ErrorCode,
  HelloMessage,
  PeerInfo,
  RoomConfig,
  ServerMessage,
  SignalMessage,
} from './protocol';
import { MAX_ROOM_CAPACITY } from './protocol';

export type Member = PeerInfo & { readonly joinedAt: number };

/** Send `msg` to the member with `to` as sessionId. */
export type Effect = { readonly to: string; readonly msg: ServerMessage };

export type JoinDecision =
  | { readonly ok: true; readonly member: Member; readonly effects: readonly Effect[] }
  | { readonly ok: false; readonly code: ErrorCode };

export const DEFAULT_ROOM_CONFIG: RoomConfig = { capacity: MAX_ROOM_CAPACITY };

const toPeerInfo = ({ sessionId, name }: Member): PeerInfo => ({ sessionId, name });

/** Members ordered by join time (longest-present first), ties broken by sessionId. */
export const byJoinOrder = (members: readonly Member[]): readonly Member[] =>
  [...members].sort((a, b) => a.joinedAt - b.joinedAt || (a.sessionId < b.sessionId ? -1 : 1));

export const join = (
  members: readonly Member[],
  hello: HelloMessage,
  config: RoomConfig,
  now: number,
): JoinDecision => {
  if (members.some((m) => m.sessionId === hello.sessionId))
    return { ok: false, code: 'DUPLICATE_SESSION' };
  if (members.length >= Math.min(config.capacity, MAX_ROOM_CAPACITY))
    return { ok: false, code: 'ROOM_FULL' };

  const member: Member = { sessionId: hello.sessionId, name: hello.name, joinedAt: now };
  const peers = byJoinOrder(members).map(toPeerInfo);
  return {
    ok: true,
    member,
    effects: [
      {
        to: member.sessionId,
        msg: { type: 'welcome', self: toPeerInfo(member), peers, roomConfig: config },
      },
      ...peers.map((p): Effect => ({
        to: p.sessionId,
        msg: { type: 'peer-joined', peer: toPeerInfo(member) },
      })),
    ],
  };
};

/** `members` must no longer contain the leaving session. */
export const leave = (members: readonly Member[], sessionId: string): readonly Effect[] =>
  members.map((m) => ({ to: m.sessionId, msg: { type: 'peer-left', sessionId } }));

/** Relays a signal to its target, stamping the sender. Drops signals to unknown or self targets. */
export const relay = (
  members: readonly Member[],
  from: string,
  signal: SignalMessage,
): readonly Effect[] =>
  signal.to !== from && members.some((m) => m.sessionId === signal.to)
    ? [{ to: signal.to, msg: { ...signal, from } }]
    : [];
