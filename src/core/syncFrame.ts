/**
 * Framing for the reliable `sync` data channel: one tag byte, then the payload.
 * Each consumer handles its own tag and ignores the rest.
 */
import type { Profile } from './avatarLook';
import { SCHEMA, coerce } from './settings';

export const FRAME_PROFILE = 1;
/** y-protocols sync message (step 1, step 2 or update). */
export const FRAME_YJS = 2;
/** y-protocols awareness update. */
export const FRAME_AWARENESS = 3;

export const frameTag = (buf: ArrayBuffer): number | undefined => new Uint8Array(buf)[0];

export const tagged = (tag: number, payload: Uint8Array): ArrayBuffer => {
  const out = new Uint8Array(payload.length + 1);
  out[0] = tag;
  out.set(payload, 1);
  return out.buffer;
};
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
