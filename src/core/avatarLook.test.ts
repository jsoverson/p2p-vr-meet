import { describe, expect, it } from 'vitest';
import { avatarScale, hexToRgb, materialColors, profileFromSettings } from './avatarLook';
import { DEFAULTS } from './settings';

const colors = { skin: '#111111', shirt: '#222222', pants: '#333333', hair: '#444444' };

describe('materialColors', () => {
  it('maps casual avatars by material name', () => {
    expect(materialColors({ avatar: 'Casual2_Female', colors })).toEqual({
      Skin: '#111111',
      Shirt: '#222222',
      Pants: '#333333',
      Hair: '#444444',
    });
  });

  it('drives the suit Black material from the shirt color', () => {
    expect(materialColors({ avatar: 'Suit_Male', colors })).toEqual({
      Skin: '#111111',
      Black: '#222222',
      Hair: '#444444',
    });
  });
});

describe('profileFromSettings', () => {
  it('reads avatar and colors', () => {
    expect(profileFromSettings(DEFAULTS)).toEqual({
      avatar: DEFAULTS.avatar,
      colors: {
        skin: DEFAULTS.colorSkin,
        shirt: DEFAULTS.colorShirt,
        pants: DEFAULTS.colorPants,
        hair: DEFAULTS.colorHair,
      },
    });
  });
});

describe('avatarScale', () => {
  it('scales the model so eyes land at eye height', () => {
    expect(avatarScale(3.13, 1.65) * 3.13 * 0.93).toBeCloseTo(1.65);
    expect(avatarScale(0, 1.65)).toBe(1);
  });
});

describe('hexToRgb', () => {
  it('converts to 0..1 channels', () => {
    expect(hexToRgb('#ff8000')).toEqual([1, 128 / 255, 0]);
  });
});
