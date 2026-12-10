import { parseRoute } from './core/route';
import { sanitizeName } from './core/protocol';
import type { Settings } from './core/settings';
import type { Session } from './net/session';
import type { Runtime } from './ui/room';
import { snapshot } from './core/roomDoc';
import { loadSettings, saveSettings } from './settingsStore';
import { mountLobby } from './ui/lobby';
import { mountRoom } from './ui/room';

const root = document.getElementById('app')!;
const origin = import.meta.env.VITE_SIGNAL_ORIGIN || location.origin;

const navigate = (hash: string) => {
  location.hash = hash;
};

let settings: Settings = loadSettings();
let session: Session | null = null;
let runtime: Runtime | null = null;
let dispose: () => void = () => {};

const onSettings = (s: Settings) => {
  settings = s;
  saveSettings(s);
};

const mount = () => {
  dispose();
  const route = parseRoute(location.hash);
  dispose =
    route.name === 'room'
      ? mountRoom(root, {
          code: route.code,
          name: sanitizeName(settings.displayName),
          settings,
          origin,
          navigate,
          onSession: (s) => {
            session = s;
          },
          onRuntime: (r) => {
            runtime = r;
          },
        })
      : mountLobby(root, { settings, onSettings, navigate });
};

window.addEventListener('hashchange', mount);
mount();

if (import.meta.env.DEV) {
  // Test hook for E2E (SPEC.md section 12). Not present in production builds.
  Object.assign(window, {
    __app: {
      route: () => parseRoute(location.hash),
      session: () => session?.view() ?? null,
      world: () => runtime?.world.debug() ?? null,
      voice: () => runtime?.voice.debug() ?? null,
      teleport: (x: number, z: number) => runtime?.world.teleport(x, z),
      setView: (yaw: number, pitch: number) => runtime?.world.setView(yaw, pitch),
      doc: () => (runtime ? snapshot(runtime.doc) : null),
      rendered: () => runtime?.content.rendered() ?? null,
      tools: () => runtime?.tools.state() ?? null,
      /** CSS-pixel position of a world point on the canvas, for driving clicks in E2E. */
      project: (x: number, y: number, z: number) => runtime?.world.project(x, y, z) ?? null,
      settings: () => settings,
    },
  });
}
