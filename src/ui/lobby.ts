import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../core/roomCode';
import { roomHash } from '../core/route';
import { isSuit } from '../core/avatarLook';
import { AVATARS, SCHEMA, withSetting, type AvatarId, type Settings } from '../core/settings';
import { h } from './dom';

export type LobbyOptions = {
  readonly settings: Settings;
  readonly onSettings: (s: Settings) => void;
  readonly navigate: (hash: string) => void;
};

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

const avatarLabel = (id: AvatarId) => id.replace('_', ' ').replace(/(\D)(\d)/, '$1 $2');

type ColorKey = 'colorSkin' | 'colorShirt' | 'colorPants' | 'colorHair';
const COLOR_KEYS: readonly ColorKey[] = ['colorSkin', 'colorShirt', 'colorPants', 'colorHair'];

export const mountLobby = (root: HTMLElement, { settings, onSettings, navigate }: LobbyOptions) => {
  let current = settings;
  const update = (next: Settings) => {
    current = next;
    onSettings(next);
    refresh();
  };

  const nameInput = h('input', {
    'data-testid': 'name',
    placeholder: 'Display name',
    maxlength: String(SCHEMA.displayName.maxLength),
    autocomplete: 'nickname',
  }) as HTMLInputElement;
  nameInput.value = current.displayName;
  nameInput.addEventListener('change', () =>
    update(withSetting(current, 'displayName', nameInput.value.trim())),
  );

  const avatarSelect = h(
    'select',
    { 'data-testid': 'avatar' },
    ...AVATARS.map((id) => h('option', { value: id }, avatarLabel(id))),
  ) as HTMLSelectElement;
  avatarSelect.value = current.avatar;
  avatarSelect.addEventListener('change', () =>
    update(withSetting(current, 'avatar', avatarSelect.value as AvatarId)),
  );

  const colorInputs = COLOR_KEYS.map((key) => {
    const input = h('input', { type: 'color', 'data-testid': key }) as HTMLInputElement;
    input.value = current[key];
    input.addEventListener('input', () => update(withSetting(current, key, input.value)));
    const label = h('label', { class: 'color' }, input, h('span', {}, SCHEMA[key].label));
    return { key, label };
  });

  const refresh = () => {
    // Suits have no separate pants material.
    for (const { key, label } of colorInputs)
      label.hidden = key === 'colorPants' && isSuit(current.avatar);
  };
  refresh();

  const codeInput = h('input', {
    'data-testid': 'join-code',
    placeholder: 'Room code',
    autocapitalize: 'characters',
  }) as HTMLInputElement;
  const error = h('div', { class: 'error', 'data-testid': 'lobby-error', role: 'alert' });

  const go = (code: string) => {
    update(withSetting(current, 'displayName', nameInput.value.trim()));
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
      h('div', { class: 'row' }, avatarSelect),
      h('div', { class: 'colors' }, ...colorInputs.map((c) => c.label)),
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
