/**
 * Settings schema (SPEC.md section 10). Each entry drives validation now and the settings
 * panel later (slice 6). Adding a knob is one entry here.
 *
 * Scope: `personal` is device-local (localStorage); `room` is admin-owned and synced via Y.Doc.
 */

export type Scope = 'personal' | 'room';

type Base<K extends string, T> = {
  readonly kind: K;
  readonly scope: Scope;
  readonly label: string;
  readonly default: T;
};
export type NumberDef = Base<'number', number> & {
  readonly min: number;
  readonly max: number;
  readonly step: number;
};
export type BooleanDef = Base<'boolean', boolean>;
export type StringDef = Base<'string', string> & { readonly maxLength: number };
export type EnumDef<O extends string = string> = Base<'enum', O> & {
  readonly options: readonly O[];
};
export type ColorDef = Base<'color', string>;
export type SettingDef = NumberDef | BooleanDef | StringDef | EnumDef | ColorDef;

const num = (scope: Scope, label: string, d: number, min: number, max: number, step: number) =>
  ({ kind: 'number', scope, label, default: d, min, max, step }) as const satisfies NumberDef;
const bool = (scope: Scope, label: string, d: boolean) =>
  ({ kind: 'boolean', scope, label, default: d }) as const satisfies BooleanDef;
const str = (scope: Scope, label: string, d: string, maxLength: number) =>
  ({ kind: 'string', scope, label, default: d, maxLength }) as const satisfies StringDef;
const oneOf = <const O extends string>(scope: Scope, label: string, d: O, options: readonly O[]) =>
  ({ kind: 'enum', scope, label, default: d, options }) as const satisfies EnumDef<O>;
const color = (scope: Scope, label: string, d: string) =>
  ({ kind: 'color', scope, label, default: d }) as const satisfies ColorDef;

export const AVATARS = [
  'Casual_Male',
  'Casual_Female',
  'Casual2_Male',
  'Casual2_Female',
  'Casual3_Male',
  'Casual3_Female',
  'Suit_Male',
  'Suit_Female',
] as const;
export type AvatarId = (typeof AVATARS)[number];

export const SCHEMA = {
  // Personal: identity and avatar
  displayName: str('personal', 'Display name', '', 32),
  avatar: oneOf('personal', 'Avatar', 'Casual_Male', AVATARS),
  colorSkin: color('personal', 'Skin', '#e0ac69'),
  colorShirt: color('personal', 'Shirt / suit', '#3b6ea8'),
  colorPants: color('personal', 'Pants', '#2f3542'),
  colorHair: color('personal', 'Hair', '#4a3426'),
  // Personal: desktop controls
  walkSpeed: num('personal', 'Walk speed (m/s)', 1.6, 0.5, 4, 0.1),
  runSpeed: num('personal', 'Run speed (m/s)', 4, 1, 8, 0.1),
  mouseSensitivity: num('personal', 'Mouse sensitivity', 0.004, 0.0005, 0.02, 0.0005),
  invertY: bool('personal', 'Invert Y', false),
  cameraMode: oneOf('personal', 'Camera', 'first', ['first', 'third'] as const),
  eyeHeight: num('personal', 'Desktop eye height (m)', 1.65, 1, 2.2, 0.01),
  // Personal: drawing
  drawColor: color('personal', 'Default draw color', '#3b82f6'),
  drawThickness: oneOf('personal', 'Default thickness', 'medium', [
    'thin',
    'medium',
    'thick',
  ] as const),
  // Personal: voice
  inputGain: num('personal', 'Mic gain', 1, 0, 3, 0.05),
  voiceThreshold: num('personal', 'Voice activation threshold', 0.02, 0.002, 0.2, 0.001),
  pushToTalk: bool('personal', 'Push to talk', false),
  pushToTalkKey: str('personal', 'Push-to-talk key', 'Space', 32),
  showOutOfRangeHud: bool('personal', 'Show out-of-range talkers', true),
  // Room
  roomSize: num('room', 'Room size (m)', 30, 10, 100, 1),
  showGrid: bool('room', 'Grid', true),
  fullVolumeRadius: num('room', 'Full-volume radius (m)', 2, 0, 20, 0.5),
  silenceRadius: num('room', 'Silence radius (m)', 10, 1, 50, 0.5),
  falloffCurve: oneOf('room', 'Falloff curve', 'linear', [
    'linear',
    'inverse',
    'exponential',
  ] as const),
} as const satisfies Record<string, SettingDef>;

export type Schema = typeof SCHEMA;
export type SettingKey = keyof Schema;
export type ValueOf<D> =
  D extends EnumDef<infer O> ? O : D extends Base<string, infer T> ? T : never;
export type Settings = { readonly [K in SettingKey]: ValueOf<Schema[K]> };

export const keysInScope = (scope: Scope): readonly SettingKey[] =>
  (Object.keys(SCHEMA) as SettingKey[]).filter((k) => SCHEMA[k].scope === scope);

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Coerces `raw` to a valid value for `def`: numbers are clamped and snapped, invalid input falls back to the default. */
export const coerce = <D extends SettingDef>(def: D, raw: unknown): ValueOf<D> => {
  const value = ((): unknown => {
    switch (def.kind) {
      case 'number': {
        if (typeof raw !== 'number' || !Number.isFinite(raw)) return def.default;
        const snapped = def.min + Math.round((raw - def.min) / def.step) * def.step;
        return Math.min(def.max, Math.max(def.min, Number(snapped.toFixed(10))));
      }
      case 'boolean':
        return typeof raw === 'boolean' ? raw : def.default;
      case 'string':
        return typeof raw === 'string' ? raw.slice(0, def.maxLength) : def.default;
      case 'enum':
        return typeof raw === 'string' && def.options.includes(raw) ? raw : def.default;
      case 'color':
        return typeof raw === 'string' && HEX_COLOR.test(raw) ? raw.toLowerCase() : def.default;
    }
  })();
  return value as ValueOf<D>;
};

export const DEFAULTS: Settings = Object.fromEntries(
  Object.entries(SCHEMA).map(([k, d]) => [k, d.default]),
) as Settings;

/** Builds full settings from untrusted partial input (e.g. parsed localStorage). Unknown keys are dropped. */
export const parseSettings = (raw: unknown, base: Settings = DEFAULTS): Settings => {
  if (typeof raw !== 'object' || raw === null) return base;
  const input = raw as Record<string, unknown>;
  return Object.fromEntries(
    (Object.keys(SCHEMA) as SettingKey[]).map((k) => [
      k,
      k in input ? coerce(SCHEMA[k], input[k]) : base[k],
    ]),
  ) as Settings;
};

/** Returns new settings with one key changed (validated). */
export const withSetting = <K extends SettingKey>(
  s: Settings,
  key: K,
  value: ValueOf<Schema[K]>,
): Settings => ({ ...s, [key]: coerce(SCHEMA[key], value) });

/** The personal subset, for persisting to localStorage. */
export const personalSubset = (s: Settings): Partial<Settings> =>
  Object.fromEntries(keysInScope('personal').map((k) => [k, s[k]])) as Partial<Settings>;
