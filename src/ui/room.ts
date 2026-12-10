import { ERROR_TEXT, type SessionStatus } from '../core/session';
import type { PeerView } from '../net/mesh';
import { joinRoom, type Session, type SessionView } from '../net/session';
import { h } from './dom';
import { profileFromSettings } from '../core/avatarLook';
import type { Settings } from '../core/settings';
import { createPresence, type Presence } from '../net/presence';
import type { World } from '../scene/world';
import { openMic } from '../audio/mic';
import { createVoice, type Voice } from '../audio/voice';

export type RoomOptions = {
  readonly code: string;
  readonly name: string;
  readonly settings: Settings;
  readonly origin: string;
  readonly navigate: (hash: string) => void;
  readonly onSession: (session: Session | null) => void;
  readonly onRuntime: (runtime: { world: World; voice: Voice } | null) => void;
};

const statusText = (s: SessionStatus): string => {
  switch (s.phase) {
    case 'connecting':
      return 'Connecting...';
    case 'joined':
      return `Joined as ${s.self.name}`;
    case 'rejected':
      return ERROR_TEXT[s.code];
    case 'disconnected':
      return 'Disconnected';
  }
};

const byName = (a: PeerView, b: PeerView) =>
  a.name.localeCompare(b.name) || a.sessionId.localeCompare(b.sessionId);

const peerItem = (p: PeerView) =>
  h('li', { 'data-peer-id': p.sessionId, 'data-state': p.state }, p.name);

export const mountRoom = (root: HTMLElement, opts: RoomOptions) => {
  const canvas = h('canvas', { 'data-testid': 'scene' }) as HTMLCanvasElement;
  const status = h('div', { 'data-testid': 'room-status', role: 'status' });
  const peers = h('ul', { 'data-testid': 'peer-list' });
  const muteButton = h(
    'button',
    { type: 'button', 'data-testid': 'mute', disabled: '' },
    'Mute (M)',
  );
  const outOfRange = h('div', { class: 'out-of-range', 'data-testid': 'out-of-range', hidden: '' });
  const hud = h(
    'div',
    { class: 'hud' },
    h('div', {}, 'Room ', h('strong', { 'data-testid': 'room-code' }, opts.code)),
    status,
    peers,
    muteButton,
    h(
      'button',
      { type: 'button', 'data-testid': 'leave', onclick: () => opts.navigate('#/') },
      'Leave',
    ),
  );
  root.replaceChildren(h('div', { class: 'room' }, canvas, hud, outOfRange));

  const renderMute = (muted: boolean) => {
    muteButton.textContent = muted ? 'Unmute (M)' : 'Mute (M)';
    muteButton.dataset.muted = String(muted);
  };
  const renderHud = (names: readonly string[]) => {
    outOfRange.hidden = names.length === 0;
    outOfRange.textContent = `Talking out of range: ${names.join(', ')}`;
  };

  const render = ({ status: s, peers: list }: SessionView) => {
    status.textContent = statusText(s);
    status.dataset.phase = s.phase;
    status.classList.toggle('error', s.phase === 'rejected');
    peers.replaceChildren(...[...list].sort(byName).map(peerItem));
  };
  render({ status: { phase: 'connecting' }, peers: [] });

  let disposed = false;
  let session: Session | null = null;
  let world: World | null = null;
  let presence: Presence | null = null;
  let voice: Voice | null = null;

  // Scene and mic come first so presence and voice can attach as soon as peers connect.
  void (async () => {
    const [{ createWorld }, ctx] = [await import('../scene/world'), new AudioContext()];
    const mic = await openMic(ctx, opts.settings.inputGain);
    if (disposed) {
      mic.dispose();
      void ctx.close();
      return;
    }
    const profile = profileFromSettings(opts.settings);
    const w = createWorld({ canvas, settings: opts.settings, profile, name: opts.name });
    const p = createPresence(w, profile);
    const v = createVoice({
      ctx,
      mic,
      world: w,
      settings: opts.settings,
      onHud: renderHud,
      onMute: renderMute,
    });
    world = w;
    presence = p;
    voice = v;
    opts.onRuntime({ world: w, voice: v });
    muteButton.addEventListener('click', () => v.toggleMute());
    muteButton.toggleAttribute('disabled', mic.track === null);
    if (!mic.track) muteButton.textContent = 'No microphone';

    const s = await joinRoom({
      origin: opts.origin,
      roomCode: opts.code,
      sessionId: crypto.randomUUID(),
      name: opts.name,
      onChange: (view) => {
        if (!disposed) render(view);
      },
      onPeerAdded: (peer) => {
        p.attach(peer);
        v.attach(peer);
      },
      onPeerRemoved: (id) => {
        p.detach(id);
        v.detach(id);
      },
    });
    if (disposed) return s.leave();
    session = s;
    opts.onSession(s);
  })();

  return () => {
    disposed = true;
    session?.leave();
    presence?.dispose();
    voice?.dispose();
    world?.dispose();
    opts.onSession(null);
    opts.onRuntime(null);
    root.replaceChildren();
  };
};
