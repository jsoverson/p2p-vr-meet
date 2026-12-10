import type { AvatarId, Settings } from './settings';

export type AvatarColors = {
  readonly skin: string;
  readonly shirt: string;
  readonly pants: string;
  readonly hair: string;
};

export type Profile = { readonly avatar: AvatarId; readonly colors: AvatarColors };

export const profileFromSettings = (s: Settings): Profile => ({
  avatar: s.avatar,
  colors: { skin: s.colorSkin, shirt: s.colorShirt, pants: s.colorPants, hair: s.colorHair },
});

export const isSuit = (avatar: AvatarId): boolean => avatar.startsWith('Suit_');

/**
 * Glb material name -> color. Suit avatars have one `Black` material for jacket and pants,
 * driven by the shirt/suit color; their `Shirt` material and `Pants` color are left alone.
 */
export const materialColors = ({ avatar, colors }: Profile): Readonly<Record<string, string>> =>
  isSuit(avatar)
    ? { Skin: colors.skin, Black: colors.shirt, Hair: colors.hair }
    : { Skin: colors.skin, Shirt: colors.shirt, Pants: colors.pants, Hair: colors.hair };

/** Eye height as a fraction of standing height for these models. */
export const EYE_TO_HEIGHT = 0.93;

/** Uniform scale that makes a model of `modelHeight` units stand with eyes at `eyeHeight` meters. */
export const avatarScale = (modelHeight: number, eyeHeight: number): number =>
  modelHeight > 0 ? eyeHeight / EYE_TO_HEIGHT / modelHeight : 1;

export const hexToRgb = (hex: string): readonly [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
