import { initialStatus, nextStatus, type SessionStatus } from '../core/session';
import { createMesh, type PeerView } from './mesh';
import type { Peer } from './peer';
import { connectSignaling, signalingUrl } from './signaling';

export type SessionView = { readonly status: SessionStatus; readonly peers: readonly PeerView[] };

export type SessionOptions = {
  readonly origin: string;
  readonly roomCode: string;
  readonly sessionId: string;
  readonly name: string;
  readonly onChange: (view: SessionView) => void;
  readonly onPeerAdded?: (peer: Peer) => void;
  readonly onPeerRemoved?: (sessionId: string) => void;
};

export type Session = { readonly view: () => SessionView; readonly leave: () => void };

const fetchIceServers = async (origin: string): Promise<RTCIceServer[]> => {
  try {
    const res = await fetch(new URL('/api/turn', origin));
    const body = (await res.json()) as { iceServers?: RTCIceServer[] };
    return body.iceServers ?? [];
  } catch {
    return [];
  }
};

/** Joins a room: signaling socket + WebRTC mesh. */
export const joinRoom = async ({
  origin,
  roomCode,
  sessionId,
  name,
  onChange,
  onPeerAdded,
  onPeerRemoved,
}: SessionOptions): Promise<Session> => {
  const iceServers = await fetchIceServers(origin);
  let view: SessionView = { status: initialStatus, peers: [] };
  const update = (patch: Partial<SessionView>) => {
    view = { ...view, ...patch };
    onChange(view);
  };

  const signaling = connectSignaling(
    signalingUrl(origin, roomCode),
    { type: 'hello', sessionId, name },
    {
      onMessage: (msg) => {
        update({ status: nextStatus(view.status, { kind: 'message', msg }) });
        switch (msg.type) {
          case 'welcome':
            msg.peers.forEach(mesh.add);
            break;
          case 'peer-joined':
            mesh.add(msg.peer);
            break;
          case 'peer-left':
            mesh.remove(msg.sessionId);
            break;
          case 'description':
          case 'ice':
            mesh.handleSignal(msg);
            break;
        }
      },
      onClose: () => {
        mesh.close();
        update({ status: nextStatus(view.status, { kind: 'closed' }) });
      },
    },
  );

  const mesh = createMesh({
    selfId: sessionId,
    iceServers,
    sendSignal: signaling.send,
    onChange: (peers) => update({ peers }),
    ...(onPeerAdded && { onPeerAdded }),
    ...(onPeerRemoved && { onPeerRemoved }),
  });

  return {
    view: () => view,
    leave: () => {
      signaling.close();
      mesh.close();
    },
  };
};
