/**
 * Framing for the reliable `sync` data channel: one tag byte, then the payload.
 * Slice 4 adds Yjs update and awareness frames alongside `profile`.
 */
import type { Profile } from './avatarLook';
import { SCHEMA, coerce } from './settings';

export const FRAME_PROFILE = 1;
const MAX_PROFILE_BYTES = 1024;

export type SyncFrame = { readonly kind: 'profile'; readonly profile: Profile };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const encodeFrame = (frame: SyncFrame): ArrayBuffer => {
  const body = encoder.encode(JSON.stringify(frame.profile));
  const out = new Uint8Array(body.length + 1);
  out[0] = FRAME_PROFILE;
  out.set(body, 1);
  return out.buffer;
};

/** Validates untrusted profile JSON; invalid fields fall back to schema defaults. */
export const parseProfile = (raw: unknown): Profile | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as { avatar?: unknown; colors?: Record<string, unknown> };
  const c = typeof r.colors === 'object' && r.colors !== null ? r.colors : {};
  return {
    avatar: coerce(SCHEMA.avatar, r.avatar),
    colors: {
      skin: coerce(SCHEMA.colorSkin, c.skin),
      shirt: coerce(SCHEMA.colorShirt, c.shirt),
      pants: coerce(SCHEMA.colorPants, c.pants),
      hair: coerce(SCHEMA.colorHair, c.hair),
    },
  };
};

export const decodeFrame = (buf: ArrayBuffer): SyncFrame | null => {
  const bytes = new Uint8Array(buf);
  if (bytes[0] !== FRAME_PROFILE || bytes.length > MAX_PROFILE_BYTES + 1) return null;
  try {
    const profile = parseProfile(JSON.parse(decoder.decode(bytes.subarray(1))));
    return profile ? { kind: 'profile', profile } : null;
  } catch {
    return null;
  }
};
