/**
 * Shared room content in a Y.Doc (SPEC.md section 5). Writers are small functions over the doc;
 * readers return plain immutable snapshots. Callers supply ids so tests stay deterministic.
 */
import * as Y from 'yjs';
import type { Quat, Vec3 } from './pose';

export const SCHEMA_VERSION = 1;

export const SHAPE_TYPES = ['cube', 'sphere', 'pyramid', 'cylinder', 'cone'] as const;
export type ShapeType = (typeof SHAPE_TYPES)[number];

/** 8-color palette (SPEC.md section 8); any hex color is also accepted. */
export const PALETTE = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#a855f7',
  '#f5f5f5',
] as const;
/** Thin / medium / thick, in meters. */
export const THICKNESS = [0.01, 0.025, 0.05] as const;

export type Shape = {
  readonly id: string;
  readonly type: ShapeType;
  readonly pos: Vec3;
  readonly rot: Quat;
  readonly scale: Vec3;
  readonly color: string;
  readonly createdBy: string;
};
export type Arrow = {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly color: string;
  readonly thickness: number;
};
export type Line = {
  readonly id: string;
  /** Flat xyz triples. */
  readonly points: readonly number[];
  readonly color: string;
  readonly thickness: number;
  readonly createdBy: string;
};
export type RoomContent = {
  readonly shapes: readonly Shape[];
  readonly arrows: readonly Arrow[];
  readonly lines: readonly Line[];
};

export const maps = (doc: Y.Doc) => ({
  shapes: doc.getMap<Y.Map<unknown>>('shapes'),
  arrows: doc.getMap<Y.Map<unknown>>('arrows'),
  lines: doc.getMap<Y.Map<unknown>>('lines'),
  meta: doc.getMap<unknown>('meta'),
  roomSettings: doc.getMap<unknown>('roomSettings'),
});

const toYMap = (entries: Record<string, unknown>): Y.Map<unknown> => {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(entries)) m.set(k, v);
  return m;
};

// Writers

export const addShape = (doc: Y.Doc, shape: Shape): void => {
  const { id, ...rest } = shape;
  doc.transact(() => {
    maps(doc).meta.set('schemaVersion', SCHEMA_VERSION);
    maps(doc).shapes.set(id, toYMap(rest));
  });
};

export type ShapePatch = Partial<Pick<Shape, 'pos' | 'rot' | 'scale' | 'color'>>;

export const updateShape = (doc: Y.Doc, id: string, patch: ShapePatch): void => {
  const m = maps(doc).shapes.get(id);
  if (!m) return;
  doc.transact(() => {
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) m.set(k, v);
  });
};

/** Deletes a shape and every arrow attached to it. */
export const deleteShape = (doc: Y.Doc, id: string): void => {
  const { shapes, arrows } = maps(doc);
  doc.transact(() => {
    shapes.delete(id);
    arrows.forEach((a, arrowId) => {
      if (a.get('from') === id || a.get('to') === id) arrows.delete(arrowId);
    });
  });
};

/** Adds an arrow between two existing, distinct shapes. Returns false if rejected. */
export const addArrow = (doc: Y.Doc, arrow: Arrow): boolean => {
  const { shapes, arrows } = maps(doc);
  if (arrow.from === arrow.to || !shapes.has(arrow.from) || !shapes.has(arrow.to)) return false;
  const { id, ...rest } = arrow;
  doc.transact(() => arrows.set(id, toYMap(rest)));
  return true;
};

export const deleteArrow = (doc: Y.Doc, id: string): void => {
  maps(doc).arrows.delete(id);
};

/** Starts a line; points are appended as the user draws. */
export const addLine = (doc: Y.Doc, line: Line): void => {
  const { id, points, ...rest } = line;
  const pts = new Y.Array<number>();
  pts.push([...points]);
  doc.transact(() => maps(doc).lines.set(id, toYMap({ ...rest, points: pts })));
};

export const appendLinePoints = (doc: Y.Doc, id: string, points: readonly number[]): void => {
  const pts = maps(doc).lines.get(id)?.get('points');
  if (pts instanceof Y.Array) pts.push([...points]);
};

export const deleteLine = (doc: Y.Doc, id: string): void => {
  maps(doc).lines.delete(id);
};

/** Removes all content (admin-only in the UI; enforced in slice 6). */
export const clearContent = (doc: Y.Doc): void => {
  const { shapes, arrows, lines } = maps(doc);
  doc.transact(() => {
    for (const m of [shapes, arrows, lines]) for (const k of [...m.keys()]) m.delete(k);
  });
};

// Readers

const HEX = /^#[0-9a-f]{6}$/i;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isTuple = (v: unknown, n: number): boolean =>
  Array.isArray(v) && v.length === n && v.every(isNum);
const isStr = (v: unknown): v is string => typeof v === 'string';

const readShape = (id: string, m: Y.Map<unknown> | Record<string, unknown>): Shape | null => {
  const get = (k: string) => (m instanceof Y.Map ? m.get(k) : m[k]);
  const type = get('type');
  const color = get('color');
  if (!SHAPE_TYPES.includes(type as ShapeType)) return null;
  if (!isTuple(get('pos'), 3) || !isTuple(get('rot'), 4) || !isTuple(get('scale'), 3)) return null;
  if (!isStr(color) || !HEX.test(color)) return null;
  return {
    id,
    type: type as ShapeType,
    pos: get('pos') as Vec3,
    rot: get('rot') as Quat,
    scale: get('scale') as Vec3,
    color,
    createdBy: isStr(get('createdBy')) ? (get('createdBy') as string) : '',
  };
};

const readArrow = (id: string, m: Y.Map<unknown> | Record<string, unknown>): Arrow | null => {
  const get = (k: string) => (m instanceof Y.Map ? m.get(k) : m[k]);
  const [from, to, color, thickness] = [get('from'), get('to'), get('color'), get('thickness')];
  if (!isStr(from) || !isStr(to) || !isStr(color) || !HEX.test(color) || !isNum(thickness))
    return null;
  return { id, from, to, color, thickness };
};

const readLine = (id: string, m: Y.Map<unknown> | Record<string, unknown>): Line | null => {
  const get = (k: string) => (m instanceof Y.Map ? m.get(k) : m[k]);
  const raw = get('points');
  const points = raw instanceof Y.Array ? (raw.toArray() as unknown[]) : raw;
  const [color, thickness] = [get('color'), get('thickness')];
  if (!Array.isArray(points) || points.length % 3 !== 0 || !points.every(isNum)) return null;
  if (!isStr(color) || !HEX.test(color) || !isNum(thickness)) return null;
  return {
    id,
    points,
    color,
    thickness,
    createdBy: isStr(get('createdBy')) ? (get('createdBy') as string) : '',
  };
};

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const collect = <T>(
  m: Y.Map<Y.Map<unknown>>,
  read: (id: string, v: Y.Map<unknown>) => T | null,
): T[] => {
  const out: T[] = [];
  m.forEach((v, id) => {
    const r = read(id, v);
    if (r) out.push(r);
  });
  return out;
};

/**
 * Plain snapshot sorted by id. Arrows whose endpoints are gone (a concurrent delete raced an
 * arrow creation) are omitted.
 */
export const snapshot = (doc: Y.Doc): RoomContent => {
  const { shapes, arrows, lines } = maps(doc);
  const s = collect(shapes, readShape).sort(byId);
  const ids = new Set(s.map((x) => x.id));
  return {
    shapes: s,
    arrows: collect(arrows, readArrow)
      .filter((a) => ids.has(a.from) && ids.has(a.to))
      .sort(byId),
    lines: collect(lines, readLine).sort(byId),
  };
};

// Export / import

export type RoomExport = RoomContent & { readonly schemaVersion: number };

export const exportJson = (doc: Y.Doc): RoomExport => ({
  schemaVersion: SCHEMA_VERSION,
  ...snapshot(doc),
});

/** Validates an export; invalid items are dropped. Returns null if it is not an export at all. */
export const parseExport = (raw: unknown): RoomContent | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== SCHEMA_VERSION) return null;
  const list = <T>(v: unknown, read: (id: string, m: Record<string, unknown>) => T | null) =>
    Array.isArray(v)
      ? v.flatMap((x) =>
          typeof x === 'object' && x !== null && isStr((x as { id?: unknown }).id)
            ? [read((x as { id: string }).id, x as Record<string, unknown>)].filter(
                (y): y is T => y !== null,
              )
            : [],
        )
      : [];
  const shapes = list(r.shapes, readShape);
  const ids = new Set(shapes.map((s) => s.id));
  return {
    shapes,
    arrows: list(r.arrows, readArrow).filter((a) => ids.has(a.from) && ids.has(a.to)),
    lines: list(r.lines, readLine),
  };
};

/** Replaces all content with `content` in one transaction. */
export const replaceContent = (doc: Y.Doc, content: RoomContent): void => {
  doc.transact(() => {
    clearContent(doc);
    content.shapes.forEach((s) => addShape(doc, s));
    content.arrows.forEach((a) => addArrow(doc, a));
    content.lines.forEach((l) => addLine(doc, l));
  });
};
