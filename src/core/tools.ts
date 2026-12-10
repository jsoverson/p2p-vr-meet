/** Desktop drawing tool state (SPEC.md section 8) as a pure reducer. */
import { SHAPE_SIZE } from './arrowRoute';
import type { Vec3 } from './pose';
import { THICKNESS, type ShapeType } from './roomDoc';

export const TOOLS = ['select', 'shape', 'line', 'arrow'] as const;
export type Tool = (typeof TOOLS)[number];
export const GIZMO_MODES = ['move', 'rotate', 'scale'] as const;
export type GizmoMode = (typeof GIZMO_MODES)[number];
export const THICKNESS_NAMES = ['thin', 'medium', 'thick'] as const;
export type ThicknessName = (typeof THICKNESS_NAMES)[number];

export type Selection = { readonly kind: 'shape' | 'line' | 'arrow'; readonly id: string };

export type ToolState = {
  readonly tool: Tool;
  readonly shapeType: ShapeType;
  readonly color: string;
  readonly thickness: ThicknessName;
  readonly gizmo: GizmoMode;
  /** Distance of the line-drawing plane from the eye, meters. */
  readonly depth: number;
  /** First shape picked by the arrow tool. */
  readonly arrowFrom: string | null;
  readonly selection: Selection | null;
};

export const DEPTH_MIN = 0.5;
export const DEPTH_MAX = 10;
export const DEPTH_STEP = 0.25;
export const DEPTH_DEFAULT = 2;
/** Freehand points closer than this to the previous one are skipped. */
export const MIN_POINT_SPACING = 0.01;

export const initialTools = (color: string, thickness: ThicknessName): ToolState => ({
  tool: 'select',
  shapeType: 'cube',
  color,
  thickness,
  gizmo: 'move',
  depth: DEPTH_DEFAULT,
  arrowFrom: null,
  selection: null,
});

export type ToolAction =
  | { readonly type: 'tool'; readonly tool: Tool }
  | { readonly type: 'shapeType'; readonly shapeType: ShapeType }
  | { readonly type: 'color'; readonly color: string }
  | { readonly type: 'thickness'; readonly thickness: ThicknessName }
  | { readonly type: 'gizmo'; readonly gizmo: GizmoMode }
  /** Mouse wheel notches; positive pushes the plane away. */
  | { readonly type: 'depth'; readonly notches: number }
  | { readonly type: 'arrowPick'; readonly shapeId: string }
  | { readonly type: 'select'; readonly selection: Selection | null };

export const reduceTools = (s: ToolState, a: ToolAction): ToolState => {
  switch (a.type) {
    case 'tool':
      return {
        ...s,
        tool: a.tool,
        arrowFrom: null,
        selection: a.tool === 'select' ? s.selection : null,
      };
    case 'shapeType':
      return { ...s, shapeType: a.shapeType };
    case 'color':
      return { ...s, color: a.color };
    case 'thickness':
      return { ...s, thickness: a.thickness };
    case 'gizmo':
      return { ...s, gizmo: a.gizmo };
    case 'depth': {
      const d = s.depth + a.notches * DEPTH_STEP;
      return { ...s, depth: Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, d)) };
    }
    case 'arrowPick':
      return { ...s, arrowFrom: s.arrowFrom === null ? a.shapeId : null };
    case 'select':
      return { ...s, selection: a.selection };
  }
};

/**
 * Result of an arrow-tool click: the pair to connect once a second, different shape is picked.
 */
export const arrowPair = (s: ToolState, shapeId: string): readonly [string, string] | null =>
  s.arrowFrom !== null && s.arrowFrom !== shapeId ? [s.arrowFrom, shapeId] : null;

export const thicknessMeters = (t: ThicknessName): number => THICKNESS[THICKNESS_NAMES.indexOf(t)]!;

/** Center for a new shape resting on a picked surface. */
export const placeOnSurface = (point: Vec3, normal: Vec3): Vec3 => {
  const h = SHAPE_SIZE / 2;
  return [point[0] + normal[0] * h, point[1] + normal[1] * h, point[2] + normal[2] * h];
};

export const pointAlongRay = (origin: Vec3, dir: Vec3, distance: number): Vec3 => [
  origin[0] + dir[0] * distance,
  origin[1] + dir[1] * distance,
  origin[2] + dir[2] * distance,
];

/**
 * Intersects a ray with the camera-facing drawing plane `depth` meters along `forward` from
 * `eye`. Returns null if the ray is parallel to or points away from the plane.
 */
export const rayOnDepthPlane = (
  eye: Vec3,
  forward: Vec3,
  depth: number,
  rayOrigin: Vec3,
  rayDir: Vec3,
): Vec3 | null => {
  const denom = forward[0] * rayDir[0] + forward[1] * rayDir[1] + forward[2] * rayDir[2];
  if (denom <= 1e-6) return null;
  const planePoint = pointAlongRay(eye, forward, depth);
  const t =
    (forward[0] * (planePoint[0] - rayOrigin[0]) +
      forward[1] * (planePoint[1] - rayOrigin[1]) +
      forward[2] * (planePoint[2] - rayOrigin[2])) /
    denom;
  return t > 0 ? pointAlongRay(rayOrigin, rayDir, t) : null;
};

export const farEnough = (prev: Vec3 | null, next: Vec3): boolean =>
  prev === null ||
  Math.hypot(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]) >= MIN_POINT_SPACING;
