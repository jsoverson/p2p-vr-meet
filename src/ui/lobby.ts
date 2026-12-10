import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../core/roomCode';
import { roomHash } from '../core/route';
import { h } from './dom';

export type LobbyOptions = {
  readonly name: string;
  readonly onName: (name: string) => void;
  readonly navigate: (hash: string) => void;
};

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export const mountLobby = (root: HTMLElement, { name, onName, navigate }: LobbyOptions) => {
  const nameInput = h('input', {
    'data-testid': 'name',
    placeholder: 'Display name',
    maxlength: '32',
    autocomplete: 'nickname',
  }) as HTMLInputElement;
  nameInput.value = name;
  nameInput.addEventListener('change', () => onName(nameInput.value));

  const codeInput = h('input', {
    'data-testid': 'join-code',
    placeholder: 'Room code',
    autocapitalize: 'characters',
  }) as HTMLInputElement;
  const error = h('div', { class: 'error', 'data-testid': 'lobby-error', role: 'alert' });

  const go = (code: string) => {
    onName(nameInput.value);
    navigate(roomHash(code));
  };

  const join = () => {
    const code = normalizeRoomCode(codeInput.value);
    if (isValidRoomCode(code)) go(code);
    else error.textContent = 'Enter a valid room code';
  };
  codeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') join();
  });

  root.replaceChildren(
    h(
      'form',
      { class: 'lobby', onsubmit: (e) => e.preventDefault() },
      h('h1', {}, 'p2p-vr-meet'),
      nameInput,
      h(
        'button',
        {
          type: 'button',
          'data-testid': 'create-room',
          onclick: () => go(generateRoomCode(randomBytes)),
        },
        'Create room',
      ),
      h(
        'div',
        { class: 'row' },
        codeInput,
        h('button', { type: 'button', 'data-testid': 'join-room', onclick: join }, 'Join'),
      ),
      error,
    ),
  );
  return () => root.replaceChildren();
};
