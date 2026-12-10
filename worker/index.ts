import { DurableObject } from 'cloudflare:workers';
import { isValidRoomCode, normalizeRoomCode } from '../src/core/roomCode';
import { parseClientMessage, type ErrorCode, type ServerMessage } from '../src/core/protocol';
import {
  DEFAULT_ROOM_CONFIG,
  join,
  leave,
  relay,
  type Effect,
  type Member,
} from '../src/core/room';
import { iceServersResponse } from './turn';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  STUN_URLS?: string;
}

const ROOM_PATH = /^\/ws\/room\/([^/]+)$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/turn') return iceServersResponse(env);

    const match = ROOM_PATH.exec(url.pathname);
    if (match) {
      if (request.headers.get('Upgrade') !== 'websocket')
        return new Response('Expected WebSocket', { status: 426 });
      const code = normalizeRoomCode(decodeURIComponent(match[1]!));
      if (!isValidRoomCode(code)) return new Response('Bad room code', { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/**
 * One instance per room. Uses the hibernation API: room membership lives in each accepted
 * socket's attachment, so the DO keeps no in-memory state and can be evicted between messages.
 */
export class Room extends DurableObject<Env> {
  override async fetch(_request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = typeof raw === 'string' ? parseClientMessage(raw) : null;
    const self = memberOf(ws);

    if (!msg) return reject(ws, 'BAD_REQUEST');

    if (msg.type === 'hello') {
      if (self) return; // already joined; ignore repeated hello
      const decision = join(this.members(), msg, DEFAULT_ROOM_CONFIG, Date.now());
      if (!decision.ok) return reject(ws, decision.code);
      ws.serializeAttachment(decision.member);
      return this.apply(decision.effects);
    }

    if (!self) return reject(ws, 'BAD_REQUEST');
    this.apply(relay(this.members(), self.sessionId, msg));
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.depart(ws);
    try {
      ws.close(code, reason);
    } catch {
      // already closed
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.depart(ws);
  }

  private depart(ws: WebSocket): void {
    const self = memberOf(ws);
    if (!self) return;
    ws.serializeAttachment(null);
    this.apply(leave(this.members(), self.sessionId));
  }

  private members(): Member[] {
    return this.ctx
      .getWebSockets()
      .map(memberOf)
      .filter((m): m is Member => m !== null);
  }

  private apply(effects: readonly Effect[]): void {
    if (effects.length === 0) return;
    const sockets = new Map(
      this.ctx.getWebSockets().flatMap((ws) => {
        const m = memberOf(ws);
        return m ? [[m.sessionId, ws] as const] : [];
      }),
    );
    for (const { to, msg } of effects) send(sockets.get(to), msg);
  }
}

const memberOf = (ws: WebSocket): Member | null =>
  (ws.deserializeAttachment() as Member | null) ?? null;

const send = (ws: WebSocket | undefined, msg: ServerMessage): void => {
  try {
    ws?.send(JSON.stringify(msg));
  } catch {
    // socket closing; its close handler will clean up
  }
};

const reject = (ws: WebSocket, code: ErrorCode): void => {
  send(ws, { type: 'error', code });
  ws.close(4000, code);
};
