import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addArrow,
  addLine,
  addShape,
  appendLinePoints,
  clearContent,
  deleteShape,
  exportJson,
  maps,
  parseExport,
  replaceContent,
  snapshot,
  updateShape,
  type Shape,
} from './roomDoc';

const shape = (id: string, x = 0): Shape => ({
  id,
  type: 'cube',
  pos: [x, 1, 0],
  rot: [0, 0, 0, 1],
  scale: [1, 1, 1],
  color: '#3b82f6',
  createdBy: 'me',
});
const arrow = (id: string, from: string, to: string) => ({
  id,
  from,
  to,
  color: '#f5f5f5',
  thickness: 0.025,
});
const line = (id: string) => ({
  id,
  points: [0, 0, 0, 1, 1, 1],
  color: '#ef4444',
  thickness: 0.01,
  createdBy: 'me',
});

/** Two docs that exchange updates both ways, like two peers. */
const linked = () => {
  const a = new Y.Doc();
  const b = new Y.Doc();
  a.on('update', (u: Uint8Array, origin: unknown) => origin !== b && Y.applyUpdate(b, u, a));
  b.on('update', (u: Uint8Array, origin: unknown) => origin !== a && Y.applyUpdate(a, u, b));
  return [a, b] as const;
};

const sync = (x: Y.Doc, y: Y.Doc) => {
  Y.applyUpdate(y, Y.encodeStateAsUpdate(x, Y.encodeStateVector(y)));
  Y.applyUpdate(x, Y.encodeStateAsUpdate(y, Y.encodeStateVector(x)));
};

describe('shapes', () => {
  it('adds, updates and snapshots', () => {
    const doc = new Y.Doc();
    addShape(doc, shape('s1'));
    updateShape(doc, 's1', { pos: [5, 1, 5], color: '#ef4444' });
    expect(snapshot(doc).shapes).toEqual([{ ...shape('s1'), pos: [5, 1, 5], color: '#ef4444' }]);
    expect(maps(doc).meta.get('schemaVersion')).toBe(1);
  });

  it('ignores updates to missing shapes', () => {
    const doc = new Y.Doc();
    updateShape(doc, 'nope', { pos: [1, 1, 1] });
    expect(snapshot(doc).shapes).toEqual([]);
  });

  it('cascades arrow deletion', () => {
    const doc = new Y.Doc();
    ['a', 'b', 'c'].forEach((id) => addShape(doc, shape(id)));
    addArrow(doc, arrow('ab', 'a', 'b'));
    addArrow(doc, arrow('bc', 'b', 'c'));
    deleteShape(doc, 'a');
    expect(snapshot(doc).arrows.map((x) => x.id)).toEqual(['bc']);
    expect([...maps(doc).arrows.keys()]).toEqual(['bc']);
  });
});

describe('arrows', () => {
  it('rejects self-loops and missing endpoints', () => {
    const doc = new Y.Doc();
    addShape(doc, shape('a'));
    expect(addArrow(doc, arrow('x', 'a', 'a'))).toBe(false);
    expect(addArrow(doc, arrow('x', 'a', 'missing'))).toBe(false);
    expect(snapshot(doc).arrows).toEqual([]);
  });

  it('hides arrows left dangling by a concurrent delete', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    addShape(a, shape('s1'));
    addShape(a, shape('s2'));
    sync(a, b);
    deleteShape(a, 's2');
    addArrow(b, arrow('x', 's1', 's2'));
    sync(a, b);
    expect(snapshot(a).arrows).toEqual([]);
    expect(snapshot(b).arrows).toEqual([]);
  });
});

describe('lines', () => {
  it('appends points', () => {
    const doc = new Y.Doc();
    addLine(doc, line('l1'));
    appendLinePoints(doc, 'l1', [2, 2, 2]);
    expect(snapshot(doc).lines[0]?.points).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
  });
});

describe('merge', () => {
  it('unions concurrent edits and propagates deletes', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    addShape(a, shape('fromA'));
    addShape(b, shape('fromB'));
    addLine(b, line('lineB'));
    sync(a, b);
    expect(snapshot(a)).toEqual(snapshot(b));
    expect(snapshot(a).shapes.map((s) => s.id)).toEqual(['fromA', 'fromB']);

    deleteShape(b, 'fromA');
    sync(a, b);
    expect(snapshot(a).shapes.map((s) => s.id)).toEqual(['fromB']);
  });

  it('stays converged under live two-way updates', () => {
    const [a, b] = linked();
    addShape(a, shape('s1'));
    updateShape(b, 's1', { pos: [9, 9, 9] });
    expect(snapshot(a)).toEqual(snapshot(b));
    expect(snapshot(a).shapes[0]?.pos).toEqual([9, 9, 9]);
  });
});

describe('export / import', () => {
  it('round-trips through JSON', () => {
    const doc = new Y.Doc();
    addShape(doc, shape('a'));
    addShape(doc, shape('b', 2));
    addArrow(doc, arrow('ab', 'a', 'b'));
    addLine(doc, line('l'));
    const json = JSON.parse(JSON.stringify(exportJson(doc)));
    const other = new Y.Doc();
    addShape(other, shape('old'));
    replaceContent(other, parseExport(json)!);
    expect(snapshot(other)).toEqual(snapshot(doc));
  });

  it('drops invalid items and rejects non-exports', () => {
    expect(parseExport(null)).toBeNull();
    expect(parseExport({ schemaVersion: 99 })).toBeNull();
    const parsed = parseExport({
      schemaVersion: 1,
      shapes: [shape('ok'), { ...shape('bad'), type: 'blob' }, { nope: 1 }],
      arrows: [arrow('dangling', 'ok', 'bad')],
      lines: [{ ...line('l'), points: [1, 2] }],
    });
    expect(parsed).toEqual({ shapes: [shape('ok')], arrows: [], lines: [] });
  });

  it('clears content', () => {
    const doc = new Y.Doc();
    addShape(doc, shape('a'));
    addLine(doc, line('l'));
    clearContent(doc);
    expect(snapshot(doc)).toEqual({ shapes: [], arrows: [], lines: [] });
  });
});
