import { describe, expect, it } from 'vitest';
import {
  DEFAULTS,
  SCHEMA,
  coerce,
  keysInScope,
  parseSettings,
  personalSubset,
  withSetting,
} from './settings';

describe('schema', () => {
  it('has defaults that pass their own validation', () => {
    for (const [k, def] of Object.entries(SCHEMA))
      expect([k, coerce(def, def.default)]).toEqual([k, def.default]);
  });

  it('splits keys by scope', () => {
    expect(keysInScope('room')).toEqual([
      'roomSize',
      'showGrid',
      'fullVolumeRadius',
      'silenceRadius',
      'falloffCurve',
    ]);
    expect(keysInScope('personal')).toContain('mouseSensitivity');
  });
});

describe('coerce', () => {
  it('clamps and snaps numbers', () => {
    expect(coerce(SCHEMA.walkSpeed, 99)).toBe(4);
    expect(coerce(SCHEMA.walkSpeed, -1)).toBe(0.5);
    expect(coerce(SCHEMA.walkSpeed, 1.64)).toBe(1.6);
    expect(coerce(SCHEMA.walkSpeed, NaN)).toBe(1.6);
    expect(coerce(SCHEMA.walkSpeed, '2')).toBe(1.6);
  });

  it('validates enums, colors, booleans and strings', () => {
    expect(coerce(SCHEMA.avatar, 'Suit_Female')).toBe('Suit_Female');
    expect(coerce(SCHEMA.avatar, 'Robot')).toBe('Casual_Male');
    expect(coerce(SCHEMA.colorShirt, '#ABCDEF')).toBe('#abcdef');
    expect(coerce(SCHEMA.colorShirt, 'red')).toBe(SCHEMA.colorShirt.default);
    expect(coerce(SCHEMA.invertY, 'yes')).toBe(false);
    expect(coerce(SCHEMA.displayName, 'x'.repeat(50))).toHaveLength(32);
  });
});

describe('parseSettings', () => {
  it('returns defaults for garbage', () => {
    expect(parseSettings(null)).toEqual(DEFAULTS);
    expect(parseSettings('nope')).toEqual(DEFAULTS);
  });

  it('merges valid keys, fixes invalid ones, drops unknown ones', () => {
    const s = parseSettings({ invertY: true, walkSpeed: 100, bogus: 1 });
    expect(s.invertY).toBe(true);
    expect(s.walkSpeed).toBe(4);
    expect('bogus' in s).toBe(false);
  });
});

describe('withSetting / personalSubset', () => {
  it('updates immutably with validation', () => {
    const s = withSetting(DEFAULTS, 'runSpeed', 50);
    expect(s.runSpeed).toBe(8);
    expect(DEFAULTS.runSpeed).toBe(4);
  });

  it('excludes room keys from the personal subset', () => {
    const p = personalSubset(DEFAULTS);
    expect('roomSize' in p).toBe(false);
    expect(p.avatar).toBe('Casual_Male');
  });
});
