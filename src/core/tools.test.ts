import { describe, expect, it } from 'vitest';
import { SHAPE_SIZE } from './arrowRoute';
import {
  DEPTH_MAX,
  DEPTH_MIN,
  arrowPair,
  farEnough,
  initialTools,
  placeOnSurface,
  rayOnDepthPlane,
  reduceTools,
  thicknessMeters,
} from './tools';

const s0 = initialTools('#3b82f6', 'medium');

describe('reduceTools', () => {
  it('switching tools clears arrow progress and non-select selection', () => {
    const picked = reduceTools(reduceTools(s0, { type: 'tool', tool: 'arrow' }), {
      type: 'arrowPick',
      shapeId: 'a',
    });
    expect(picked.arrowFrom).toBe('a');
    const line = reduceTools(picked, { type: 'tool', tool: 'line' });
    expect(line.arrowFrom).toBeNull();
    const selected = reduceTools(s0, { type: 'select', selection: { kind: 'shape', id: 's' } });
    expect(reduceTools(selected, { type: 'tool', tool: 'select' }).selection).not.toBeNull();
    expect(reduceTools(selected, { type: 'tool', tool: 'shape' }).selection).toBeNull();
  });

  it('clamps depth', () => {
    expect(reduceTools(s0, { type: 'depth', notches: 1000 }).depth).toBe(DEPTH_MAX);
    expect(reduceTools(s0, { type: 'depth', notches: -1000 }).depth).toBe(DEPTH_MIN);
    expect(reduceTools(s0, { type: 'depth', notches: 2 }).depth).toBe(2.5);
  });
});

describe('arrowPair', () => {
  it('needs a first pick and a different second shape', () => {
    expect(arrowPair(s0, 'a')).toBeNull();
    const first = reduceTools(s0, { type: 'arrowPick', shapeId: 'a' });
    expect(arrowPair(first, 'a')).toBeNull();
    expect(arrowPair(first, 'b')).toEqual(['a', 'b']);
  });
});

describe('geometry helpers', () => {
  it('places shapes resting on the surface', () => {
    expect(placeOnSurface([1, 0, 2], [0, 1, 0])).toEqual([1, SHAPE_SIZE / 2, 2]);
  });

  it('intersects the depth plane', () => {
    const p = rayOnDepthPlane([0, 1.6, 0], [0, 0, 1], 2, [0, 1.6, 0], [0.6, 0, 0.8])!;
    expect(p[2]).toBeCloseTo(2);
    expect(p[0]).toBeCloseTo(1.5);
    expect(rayOnDepthPlane([0, 0, 0], [0, 0, 1], 2, [0, 0, 0], [0, 0, -1])).toBeNull();
  });

  it('filters close points and maps thickness names', () => {
    expect(farEnough(null, [0, 0, 0])).toBe(true);
    expect(farEnough([0, 0, 0], [0.001, 0, 0])).toBe(false);
    expect(farEnough([0, 0, 0], [0.02, 0, 0])).toBe(true);
    expect(thicknessMeters('thick')).toBe(0.05);
  });
});
