import {
  parseServerMessage,
  type HelloMessage,
  type ServerMessage,
  type SignalMessage,
} from '../core/protocol';

export type SignalingHandlers = {
  readonly onMessage: (msg: ServerMessage) => void;
  readonly onClose: (code: number, reason: string) => void;
};

export type Signaling = {
  readonly send: (msg: SignalMessage) => void;
  readonly close: () => void;
};

export const signalingUrl = (origin: string, roomCode: string): string => {
  const url = new URL(`/ws/room/${encodeURIComponent(roomCode)}`, origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
};

export const connectSignaling = (
  url: string,
  hello: HelloMessage,
  handlers: SignalingHandlers,
): Signaling => {
  const ws = new WebSocket(url);
  ws.addEventListener('open', () => ws.send(JSON.stringify(hello)));
  ws.addEventListener('message', (e) => {
    if (typeof e.data !== 'string') return;
    const msg = parseServerMessage(e.data);
    if (msg) handlers.onMessage(msg);
  });
  ws.addEventListener('close', (e) => handlers.onClose(e.code, e.reason));

  return {
    send: (msg) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
    close: () => ws.close(1000, 'leave'),
  };
};
