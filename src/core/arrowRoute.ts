/**
 * Arrow geometry between two shapes. Shapes are approximated by bounding spheres; the arrow
 * runs between the sphere surfaces along the line joining the centers.
 */
import type { Vec3 } from './pose';

/** Edge length (meters) of a shape at scale 1. */
export const SHAPE_SIZE = 0.5;
/** Arrowhead length and radius as multiples of the arrow thickness. */
export const HEAD_LENGTH_RATIO = 4;
export const HEAD_RADIUS_RATIO = 2.5;

export type Endpoint = { readonly pos: Vec3; readonly scale: Vec3 };
export type ArrowRoute = {
  readonly start: Vec3;
  /** Where the shaft ends and the head begins. */
  readonly shaftEnd: Vec3;
  /** Tip of the head, on B's surface. */
  readonly tip: Vec3;
  /** Unit direction from A to B. */
  readonly dir: Vec3;
  readonly shaftLength: number;
  readonly headLength: number;
};

export const boundingRadius = (scale: Vec3): number =>
  (SHAPE_SIZE / 2) * Math.max(Math.abs(scale[0]), Math.abs(scale[1]), Math.abs(scale[2]));

const along = (p: Vec3, d: Vec3, t: number): Vec3 => [
  p[0] + d[0] * t,
  p[1] + d[1] * t,
  p[2] + d[2] * t,
];

/** Returns null when the shapes overlap and there is no room for an arrow. */
export const routeArrow = (a: Endpoint, b: Endpoint, thickness: number): ArrowRoute | null => {
  const delta: Vec3 = [b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]];
  const dist = Math.hypot(...delta);
  const ra = boundingRadius(a.scale);
  const rb = boundingRadius(b.scale);
  const span = dist - ra - rb;
  if (dist === 0 || span <= 0) return null;
  const dir: Vec3 = [delta[0] / dist, delta[1] / dist, delta[2] / dist];
  const headLength = Math.min(span / 2, thickness * HEAD_LENGTH_RATIO);
  const start = along(a.pos, dir, ra);
  const tip = along(b.pos, dir, -rb);
  return {
    start,
    shaftEnd: along(tip, dir, -headLength),
    tip,
    dir,
    shaftLength: span - headLength,
    headLength,
  };
};
