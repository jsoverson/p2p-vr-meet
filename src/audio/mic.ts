import { rms } from '../core/speaking';

export type Mic = {
  /** Null when the mic is unavailable or permission was denied. */
  readonly stream: MediaStream | null;
  readonly track: MediaStreamTrack | null;
  /** RMS of the post-gain signal (0 when unavailable). */
  level(): number;
  /** Enables or disables transmission. A disabled track sends silence. */
  setOpen(open: boolean): void;
  setGain(gain: number): void;
  dispose(): void;
};

const ANALYSER_SIZE = 1024;

/**
 * Captures the microphone with echo cancellation, noise suppression and AGC, applies the input
 * gain in Web Audio, and exposes the processed track for sending.
 */
export const openMic = async (ctx: AudioContext, gain: number): Promise<Mic> => {
  let raw: MediaStream;
  try {
    raw = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    console.warn('microphone unavailable', err);
    return {
      stream: null,
      track: null,
      level: () => 0,
      setOpen: () => {},
      setGain: () => {},
      dispose: () => {},
    };
  }

  const source = ctx.createMediaStreamSource(raw);
  const gainNode = ctx.createGain();
  gainNode.gain.value = gain;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = ANALYSER_SIZE;
  const dest = ctx.createMediaStreamDestination();
  source.connect(gainNode);
  gainNode.connect(analyser);
  gainNode.connect(dest);

  const buf = new Float32Array(ANALYSER_SIZE);
  const track = dest.stream.getAudioTracks()[0] ?? null;

  return {
    stream: dest.stream,
    track,
    level: () => {
      analyser.getFloatTimeDomainData(buf);
      return rms(buf);
    },
    setOpen: (open) => {
      if (track) track.enabled = open;
    },
    setGain: (g) => {
      gainNode.gain.value = g;
    },
    dispose: () => {
      raw.getTracks().forEach((t) => t.stop());
      track?.stop();
      source.disconnect();
      gainNode.disconnect();
    },
  };
};
