/**
 * Renders room content (shapes, arrows, lines) from the Y.Doc and keeps it in sync.
 * Doc changes mark the view dirty; it reconciles once per frame from a fresh snapshot.
 */
import type { Scene } from '@babylonjs/core/scene';
import type * as Y from 'yjs';
import '@babylonjs/core/Rendering/outlineRenderer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HEAD_RADIUS_RATIO, SHAPE_SIZE, routeArrow } from '../core/arrowRoute';
import type { LockHolder } from '../core/locks';
import { maps, snapshot, type Arrow, type Line, type Shape, type ShapeType } from '../core/roomDoc';
import type { Selection } from '../core/tools';
import { hexToRgb } from '../core/avatarLook';

export type ContentMeta = { readonly kind: Selection['kind']; readonly id: string };

const OUTLINE_WIDTH = 0.03;
const SELECTED_COLOR = Color3.FromHexString('#facc15');
const TUBE_TESSELLATION = 6;

const color3 = (hex: string) => {
  const [r, g, b] = hexToRgb(hex);
  return new Color3(r, g, b);
};

const createShapeMesh = (scene: Scene, type: ShapeType, name: string): Mesh => {
  const s = SHAPE_SIZE;
  switch (type) {
    case 'cube':
      return CreateBox(name, { size: s }, scene);
    case 'sphere':
      return CreateSphere(name, { diameter: s, segments: 16 }, scene);
    case 'cylinder':
      return CreateCylinder(name, { diameter: s, height: s, tessellation: 24 }, scene);
    case 'cone':
      return CreateCylinder(
        name,
        { diameterTop: 0, diameterBottom: s, height: s, tessellation: 24 },
        scene,
      );
    case 'pyramid':
      // Four-sided cone with a square base of edge `s` (corners on the axes).
      return CreateCylinder(
        name,
        { diameterTop: 0, diameterBottom: s * Math.SQRT2, height: s, tessellation: 4 },
        scene,
      );
  }
};

const material = (scene: Scene, name: string, hex: string) => {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color3(hex);
  m.specularColor = new Color3(0.15, 0.15, 0.15);
  return m;
};

type ShapeEntry = { mesh: Mesh; type: ShapeType; color: string };
type ArrowEntry = { shaft: Mesh; head: Mesh; mat: StandardMaterial; key: string };
type LineEntry = { mesh: Mesh; mat: StandardMaterial; key: string };

export type ContentView = {
  /** Mesh -> content id for picking. */
  metaOf(mesh: AbstractMesh | null | undefined): ContentMeta | null;
  shapeMesh(id: string): Mesh | null;
  setLocks(locks: ReadonlyMap<string, LockHolder>): void;
  setSelection(selection: Selection | null): void;
  /** Ids of rendered items, for tests. */
  rendered(): { shapes: string[]; arrows: string[]; lines: string[] };
  dispose(): void;
};

export const createContentView = (scene: Scene, doc: Y.Doc): ContentView => {
  const shapes = new Map<string, ShapeEntry>();
  const arrows = new Map<string, ArrowEntry>();
  const lines = new Map<string, LineEntry>();
  let locks: ReadonlyMap<string, LockHolder> = new Map();
  let selection: Selection | null = null;
  let dirty = true;

  const markDirty = () => {
    dirty = true;
  };
  const { shapes: yShapes, arrows: yArrows, lines: yLines } = maps(doc);
  for (const m of [yShapes, yArrows, yLines]) m.observeDeep(markDirty);

  const tag = (mesh: Mesh, meta: ContentMeta) => {
    mesh.metadata = meta;
    mesh.isPickable = true;
  };

  const syncShape = (s: Shape) => {
    let e = shapes.get(s.id);
    if (e && e.type !== s.type) {
      e.mesh.dispose(false, true);
      e = undefined;
    }
    if (!e) {
      const mesh = createShapeMesh(scene, s.type, `shape:${s.id}`);
      mesh.material = material(scene, `shape:${s.id}`, s.color);
      mesh.rotationQuaternion = new Quaternion();
      tag(mesh, { kind: 'shape', id: s.id });
      e = { mesh, type: s.type, color: s.color };
      shapes.set(s.id, e);
    }
    if (e.color !== s.color) {
      (e.mesh.material as StandardMaterial).diffuseColor = color3(s.color);
      e.color = s.color;
    }
    e.mesh.position.set(s.pos[0], s.pos[1], s.pos[2]);
    e.mesh.rotationQuaternion!.set(s.rot[0], s.rot[1], s.rot[2], s.rot[3]);
    e.mesh.scaling.set(s.scale[0], s.scale[1], s.scale[2]);
  };

  const shapeById = (list: readonly Shape[]) => new Map(list.map((s) => [s.id, s]));

  const syncArrow = (a: Arrow, byId: ReadonlyMap<string, Shape>) => {
    const from = byId.get(a.from)!;
    const to = byId.get(a.to)!;
    const route = routeArrow(from, to, a.thickness);
    // Rebuild only when the geometry inputs change.
    const key = JSON.stringify([from.pos, from.scale, to.pos, to.scale, a.thickness, a.color]);
    const prev = arrows.get(a.id);
    if (prev?.key === key) return;
    if (prev) {
      prev.shaft.dispose();
      prev.head.dispose();
      prev.mat.dispose();
      arrows.delete(a.id);
    }
    if (!route) return;
    const mat = material(scene, `arrow:${a.id}`, a.color);
    const dir = Vector3.FromArray(route.dir);
    const shaft = CreateCylinder(
      `arrow:${a.id}`,
      { diameter: a.thickness, height: route.shaftLength, tessellation: 8 },
      scene,
    );
    const head = CreateCylinder(
      `arrowhead:${a.id}`,
      {
        diameterTop: 0,
        diameterBottom: a.thickness * HEAD_RADIUS_RATIO,
        height: route.headLength,
        tessellation: 12,
      },
      scene,
    );
    // Cylinders run along +Y; rotate +Y onto the arrow direction.
    const rot = Quaternion.FromUnitVectorsToRef(Vector3.Up(), dir, new Quaternion());
    const mid = Vector3.FromArray(route.start).add(dir.scale(route.shaftLength / 2));
    const headMid = Vector3.FromArray(route.shaftEnd).add(dir.scale(route.headLength / 2));
    for (const [mesh, pos] of [
      [shaft, mid],
      [head, headMid],
    ] as const) {
      mesh.position.copyFrom(pos);
      mesh.rotationQuaternion = rot.clone();
      mesh.material = mat;
      tag(mesh, { kind: 'arrow', id: a.id });
    }
    arrows.set(a.id, { shaft, head, mat, key });
  };

  const syncLine = (l: Line) => {
    const key = `${l.points.length}:${l.color}:${l.thickness}`;
    const prev = lines.get(l.id);
    if (prev?.key === key) return;
    prev?.mesh.dispose();
    prev?.mat.dispose();
    lines.delete(l.id);
    if (l.points.length < 6) return;
    const path: Vector3[] = [];
    for (let i = 0; i < l.points.length; i += 3)
      path.push(new Vector3(l.points[i], l.points[i + 1], l.points[i + 2]));
    const mesh = CreateTube(
      `line:${l.id}`,
      { path, radius: l.thickness / 2, tessellation: TUBE_TESSELLATION, cap: Mesh.CAP_ALL },
      scene,
    );
    const mat = material(scene, `line:${l.id}`, l.color);
    mesh.material = mat;
    tag(mesh, { kind: 'line', id: l.id });
    lines.set(l.id, { mesh, mat, key });
  };

  const prune = <T>(m: Map<string, T>, keep: ReadonlySet<string>, drop: (e: T) => void) => {
    for (const [id, e] of m) {
      if (!keep.has(id)) {
        drop(e);
        m.delete(id);
      }
    }
  };

  const applyHighlights = () => {
    for (const [id, e] of shapes) {
      const holder = locks.get(id);
      const selected = selection?.kind === 'shape' && selection.id === id;
      e.mesh.renderOutline = holder !== undefined || selected;
      e.mesh.outlineWidth = OUTLINE_WIDTH;
      e.mesh.outlineColor = holder ? color3(holder.color) : SELECTED_COLOR;
    }
    const highlight = (meshes: Mesh[], on: boolean) =>
      meshes.forEach((m) => {
        m.renderOutline = on;
        m.outlineWidth = OUTLINE_WIDTH / 2;
        m.outlineColor = SELECTED_COLOR;
      });
    for (const [id, e] of arrows)
      highlight([e.shaft, e.head], selection?.kind === 'arrow' && selection.id === id);
    for (const [id, e] of lines)
      highlight([e.mesh], selection?.kind === 'line' && selection.id === id);
  };

  const reconcile = () => {
    const snap = snapshot(doc);
    snap.shapes.forEach(syncShape);
    const byId = shapeById(snap.shapes);
    snap.arrows.forEach((a) => syncArrow(a, byId));
    snap.lines.forEach(syncLine);
    prune(shapes, new Set(snap.shapes.map((s) => s.id)), (e) => e.mesh.dispose(false, true));
    prune(arrows, new Set(snap.arrows.map((a) => a.id)), (e) => {
      e.shaft.dispose();
      e.head.dispose();
      e.mat.dispose();
    });
    prune(lines, new Set(snap.lines.map((l) => l.id)), (e) => {
      e.mesh.dispose();
      e.mat.dispose();
    });
    applyHighlights();
  };

  const observer = scene.onBeforeRenderObservable.add(() => {
    if (!dirty) return;
    dirty = false;
    reconcile();
  });

  return {
    metaOf: (mesh) => {
      const m = mesh?.metadata as ContentMeta | undefined;
      return m && typeof m.id === 'string' ? m : null;
    },
    shapeMesh: (id) => shapes.get(id)?.mesh ?? null,
    setLocks: (l) => {
      locks = l;
      applyHighlights();
    },
    setSelection: (s) => {
      selection = s;
      applyHighlights();
    },
    rendered: () => ({
      shapes: [...shapes.keys()].sort(),
      arrows: [...arrows.keys()].sort(),
      lines: [...lines.keys()].sort(),
    }),
    dispose: () => {
      for (const m of [yShapes, yArrows, yLines]) m.unobserveDeep(markDirty);
      scene.onBeforeRenderObservable.remove(observer);
      prune(shapes, new Set(), (e) => e.mesh.dispose(false, true));
      prune(arrows, new Set(), (e) => {
        e.shaft.dispose();
        e.head.dispose();
        e.mat.dispose();
      });
      prune(lines, new Set(), (e) => {
        e.mesh.dispose();
        e.mat.dispose();
      });
    },
  };
};
