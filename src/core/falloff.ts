/**
 * Proximity voice gain from distance (SPEC.md section 9): 1 within the full-volume radius,
 * 0 at and beyond the silence radius, shaped by the curve in between.
 */
export const FALLOFF_CURVES = ['linear', 'inverse', 'exponential'] as const;
export type FalloffCurve = (typeof FALLOFF_CURVES)[number];

export type Falloff = {
  readonly fullRadius: number;
  readonly silenceRadius: number;
  readonly curve: FalloffCurve;
};

/** Steepness of the inverse curve: gain is (1 - x) / (1 + k x). */
export const INVERSE_K = 3;
/** Steepness of the exponential curve: e^(-k x), rescaled to hit 0 at x = 1. */
export const EXPONENTIAL_K = 4;

const shape = (curve: FalloffCurve, x: number): number => {
  switch (curve) {
    case 'linear':
      return 1 - x;
    case 'inverse':
      return (1 - x) / (1 + INVERSE_K * x);
    case 'exponential':
      return (
        (Math.exp(-EXPONENTIAL_K * x) - Math.exp(-EXPONENTIAL_K)) / (1 - Math.exp(-EXPONENTIAL_K))
      );
  }
};

export const gainAt = (distance: number, { fullRadius, silenceRadius, curve }: Falloff): number => {
  if (distance <= fullRadius) return 1;
  if (distance >= silenceRadius) return 0;
  const x = (distance - fullRadius) / (silenceRadius - fullRadius);
  return Math.min(1, Math.max(0, shape(curve, x)));
};

export const isOutOfRange = (distance: number, f: Falloff): boolean => distance >= f.silenceRadius;
