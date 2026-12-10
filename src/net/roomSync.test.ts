import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import { addShape, deleteShape, snapshot, type Shape } from '../core/roomDoc';
import { createRoomSync, type SyncChannel } from './roomSync';

/** In-memory channel pair; messages are delivered asynchronously like a data channel. */
const channelPair = () => {
  type L = { open: Array<() => void>; message: Array<(e: { data: unknown }) => void> };
  const make = () => {
    const l: L = { open: [], message: [] };
    const ch = {
      readyState: 'connecting',
      peer: null as null | { l: L },
      l,
      send(data: ArrayBuffer) {
        const target = ch.peer!;
        const copy = data.slice(0);
        queueMicrotask(() => target.l.message.forEach((cb) => cb({ data: copy })));
      },
      addEventListener(type: 'open' | 'message', cb: never) {
        (l[type] as unknown[]).push(cb);
      },
    };
    return ch;
  };
  const a = make();
  const b = make();
  a.peer = b;
  b.peer = a;
  const open = () => {
    for (const c of [a, b]) {
      c.readyState = 'open';
      c.l.open.forEach((cb) => cb());
    }
  };
  return { a: a as SyncChannel, b: b as SyncChannel, open };
};

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const shape = (id: string): Shape => ({
  id,
  type: 'sphere',
  pos: [0, 1, 0],
  rot: [0, 0, 0, 1],
  scale: [1, 1, 1],
  color: '#22c55e',
  createdBy: 'x',
});

const node = () => {
  const doc = new Y.Doc();
  const sync = createRoomSync(doc, new Awareness(doc));
  return { doc, sync };
};

const connect = (
  x: ReturnType<typeof node>,
  xId: string,
  y: ReturnType<typeof node>,
  yId: string,
) => {
  const p = channelPair();
  x.sync.attach(yId, p.a);
  y.sync.attach(xId, p.b);
  return p;
};

describe('roomSync', () => {
  it('merges offline edits on connect, then streams live updates', async () => {
    const a = node();
    const b = node();
    addShape(a.doc, shape('offlineA'));
    addShape(b.doc, shape('offlineB'));
    connect(a, 'A', b, 'B').open();
    await flush();
    expect(snapshot(a.doc)).toEqual(snapshot(b.doc));
    expect(snapshot(a.doc).shapes.map((s) => s.id)).toEqual(['offlineA', 'offlineB']);

    deleteShape(b.doc, 'offlineA');
    await flush();
    expect(snapshot(a.doc).shapes.map((s) => s.id)).toEqual(['offlineB']);
  });

  it('relays through a middle peer when two peers are not directly linked', async () => {
    const a = node();
    const b = node();
    const c = node();
    connect(a, 'A', b, 'B').open();
    connect(b, 'B', c, 'C').open();
    await flush();
    addShape(a.doc, shape('s'));
    await flush();
    expect(snapshot(c.doc).shapes.map((s) => s.id)).toEqual(['s']);
  });

  it('shares awareness and drops a peer’s state on detach', async () => {
    const a = node();
    const b = node();
    a.sync.awareness.setLocalState({ sessionId: 'A', name: 'Alice', heldShapeId: 's1' });
    b.sync.awareness.setLocalState({ sessionId: 'B', name: 'Bob' });
    connect(a, 'A', b, 'B').open();
    await flush();
    const names = (aw: Awareness) => [...aw.getStates().values()].map((s) => s.name).sort();
    expect(names(b.sync.awareness)).toEqual(['Alice', 'Bob']);

    a.sync.awareness.setLocalStateField('heldShapeId', null);
    await flush();
    const alice = [...b.sync.awareness.getStates().values()].find((s) => s.name === 'Alice');
    expect(alice?.heldShapeId).toBeNull();

    b.sync.detach('A');
    expect(names(b.sync.awareness)).toEqual(['Bob']);
  });

  it('ignores frames for other consumers and malformed frames', async () => {
    const a = node();
    const b = node();
    const p = connect(a, 'A', b, 'B');
    p.open();
    await flush();
    p.a.send(new Uint8Array([1, 123]).buffer);
    p.a.send(new Uint8Array([2, 255, 255]).buffer);
    await flush();
    addShape(a.doc, shape('ok'));
    await flush();
    expect(snapshot(b.doc).shapes.map((s) => s.id)).toEqual(['ok']);
  });
});
