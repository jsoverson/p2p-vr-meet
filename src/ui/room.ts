import { ERROR_TEXT, type SessionStatus } from '../core/session';
import type { PeerView } from '../net/mesh';
import { joinRoom, type Session, type SessionView } from '../net/session';
import { h } from './dom';
import { profileFromSettings } from '../core/avatarLook';
import type { Settings } from '../core/settings';
import { createPresence } from '../net/presence';
import type { World } from '../scene/world';
import { openMic } from '../audio/mic';
import { createVoice, type Voice } from '../audio/voice';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { Awareness } from 'y-protocols/awareness';
import { createRoomSync } from '../net/roomSync';
import { exportJson, parseExport, replaceContent } from '../core/roomDoc';
import { initialTools } from '../core/tools';
import type { ContentView } from '../scene/content';
import type { DrawTools } from '../scene/drawTools';
import { createToolbar } from './toolbar';

/** Live room objects, exposed to the dev-only test hook. */
export type Runtime = {
  readonly world: World;
  readonly voice: Voice;
  readonly doc: Y.Doc;
  readonly content: ContentView;
  readonly tools: DrawTools;
};

export type RoomOptions = {
  readonly code: string;
  readonly name: string;
  readonly settings: Settings;
  readonly origin: string;
  readonly navigate: (hash: string) => void;
  readonly onSession: (session: Session | null) => void;
  readonly onRuntime: (runtime: Runtime | null) => void;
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
  const notice = h('div', { class: 'error', 'data-testid': 'notice', role: 'alert' });
  const alertText = (text: string) => {
    notice.textContent = text;
  };
  const outOfRange = h('div', { class: 'out-of-range', 'data-testid': 'out-of-range', hidden: '' });
  const hud = h(
    'div',
    { class: 'hud' },
    h('div', {}, 'Room ', h('strong', { 'data-testid': 'room-code' }, opts.code)),
    status,
    notice,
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
  const cleanup: Array<() => void> = [];

  const download = (name: string, text: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = h('a', { href: url, download: name });
    a.click();
    URL.revokeObjectURL(url);
  };

  // Scene, mic and local doc come first so everything can attach as soon as peers connect.
  void (async () => {
    const sessionId = crypto.randomUUID();
    const [{ createWorld }, { createContentView }, { createDrawTools }, ctx] = [
      await import('../scene/world'),
      await import('../scene/content'),
      await import('../scene/drawTools'),
      new AudioContext(),
    ];
    const doc = new Y.Doc();
    const persistence = new IndexeddbPersistence(`p2pvr:${opts.code}`, doc);
    cleanup.push(
      () => void persistence.destroy(),
      () => doc.destroy(),
    );
    const [mic] = await Promise.all([
      openMic(ctx, opts.settings.inputGain),
      persistence.whenSynced,
    ]);
    if (disposed) {
      mic.dispose();
      void ctx.close();
      cleanup
        .splice(0)
        .reverse()
        .forEach((f) => f());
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
    const awareness = new Awareness(doc);
    awareness.setLocalState({ sessionId, name: opts.name });
    const sync = createRoomSync(doc, awareness);
    const content = createContentView(w.scene, doc);

    const toolbar = createToolbar({
      dispatch: (a) => tools.dispatch(a),
      onDelete: () => tools.deleteSelection(),
      onExport: () => download(`room-${opts.code}.json`, JSON.stringify(exportJson(doc), null, 2)),
      onImport: (file) =>
        void file.text().then((text) => {
          let parsed: unknown = null;
          try {
            parsed = JSON.parse(text);
          } catch {
            // falls through to the invalid-file message
          }
          const imported = parseExport(parsed);
          if (!imported) return void alertText('Not a room export file');
          if (confirm('Replace everything in this room with the imported file?'))
            replaceContent(doc, imported);
        }),
    });
    const tools = createDrawTools({
      world: w,
      doc,
      awareness,
      content,
      sessionId,
      initial: initialTools(opts.settings.drawColor, opts.settings.drawThickness),
      onState: toolbar.render,
      newId: () => crypto.randomUUID(),
    });
    toolbar.render(tools.state());
    root.firstElementChild?.append(toolbar.el);

    cleanup.push(
      () => tools.dispose(),
      () => content.dispose(),
      () => sync.dispose(),
      () => awareness.destroy(),
      () => p.dispose(),
      () => v.dispose(),
      () => w.dispose(),
    );
    opts.onRuntime({ world: w, voice: v, doc, content, tools });
    muteButton.addEventListener('click', () => v.toggleMute());
    muteButton.toggleAttribute('disabled', mic.track === null);
    if (!mic.track) muteButton.textContent = 'No microphone';

    const s = await joinRoom({
      origin: opts.origin,
      roomCode: opts.code,
      sessionId,
      name: opts.name,
      onChange: (view) => {
        if (!disposed) render(view);
      },
      onPeerAdded: (peer) => {
        p.attach(peer);
        v.attach(peer);
        sync.attach(peer.info.sessionId, peer.sync);
      },
      onPeerRemoved: (id) => {
        p.detach(id);
        v.detach(id);
        sync.detach(id);
      },
    });
    if (disposed) return s.leave();
    session = s;
    opts.onSession(s);
  })();

  return () => {
    disposed = true;
    session?.leave();
    // Tear down in reverse order of creation.
    cleanup
      .splice(0)
      .reverse()
      .forEach((f) => f());
    opts.onSession(null);
    opts.onRuntime(null);
    root.replaceChildren();
  };
};
