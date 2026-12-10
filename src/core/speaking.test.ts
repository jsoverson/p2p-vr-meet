import { describe, expect, it } from 'vitest';
import {
  REMOTE_SPEAKING_LEVEL,
  VAD_IDLE,
  micOpen,
  rms,
  speakingLevel,
  updateVad,
} from './speaking';

describe('rms', () => {
  it('computes root mean square', () => {
    expect(rms(new Float32Array([1, -1, 1, -1]))).toBe(1);
    expect(rms(new Float32Array([]))).toBe(0);
  });
});

describe('updateVad', () => {
  it('turns on above threshold and holds through short gaps', () => {
    let s = updateVad(VAD_IDLE, 0.1, 0, 0.05, 300);
    expect(s.speaking).toBe(true);
    s = updateVad(s, 0, 200, 0.05, 300);
    expect(s.speaking).toBe(true);
    s = updateVad(s, 0, 301, 0.05, 300);
    expect(s.speaking).toBe(false);
  });

  it('returns the same object when nothing changes', () => {
    expect(updateVad(VAD_IDLE, 0, 10, 0.05)).toBe(VAD_IDLE);
  });
});

describe('speakingLevel', () => {
  it('is 0 when silent and above the remote threshold when speaking', () => {
    expect(speakingLevel(VAD_IDLE, 0.5, 0.02)).toBe(0);
    const on = { speaking: true, lastAboveMs: 0 };
    expect(speakingLevel(on, 0.021, 0.02)).toBeGreaterThan(REMOTE_SPEAKING_LEVEL);
    expect(speakingLevel(on, 5, 0.02)).toBe(1);
  });
});

describe('micOpen', () => {
  it('applies mute and push-to-talk', () => {
    expect(micOpen(false, false, false)).toBe(true);
    expect(micOpen(true, false, true)).toBe(false);
    expect(micOpen(false, true, false)).toBe(false);
    expect(micOpen(false, true, true)).toBe(true);
  });
});
