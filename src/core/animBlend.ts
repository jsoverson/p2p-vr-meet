import { LOCOMOTION, type Locomotion } from './pose';

export type Weights = Readonly<Record<Locomotion, number>>;

export const IDLE_WEIGHTS: Weights = { idle: 1, walk: 0, run: 0 };
/** Seconds to fully cross-fade between locomotion clips. */
export const BLEND_SECONDS = 0.2;

/** Moves weights toward the target clip at a constant rate; they always sum to 1. */
export const blendToward = (
  w: Weights,
  target: Locomotion,
  dt: number,
  seconds: number = BLEND_SECONDS,
): Weights => {
  const rate = Math.max(0, seconds > 0 ? dt / seconds : 1);
  const next = Object.fromEntries(
    LOCOMOTION.map((k) => {
      const goal = k === target ? 1 : 0;
      const v = w[k];
      return [k, goal > v ? Math.min(goal, v + rate) : Math.max(goal, v - rate)];
    }),
  ) as Record<Locomotion, number>;
  const sum = LOCOMOTION.reduce((s, k) => s + next[k], 0);
  return sum > 0
    ? (Object.fromEntries(LOCOMOTION.map((k) => [k, next[k] / sum])) as Weights)
    : IDLE_WEIGHTS;
};
