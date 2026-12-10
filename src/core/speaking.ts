/** Voice activity detection: RMS over a threshold, held briefly so speech does not flicker. */

export const SPEAKING_HOLD_MS = 300;
/** Remote levels above this show the speaking indicator. */
export const REMOTE_SPEAKING_LEVEL = 0.05;

export type VadState = { readonly speaking: boolean; readonly lastAboveMs: number };
export const VAD_IDLE: VadState = { speaking: false, lastAboveMs: -Infinity };

export const rms = (samples: Float32Array): number => {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
};

export const updateVad = (
  s: VadState,
  level: number,
  nowMs: number,
  threshold: number,
  holdMs: number = SPEAKING_HOLD_MS,
): VadState => {
  const lastAboveMs = level >= threshold ? nowMs : s.lastAboveMs;
  const speaking = nowMs - lastAboveMs <= holdMs;
  return speaking === s.speaking && lastAboveMs === s.lastAboveMs ? s : { speaking, lastAboveMs };
};

/**
 * Level sent in pose packets: 0 when silent, otherwise the RMS relative to the threshold,
 * floored so a quiet speaker still registers remotely.
 */
export const speakingLevel = (s: VadState, level: number, threshold: number): number =>
  s.speaking ? Math.min(1, Math.max(REMOTE_SPEAKING_LEVEL * 2, level / (threshold * 10))) : 0;

/** Whether the mic should transmit: muted wins; push-to-talk requires the key held. */
export const micOpen = (muted: boolean, pushToTalk: boolean, pttHeld: boolean): boolean =>
  !muted && (!pushToTalk || pttHeld);
