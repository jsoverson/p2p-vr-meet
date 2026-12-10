/**
 * Desktop drawing tools (SPEC.md section 8): left mouse acts with the current tool; right mouse
 * stays free for looking. Writes go to the Y.Doc; rendering is ContentView's job.
 */
import '@babylonjs/core/Culling/ray';
import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { GizmoManager } from '@babylonjs/core/Gizmos/gizmoManager';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { canGrab, locksByShape, mustRelease } from '../core/locks';
import type { Vec3 } from '../core/pose';
import {
  addArrow,
  addLine,
  addShape,
  appendLinePoints,
  deleteArrow,
  deleteLine,
  deleteShape,
  updateShape,
} from '../core/roomDoc';
import {
  arrowPair,
  farEnough,
  placeOnSurface,
  rayOnDepthPlane,
  reduceTools,
  thicknessMeters,
  type ToolAction,
  type ToolState,
} from '../core/tools';
import type { ContentView } from './content';
import type { World } from './world';

/** Seconds between doc writes while dragging a gizmo, so others see the move live. */
const DRAG_WRITE_INTERVAL_MS = 100;
const PLANE_SIZE = 3;

export type DrawTools = {
  dispatch(action: ToolAction): void;
  state(): ToolState;
  deleteSelection(): void;
  dispose(): void;
};

export type DrawToolsOptions = {
  readonly world: World;
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly content: ContentView;
  readonly sessionId: string;
  readonly initial: ToolState;
  readonly onState: (s: ToolState) => void;
  readonly newId: () => string;
};

const v3 = (v: Vector3): Vec3 => [v.x, v.y, v.z];
const isTyping = (e: KeyboardEvent) =>
  e.target instanceof HTMLInputElement ||
  e.target instanceof HTMLTextAreaElement ||
  e.target instanceof HTMLSelectElement;

export const createDrawTools = ({
  world,
  doc,
  awareness,
  content,
  sessionId,
  initial,
  onState,
  newId,
}: DrawToolsOptions): DrawTools => {
  const { scene, camera, canvas } = world;
  let state = initial;

  // Depth-plane preview for the line tool, parented to the camera.
  const plane = CreatePlane('drawPlane', { size: PLANE_SIZE }, scene);
  const planeMat = new StandardMaterial('drawPlane', scene);
  planeMat.diffuseColor = new Color3(0.6, 0.8, 1);
  planeMat.emissiveColor = new Color3(0.3, 0.4, 0.5);
  planeMat.alpha = 0.08;
  planeMat.backFaceCulling = false;
  plane.material = planeMat;
  plane.isPickable = false;
  plane.parent = camera;

  const gizmos = new GizmoManager(scene);
  gizmos.usePointerToAttachGizmos = false;
  gizmos.clearGizmoOnEmptyPointerEvent = false;

  const states = () => awareness.getStates().values();

  const applyState = () => {
    plane.setEnabled(state.tool === 'line');
    plane.position.set(0, 0, state.depth);
    const sel = state.selection;
    const mesh =
      sel?.kind === 'shape' && state.tool === 'select' ? content.shapeMesh(sel.id) : null;
    gizmos.positionGizmoEnabled = state.gizmo === 'move';
    gizmos.rotationGizmoEnabled = state.gizmo === 'rotate';
    gizmos.scaleGizmoEnabled = state.gizmo === 'scale';
    gizmos.attachToMesh(mesh);
    content.setSelection(
      state.tool === 'arrow' && state.arrowFrom ? { kind: 'shape', id: state.arrowFrom } : sel,
    );
    const held = sel?.kind === 'shape' ? sel.id : null;
    if ((awareness.getLocalState()?.heldShapeId ?? null) !== held)
      awareness.setLocalStateField('heldShapeId', held);
    awareness.setLocalStateField('tool', state.tool);
  };

  const dispatch = (action: ToolAction) => {
    state = reduceTools(state, action);
    applyState();
    onState(state);
  };

  // Gizmo drags write the attached shape's transform to the doc.
  let lastDragWrite = 0;
  const writeAttached = () => {
    const sel = state.selection;
    const mesh = sel?.kind === 'shape' ? content.shapeMesh(sel.id) : null;
    if (!sel || !mesh) return;
    const q = mesh.rotationQuaternion;
    updateShape(doc, sel.id, {
      pos: v3(mesh.position),
      scale: v3(mesh.scaling),
      ...(q && { rot: [q.x, q.y, q.z, q.w] as const }),
    });
  };
  type DragSource = {
    readonly onDragObservable: { add(cb: () => void): unknown };
    readonly onDragEndObservable: { add(cb: () => void): unknown };
  };
  const hookGizmo = (g: DragSource | null) => {
    if (!g) return;
    g.onDragObservable.add(() => {
      const now = performance.now();
      if (now - lastDragWrite < DRAG_WRITE_INTERVAL_MS) return;
      lastDragWrite = now;
      writeAttached();
    });
    g.onDragEndObservable.add(writeAttached);
  };
  // Gizmos are created lazily when first enabled; enable each once to hook it.
  for (const mode of ['move', 'rotate', 'scale'] as const) {
    gizmos.positionGizmoEnabled = mode === 'move';
    gizmos.rotationGizmoEnabled = mode === 'rotate';
    gizmos.scaleGizmoEnabled = mode === 'scale';
  }
  hookGizmo(gizmos.gizmos.positionGizmo);
  hookGizmo(gizmos.gizmos.rotationGizmo);
  hookGizmo(gizmos.gizmos.scaleGizmo);

  const onAwareness = () => {
    content.setLocks(locksByShape(states(), sessionId));
    const sel = state.selection;
    if (sel?.kind === 'shape' && mustRelease(states(), sessionId, sel.id))
      dispatch({ type: 'select', selection: null });
  };
  awareness.on('change', onAwareness);

  // Pointer handling
  let drawingLine: { id: string; last: Vec3 | null } | null = null;

  const pickAt = (x: number, y: number) =>
    scene.pick(x, y, (m) => m.isPickable && m.isEnabled() && m.isVisible);

  const onGizmo = (x: number, y: number) =>
    gizmos.utilityLayer.utilityLayerScene.pick(x, y)?.hit === true;

  const depthPoint = (x: number, y: number): Vec3 | null => {
    const ray = scene.createPickingRay(x, y, null, camera);
    return rayOnDepthPlane(
      v3(camera.globalPosition),
      v3(camera.getDirection(Vector3.Forward())),
      state.depth,
      v3(ray.origin),
      v3(ray.direction),
    );
  };

  const placeShape = (x: number, y: number) => {
    const hit = pickAt(x, y);
    const normal = hit?.hit ? hit.getNormal(true) : null;
    const pos =
      hit?.hit && hit.pickedPoint && normal
        ? placeOnSurface(v3(hit.pickedPoint), v3(normal))
        : depthPoint(x, y);
    if (!pos) return;
    addShape(doc, {
      id: newId(),
      type: state.shapeType,
      pos,
      rot: [0, 0, 0, 1],
      scale: [1, 1, 1],
      color: state.color,
      createdBy: sessionId,
    });
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const x = e.offsetX;
    const y = e.offsetY;
    if (state.tool === 'select' && onGizmo(x, y)) return;

    switch (state.tool) {
      case 'shape':
        placeShape(x, y);
        return;
      case 'line': {
        const p = depthPoint(x, y);
        if (!p) return;
        const id = newId();
        addLine(doc, {
          id,
          points: p,
          color: state.color,
          thickness: thicknessMeters(state.thickness),
          createdBy: sessionId,
        });
        drawingLine = { id, last: p };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      case 'arrow': {
        const meta = content.metaOf(pickAt(x, y)?.pickedMesh);
        if (meta?.kind !== 'shape') {
          if (state.arrowFrom) dispatch({ type: 'arrowPick', shapeId: state.arrowFrom });
          return;
        }
        const pair = arrowPair(state, meta.id);
        if (pair)
          addArrow(doc, {
            id: newId(),
            from: pair[0],
            to: pair[1],
            color: state.color,
            thickness: thicknessMeters(state.thickness),
          });
        if (!pair || state.arrowFrom) dispatch({ type: 'arrowPick', shapeId: meta.id });
        return;
      }
      case 'select': {
        const meta = content.metaOf(pickAt(x, y)?.pickedMesh);
        if (meta?.kind === 'shape' && !canGrab(states(), sessionId, meta.id)) return;
        dispatch({ type: 'select', selection: meta });
        return;
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!drawingLine) return;
    const p = depthPoint(e.offsetX, e.offsetY);
    if (!p || !farEnough(drawingLine.last, p)) return;
    appendLinePoints(doc, drawingLine.id, p);
    drawingLine.last = p;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.button !== 0 || !drawingLine) return;
    drawingLine = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };

  const onWheel = (e: WheelEvent) => {
    if (state.tool !== 'line') return;
    e.preventDefault();
    dispatch({ type: 'depth', notches: -Math.sign(e.deltaY) });
  };

  const deleteSelection = () => {
    const sel = state.selection;
    if (!sel) return;
    if (sel.kind === 'shape') deleteShape(doc, sel.id);
    else if (sel.kind === 'arrow') deleteArrow(doc, sel.id);
    else deleteLine(doc, sel.id);
    dispatch({ type: 'select', selection: null });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e)) return;
    if (e.code === 'Delete' || e.code === 'Backspace') deleteSelection();
    else if (e.code === 'Escape') dispatch({ type: 'select', selection: null });
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);

  awareness.setLocalStateField('heldShapeId', null);
  applyState();

  return {
    dispatch,
    state: () => state,
    deleteSelection,
    dispose: () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      awareness.off('change', onAwareness);
      gizmos.dispose();
      plane.dispose(false, true);
    },
  };
};
