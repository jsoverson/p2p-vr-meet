import { parseRoute } from './core/route';
import { sanitizeName } from './core/protocol';
import type { Settings } from './core/settings';
import type { Session } from './net/session';
import type { World } from './scene/world';
import type { Voice } from './audio/voice';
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
let runtime: { world: World; voice: Voice } | null = null;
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
      settings: () => settings,
    },
  });
}
