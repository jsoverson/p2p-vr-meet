import type { PeerInfo, RelayedSignal, SignalMessage } from '../core/protocol';
import { createPeer, type Peer, type PeerState } from './peer';

export type PeerView = PeerInfo & { readonly state: PeerState };

export type MeshOptions = {
  readonly selfId: string;
  readonly iceServers: readonly RTCIceServer[];
  readonly sendSignal: (msg: SignalMessage) => void;
  readonly onChange: (peers: readonly PeerView[]) => void;
  /** Called once per peer connection, before negotiation, so channel handlers can attach. */
  readonly onPeerAdded?: (peer: Peer) => void;
  readonly onPeerRemoved?: (sessionId: string) => void;
};

export type Mesh = {
  readonly add: (info: PeerInfo) => void;
  readonly remove: (sessionId: string) => void;
  readonly handleSignal: (msg: RelayedSignal) => void;
  readonly peers: () => readonly PeerView[];
  readonly close: () => void;
};

/** Full mesh: one Peer per remote session. */
export const createMesh = ({
  selfId,
  iceServers,
  sendSignal,
  onChange,
  onPeerAdded,
  onPeerRemoved,
}: MeshOptions): Mesh => {
  const conns = new Map<string, Peer>();
  let views: ReadonlyMap<string, PeerView> = new Map();

  const publish = (next: ReadonlyMap<string, PeerView>) => {
    views = next;
    onChange([...views.values()]);
  };

  const setState = (sessionId: string, state: PeerState) => {
    const v = views.get(sessionId);
    if (v && v.state !== state) publish(new Map(views).set(sessionId, { ...v, state }));
  };

  const remove = (sessionId: string) => {
    const peer = conns.get(sessionId);
    if (peer) {
      peer.close();
      conns.delete(sessionId);
      onPeerRemoved?.(sessionId);
    }
    if (!views.has(sessionId)) return;
    const next = new Map(views);
    next.delete(sessionId);
    publish(next);
  };

  return {
    add: (info) => {
      if (info.sessionId === selfId || conns.has(info.sessionId)) return;
      const peer = createPeer({
        selfId,
        remote: info,
        iceServers,
        sendSignal,
        onState: (s) => setState(info.sessionId, s),
      });
      conns.set(info.sessionId, peer);
      onPeerAdded?.(peer);
      publish(new Map(views).set(info.sessionId, { ...info, state: 'connecting' }));
    },
    remove,
    handleSignal: (msg) => void conns.get(msg.from)?.handleSignal(msg),
    peers: () => [...views.values()],
    close: () => {
      for (const id of [...conns.keys()]) remove(id);
    },
  };
};
