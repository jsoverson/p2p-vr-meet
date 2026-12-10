import type { Profile } from '../core/avatarLook';
import { decodePose, encodePose, type Pose } from '../core/pose';
import { decodeFrame, encodeFrame } from '../core/syncFrame';
import type { Peer } from './peer';

/** SPEC.md section 4: avatar pose at ~20 Hz. */
export const POSE_SEND_HZ = 20;

export type PresenceTarget = {
  addRemote(id: string, name: string): void;
  removeRemote(id: string): void;
  setRemoteProfile(id: string, profile: Profile): void;
  pushRemotePose(id: string, pose: Pose): void;
  localPose(seq: number): Pose;
};

export type Presence = {
  attach(peer: Peer): void;
  detach(sessionId: string): void;
  dispose(): void;
};

/**
 * Connects peers' data channels to the world: sends our profile when `sync` opens and our pose
 * on `pose` at a fixed rate; feeds theirs into the world.
 */
export const createPresence = (target: PresenceTarget, profile: Profile): Presence => {
  const peers = new Map<string, Peer>();
  const profileFrame = encodeFrame({ kind: 'profile', profile });
  let seq = 0;

  const sendProfile = (peer: Peer) => {
    if (peer.sync.readyState === 'open') peer.sync.send(profileFrame);
  };

  const timer = setInterval(() => {
    if (peers.size === 0) return;
    const packet = encodePose(target.localPose(seq));
    seq = (seq + 1) & 0xffff;
    for (const p of peers.values()) {
      if (p.pose.readyState === 'open') p.pose.send(packet);
    }
  }, 1000 / POSE_SEND_HZ);

  return {
    attach: (peer) => {
      const id = peer.info.sessionId;
      peers.set(id, peer);
      target.addRemote(id, peer.info.name);
      peer.sync.addEventListener('open', () => sendProfile(peer));
      peer.sync.addEventListener('message', (e: MessageEvent) => {
        if (!(e.data instanceof ArrayBuffer)) return;
        const frame = decodeFrame(e.data);
        if (frame?.kind === 'profile') target.setRemoteProfile(id, frame.profile);
      });
      peer.pose.addEventListener('message', (e: MessageEvent) => {
        if (!(e.data instanceof ArrayBuffer)) return;
        const pose = decodePose(e.data);
        if (pose) target.pushRemotePose(id, pose);
      });
      sendProfile(peer);
    },
    detach: (id) => {
      peers.delete(id);
      target.removeRemote(id);
    },
    dispose: () => {
      clearInterval(timer);
      for (const id of [...peers.keys()]) target.removeRemote(id);
      peers.clear();
    },
  };
};
