import { describe, expect, it } from 'vitest';
import { indicatorFor, outOfRangeTalkers } from './voiceView';

const f = { fullRadius: 2, silenceRadius: 10, curve: 'linear' } as const;

describe('indicatorFor', () => {
  it('maps level and distance to the icon state', () => {
    expect(indicatorFor(0, 1, f)).toBe('none');
    expect(indicatorFor(0.5, 1, f)).toBe('speaking');
    expect(indicatorFor(0.5, 9, f)).toBe('speaking');
    expect(indicatorFor(0.5, 10, f)).toBe('out-of-range');
    expect(indicatorFor(0, 20, f)).toBe('none');
  });
});

describe('outOfRangeTalkers', () => {
  it('lists only out-of-range speakers, sorted', () => {
    expect(
      outOfRangeTalkers([
        { name: 'Sam', indicator: 'out-of-range' },
        { name: 'Bo', indicator: 'speaking' },
        { name: 'Alex', indicator: 'out-of-range' },
      ]),
    ).toEqual(['Alex', 'Sam']);
  });
});
