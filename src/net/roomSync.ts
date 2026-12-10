/**
 * Custom Yjs provider over each peer's reliable `sync` data channel (no y-webrtc; we already
 * have signaling and a mesh). Uses the y-protocols sync and awareness encodings.
 *
 * On channel open: send sync step 1 (our state vector) and our awareness. The peer replies with
 * step 2 (what we lack). After that, local doc and awareness updates are broadcast to all peers.
 */
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as syncProtocol from 'y-protocols/sync';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import { FRAME_AWARENESS, FRAME_YJS, frameTag, tagged } from '../core/syncFrame';

/** The subset of RTCDataChannel this provider needs, so tests can use in-memory channels. */
export type SyncChannel = {
  readonly readyState: string;
  send(data: ArrayBuffer): void;
  addEventListener(type: 'open', cb: () => void): void;
  addEventListener(type: 'message', cb: (e: { data: unknown }) => void): void;
};

export type RoomSync = {
  readonly awareness: Awareness;
  attach(peerId: string, channel: SyncChannel): void;
  detach(peerId: string): void;
  dispose(): void;
};

/** `origin` tags doc transactions applied from this peer. */
type Link = {
  readonly channel: SyncChannel;
  readonly clients: Set<number>;
  readonly origin: object;
};

export const createRoomSync = (doc: Y.Doc, awareness: Awareness = new Awareness(doc)): RoomSync => {
  const links = new Map<string, Link>();

  const send = (channel: SyncChannel, tag: number, payload: Uint8Array) => {
    if (channel.readyState === 'open') channel.send(tagged(tag, payload));
  };
  const broadcast = (tag: number, payload: Uint8Array) => {
    for (const { channel } of links.values()) send(channel, tag, payload);
  };

  // Relays updates from one peer to the others (never back to the sender). In a full mesh this
  // is redundant, but it keeps docs converging if one pair fails to connect.
  const onDocUpdate = (update: Uint8Array, origin: unknown) => {
    const enc = encoding.createEncoder();
    syncProtocol.writeUpdate(enc, update);
    const payload = encoding.toUint8Array(enc);
    for (const link of links.values())
      if (link.origin !== origin) send(link.channel, FRAME_YJS, payload);
  };

  const onAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (origin !== 'local') return;
    broadcast(
      FRAME_AWARENESS,
      encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]),
    );
  };

  doc.on('update', onDocUpdate);
  awareness.on('update', onAwarenessUpdate);

  const greet = (channel: SyncChannel) => {
    const enc = encoding.createEncoder();
    syncProtocol.writeSyncStep1(enc, doc);
    send(channel, FRAME_YJS, encoding.toUint8Array(enc));
    send(channel, FRAME_AWARENESS, encodeAwarenessUpdate(awareness, [doc.clientID]));
  };

  return {
    awareness,
    attach: (peerId, channel) => {
      const origin = { peerId };
      const link: Link = { channel, clients: new Set(), origin };
      links.set(peerId, link);

      channel.addEventListener('open', () => greet(channel));
      channel.addEventListener('message', (e) => {
        if (!(e.data instanceof ArrayBuffer) || links.get(peerId) !== link) return;
        const tag = frameTag(e.data);
        const body = new Uint8Array(e.data, 1);
        try {
          if (tag === FRAME_YJS) {
            const reply = encoding.createEncoder();
            syncProtocol.readSyncMessage(decoding.createDecoder(body), reply, doc, origin);
            if (encoding.length(reply) > 0) send(channel, FRAME_YJS, encoding.toUint8Array(reply));
          } else if (tag === FRAME_AWARENESS) {
            // Remember which awareness clients this peer speaks for, to drop them on detach.
            const dec = decoding.createDecoder(body);
            const n = decoding.readVarUint(dec);
            for (let i = 0; i < n; i++) {
              link.clients.add(decoding.readVarUint(dec));
              decoding.readVarUint(dec); // clock
              decoding.readVarString(dec); // state json
            }
            applyAwarenessUpdate(awareness, body, origin);
          }
        } catch (err) {
          console.warn('bad sync frame from', peerId, err);
        }
      });
      if (channel.readyState === 'open') greet(channel);
    },
    detach: (peerId) => {
      const link = links.get(peerId);
      if (!link) return;
      links.delete(peerId);
      removeAwarenessStates(awareness, [...link.clients], 'detach');
    },
    dispose: () => {
      doc.off('update', onDocUpdate);
      awareness.off('update', onAwarenessUpdate);
      for (const id of [...links.keys()]) {
        const link = links.get(id)!;
        links.delete(id);
        removeAwarenessStates(awareness, [...link.clients], 'detach');
      }
    },
  };
};
