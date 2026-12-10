/**
 * Per-peer spatial audio: MediaStreamSource -> GainNode (distance falloff) -> PannerNode (HRTF)
 * -> destination. Distance attenuation is ours; the panner only positions the sound.
 *
 * Babylon is left-handed and Web Audio right-handed; negating z converts between them.
 */

/** Seconds for gain changes to settle, to avoid zipper noise as people move. */
const GAIN_SMOOTHING = 0.05;

type Channel = {
  readonly element: HTMLAudioElement;
  readonly source: MediaStreamAudioSourceNode;
  readonly gain: GainNode;
  readonly panner: PannerNode;
  target: number;
};

export type SpatialAudio = {
  addPeer(id: string, stream: MediaStream): void;
  removePeer(id: string): void;
  setListener(x: number, y: number, z: number, yaw: number): void;
  setSource(id: string, x: number, y: number, z: number, gain: number): void;
  /** Live GainNode value for a peer (lags the target by the smoothing time), or null if it has no audio. */
  gainOf(id: string): number | null;
  dispose(): void;
};

const setParam = (p: AudioParam, v: number, ctx: AudioContext) =>
  p.setTargetAtTime(v, ctx.currentTime, GAIN_SMOOTHING);

export const createSpatialAudio = (ctx: AudioContext): SpatialAudio => {
  const channels = new Map<string, Channel>();
  const l = ctx.listener;

  const removePeer = (id: string) => {
    const c = channels.get(id);
    if (!c) return;
    c.source.disconnect();
    c.gain.disconnect();
    c.panner.disconnect();
    c.element.srcObject = null;
    channels.delete(id);
  };

  return {
    addPeer: (id, stream) => {
      removePeer(id);
      // Chrome only pulls remote WebRTC audio into Web Audio if a media element plays it too.
      const element = new Audio();
      element.muted = true;
      element.srcObject = stream;
      void element.play().catch(() => {});

      const source = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = new PannerNode(ctx, {
        panningModel: 'HRTF',
        distanceModel: 'linear',
        rolloffFactor: 0,
      });
      source.connect(gain).connect(panner).connect(ctx.destination);
      channels.set(id, { element, source, gain, panner, target: 0 });
    },
    removePeer,
    setListener: (x, y, z, yaw) => {
      // Babylon forward is (sin yaw, 0, cos yaw); flip z for Web Audio.
      const fx = Math.sin(yaw);
      const fz = -Math.cos(yaw);
      if (l.positionX) {
        l.positionX.value = x;
        l.positionY.value = y;
        l.positionZ.value = -z;
        l.forwardX.value = fx;
        l.forwardY.value = 0;
        l.forwardZ.value = fz;
        l.upX.value = 0;
        l.upY.value = 1;
        l.upZ.value = 0;
      } else {
        l.setPosition(x, y, -z);
        l.setOrientation(fx, 0, fz, 0, 1, 0);
      }
    },
    setSource: (id, x, y, z, g) => {
      const c = channels.get(id);
      if (!c) return;
      c.panner.positionX.value = x;
      c.panner.positionY.value = y;
      c.panner.positionZ.value = -z;
      if (c.target !== g) {
        c.target = g;
        setParam(c.gain.gain, g, ctx);
      }
    },
    gainOf: (id) => channels.get(id)?.gain.gain.value ?? null,
    dispose: () => {
      for (const id of [...channels.keys()]) removePeer(id);
    },
  };
};
