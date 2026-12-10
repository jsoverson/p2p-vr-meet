import { parseRoute } from './core/route';
import type { Session } from './net/session';
import { mountLobby } from './ui/lobby';
import { mountRoom } from './ui/room';

const NAME_KEY = 'p2pvr.displayName';
const root = document.getElementById('app')!;
const origin = import.meta.env.VITE_SIGNAL_ORIGIN || location.origin;

const loadName = () => localStorage.getItem(NAME_KEY) ?? '';
const saveName = (name: string) => localStorage.setItem(NAME_KEY, name.trim());
const navigate = (hash: string) => {
  location.hash = hash;
};

let session: Session | null = null;
let dispose: () => void = () => {};

const mount = () => {
  dispose();
  const route = parseRoute(location.hash);
  dispose =
    route.name === 'room'
      ? mountRoom(root, {
          code: route.code,
          name: loadName(),
          origin,
          navigate,
          onSession: (s) => {
            session = s;
          },
        })
      : mountLobby(root, { name: loadName(), onName: saveName, navigate });
};

window.addEventListener('hashchange', mount);
mount();

if (import.meta.env.DEV) {
  // Test hook for E2E (SPEC.md section 12). Not present in production builds.
  Object.assign(window, {
    __app: {
      route: () => parseRoute(location.hash),
      session: () => session?.view() ?? null,
    },
  });
}
