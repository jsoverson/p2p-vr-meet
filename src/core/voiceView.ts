import { isOutOfRange, type Falloff } from './falloff';
import { REMOTE_SPEAKING_LEVEL } from './speaking';

export type Indicator = 'none' | 'speaking' | 'out-of-range';

/** Speaking icon state for a remote avatar (SPEC.md section 9). */
export const indicatorFor = (level: number, distance: number, f: Falloff): Indicator =>
  level <= REMOTE_SPEAKING_LEVEL ? 'none' : isOutOfRange(distance, f) ? 'out-of-range' : 'speaking';

/** Names for the "Talking out of range" HUD, sorted for stable display. */
export const outOfRangeTalkers = (
  remotes: ReadonlyArray<{ readonly name: string; readonly indicator: Indicator }>,
): readonly string[] =>
  remotes
    .filter((r) => r.indicator === 'out-of-range')
    .map((r) => r.name)
    .sort((a, b) => a.localeCompare(b));
