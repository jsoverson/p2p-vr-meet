import { ERROR_TEXT, type SessionStatus } from '../core/session';
import type { PeerView } from '../net/mesh';
import { joinRoom, type Session, type SessionView } from '../net/session';
import { h } from './dom';

export type RoomOptions = {
  readonly code: string;
  readonly name: string;
  readonly origin: string;
  readonly navigate: (hash: string) => void;
  readonly onSession: (session: Session | null) => void;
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
  const hud = h(
    'div',
    { class: 'hud' },
    h('div', {}, 'Room ', h('strong', { 'data-testid': 'room-code' }, opts.code)),
    status,
    peers,
    h(
      'button',
      { type: 'button', 'data-testid': 'leave', onclick: () => opts.navigate('#/') },
      'Leave',
    ),
  );
  root.replaceChildren(h('div', { class: 'room' }, canvas, hud));

  const render = ({ status: s, peers: list }: SessionView) => {
    status.textContent = statusText(s);
    status.dataset.phase = s.phase;
    status.classList.toggle('error', s.phase === 'rejected');
    peers.replaceChildren(...[...list].sort(byName).map(peerItem));
  };
  render({ status: { phase: 'connecting' }, peers: [] });

  let disposed = false;
  let session: Session | null = null;
  let disposeScene: (() => void) | null = null;

  void import('../scene/createScene').then(({ createScene }) => {
    if (!disposed) disposeScene = createScene(canvas);
  });

  void joinRoom({
    origin: opts.origin,
    roomCode: opts.code,
    sessionId: crypto.randomUUID(),
    name: opts.name,
    onChange: (v) => {
      if (!disposed) render(v);
    },
  }).then((s) => {
    if (disposed) return s.leave();
    session = s;
    opts.onSession(s);
  });

  return () => {
    disposed = true;
    session?.leave();
    opts.onSession(null);
    disposeScene?.();
    root.replaceChildren();
  };
};
