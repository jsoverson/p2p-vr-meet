import { isPolite, type PeerInfo, type RelayedSignal, type SignalMessage } from '../core/protocol';

export type PeerState = 'connecting' | 'connected' | 'disconnected' | 'failed';

export type PeerOptions = {
  readonly selfId: string;
  readonly remote: PeerInfo;
  readonly iceServers: readonly RTCIceServer[];
  readonly sendSignal: (msg: SignalMessage) => void;
  readonly onState: (state: PeerState) => void;
};

export type Peer = {
  readonly info: PeerInfo;
  readonly sync: RTCDataChannel;
  readonly pose: RTCDataChannel;
  readonly handleSignal: (msg: RelayedSignal) => Promise<void>;
  /** Sends a local track. Renegotiates through perfect negotiation if already connected. */
  readonly addTrack: (track: MediaStreamTrack, stream: MediaStream) => void;
  /** Subscribes to remote media; called once per remote track. */
  readonly onRemoteTrack: (cb: (track: MediaStreamTrack, stream: MediaStream) => void) => void;
  readonly close: () => void;
};

/** Negotiated channel ids; both sides create them with the same ids, so no ondatachannel. */
const SYNC_CHANNEL_ID = 0;
const POSE_CHANNEL_ID = 1;

/**
 * One RTCPeerConnection to a remote peer, using the "perfect negotiation" pattern so either
 * side may (re)negotiate, e.g. when audio tracks are added later.
 */
export const createPeer = ({
  selfId,
  remote,
  iceServers,
  sendSignal,
  onState,
}: PeerOptions): Peer => {
  const to = remote.sessionId;
  const polite = isPolite(selfId, to);
  const pc = new RTCPeerConnection({ iceServers: [...iceServers] });

  const sync = pc.createDataChannel('sync', {
    negotiated: true,
    id: SYNC_CHANNEL_ID,
    ordered: true,
  });
  const pose = pc.createDataChannel('pose', {
    negotiated: true,
    id: POSE_CHANNEL_ID,
    ordered: false,
    maxRetransmits: 0,
  });
  sync.binaryType = 'arraybuffer';
  pose.binaryType = 'arraybuffer';

  let makingOffer = false;
  let ignoreOffer = false;
  let closed = false;

  const sendDescription = () => {
    const d = pc.localDescription;
    if (d && (d.type === 'offer' || d.type === 'answer'))
      sendSignal({ type: 'description', to, description: { type: d.type, sdp: d.sdp } });
  };

  pc.onnegotiationneeded = async () => {
    // Both sides create the negotiated channels, so both want to offer at once. The polite side
    // waits for the impolite side's first offer instead of racing it; the browser re-checks
    // negotiation-needed once signaling returns to stable, so nothing is lost.
    if (polite && !pc.remoteDescription) return;
    try {
      makingOffer = true;
      await pc.setLocalDescription();
      sendDescription();
    } catch (err) {
      console.warn('negotiation failed', to, err);
    } finally {
      makingOffer = false;
    }
  };

  pc.onicecandidate = ({ candidate }) => {
    if (!candidate) return;
    const c = candidate.toJSON();
    sendSignal({
      type: 'ice',
      to,
      candidate: {
        candidate: c.candidate ?? '',
        sdpMid: c.sdpMid ?? null,
        sdpMLineIndex: c.sdpMLineIndex ?? null,
        usernameFragment: c.usernameFragment ?? null,
      },
    });
  };

  const emit = (state: PeerState) => {
    if (!closed) onState(state);
  };
  sync.onopen = () => emit('connected');
  sync.onclose = () => emit('disconnected');
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') emit('failed');
  };

  const processSignal = async (msg: RelayedSignal): Promise<void> => {
    if (closed) return;
    try {
      if (msg.type === 'description') {
        const { description } = msg;
        const collision =
          description.type === 'offer' && (makingOffer || pc.signalingState !== 'stable');
        ignoreOffer = !polite && collision;
        if (ignoreOffer) return;
        await pc.setRemoteDescription(description);
        if (description.type === 'offer') {
          await pc.setLocalDescription();
          sendDescription();
        }
      } else {
        try {
          await pc.addIceCandidate(msg.candidate);
        } catch (err) {
          if (!ignoreOffer) throw err;
        }
      }
    } catch (err) {
      console.warn('signal handling failed', to, err);
    }
  };

  // Process signals strictly in arrival order: a candidate must not be added while the
  // description that precedes it is still being applied.
  let queue: Promise<void> = Promise.resolve();
  const handleSignal = (msg: RelayedSignal): Promise<void> =>
    (queue = queue.then(() => processSignal(msg)));

  const trackListeners: Array<(track: MediaStreamTrack, stream: MediaStream) => void> = [];
  pc.ontrack = ({ track, streams }) => {
    const stream = streams[0] ?? new MediaStream([track]);
    for (const cb of trackListeners) cb(track, stream);
  };

  return {
    info: remote,
    sync,
    pose,
    handleSignal,
    addTrack: (track, stream) => {
      if (!closed) pc.addTrack(track, stream);
    },
    onRemoteTrack: (cb) => {
      trackListeners.push(cb);
    },
    close: () => {
      closed = true;
      sync.close();
      pose.close();
      pc.close();
    },
  };
};
