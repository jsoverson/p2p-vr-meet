import { gainAt, type Falloff } from '../core/falloff';
import type { Settings } from '../core/settings';
import { VAD_IDLE, micOpen, speakingLevel, updateVad, type VadState } from '../core/speaking';
import { indicatorFor, outOfRangeTalkers, type Indicator } from '../core/voiceView';
import type { Peer } from '../net/peer';
import type { World } from '../scene/world';
import type { Mic } from './mic';
import { createSpatialAudio } from './spatial';

export type VoiceDebug = {
  readonly muted: boolean;
  readonly transmitting: boolean;
  readonly speaking: boolean;
  readonly peers: Readonly<
    Record<string, { gain: number | null; distance: number; indicator: Indicator; name: string }>
  >;
};

export type Voice = {
  attach(peer: Peer): void;
  detach(id: string): void;
  toggleMute(): void;
  debug(): VoiceDebug;
  dispose(): void;
};

export type VoiceOptions = {
  readonly ctx: AudioContext;
  readonly mic: Mic;
  readonly world: World;
  readonly settings: Settings;
  /** Out-of-range talker names whenever the list changes (empty if the HUD is disabled). */
  readonly onHud: (names: readonly string[]) => void;
  readonly onMute: (muted: boolean) => void;
};

const isTyping = (e: KeyboardEvent) =>
  e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

/** Proximity voice: mic gating and VAD, per-peer falloff and panning, speaking indicators. */
export const createVoice = ({ ctx, mic, world, settings, onHud, onMute }: VoiceOptions): Voice => {
  const spatial = createSpatialAudio(ctx);
  const falloff: Falloff = {
    fullRadius: settings.fullVolumeRadius,
    silenceRadius: settings.silenceRadius,
    curve: settings.falloffCurve,
  };

  let muted = false;
  let pttHeld = false;
  let vad: VadState = VAD_IDLE;
  const stats = new Map<
    string,
    { gain: number | null; distance: number; indicator: Indicator; name: string }
  >();
  let hudKey = '';

  const applyGate = () => mic.setOpen(micOpen(muted, settings.pushToTalk, pttHeld));
  applyGate();

  const toggleMute = () => {
    muted = !muted;
    applyGate();
    onMute(muted);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e) || e.repeat) return;
    if (e.code === 'KeyM') toggleMute();
    if (settings.pushToTalk && e.code === settings.pushToTalkKey) {
      pttHeld = true;
      applyGate();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === settings.pushToTalkKey && pttHeld) {
      pttHeld = false;
      applyGate();
    }
  };
  const resume = () => {
    if (ctx.state === 'suspended') void ctx.resume();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', resume);
  resume();

  const offFrame = world.onFrame(() => {
    const open = micOpen(muted, settings.pushToTalk, pttHeld);
    const level = open ? mic.level() : 0;
    vad = updateVad(vad, level, performance.now(), settings.voiceThreshold);
    world.setLocalSpeaking(speakingLevel(vad, level, settings.voiceThreshold));

    const { pos, yaw } = world.listener();
    spatial.setListener(pos[0], pos[1], pos[2], yaw);

    let key = '';
    world.forEachRemote((id, name, head, remoteLevel) => {
      const distance = Math.hypot(head[0] - pos[0], head[1] - pos[1], head[2] - pos[2]);
      const gain = gainAt(distance, falloff);
      spatial.setSource(id, head[0], head[1], head[2], gain);
      const indicator = indicatorFor(remoteLevel, distance, falloff);
      world.setIndicator(id, indicator);
      const s = stats.get(id);
      if (s) {
        s.gain = spatial.gainOf(id);
        s.distance = distance;
        s.indicator = indicator;
      } else stats.set(id, { gain: spatial.gainOf(id), distance, indicator, name });
      if (indicator === 'out-of-range') key += `${id},`;
    });

    if (key !== hudKey) {
      hudKey = key;
      onHud(settings.showOutOfRangeHud ? outOfRangeTalkers([...stats.values()]) : []);
    }
  });

  return {
    attach: (peer) => {
      const id = peer.info.sessionId;
      if (mic.track && mic.stream) peer.addTrack(mic.track, mic.stream);
      peer.onRemoteTrack((track, stream) => {
        if (track.kind === 'audio') spatial.addPeer(id, stream);
      });
    },
    detach: (id) => {
      spatial.removePeer(id);
      stats.delete(id);
    },
    toggleMute,
    debug: () => ({
      muted,
      transmitting: mic.track !== null && micOpen(muted, settings.pushToTalk, pttHeld),
      speaking: vad.speaking,
      peers: Object.fromEntries([...stats].map(([id, s]) => [id, { ...s }])),
    }),
    dispose: () => {
      offFrame();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', resume);
      spatial.dispose();
      mic.dispose();
      void ctx.close();
    },
  };
};
