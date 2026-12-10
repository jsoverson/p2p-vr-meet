/** Soft locks via Yjs awareness (SPEC.md section 8). */
import { PALETTE } from './roomDoc';

export type AwarenessState = {
  readonly sessionId: string;
  readonly name: string;
  readonly heldShapeId?: string | null;
  readonly tool?: string;
};

export type LockHolder = {
  readonly sessionId: string;
  readonly name: string;
  readonly color: string;
};

/** Stable per-session color for outlines, from the palette. */
export const holderColor = (sessionId: string): string => {
  let h = 0;
  for (let i = 0; i < sessionId.length; i++) h = (h * 31 + sessionId.charCodeAt(i)) >>> 0;
  return PALETTE[h % (PALETTE.length - 1)]!; // skip the last (near-white) entry
};

const isState = (v: unknown): v is AwarenessState =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as AwarenessState).sessionId === 'string' &&
  typeof (v as AwarenessState).name === 'string';

/**
 * Shape id -> holder, for shapes held by anyone other than `selfSessionId`. If two people grab
 * the same shape at once, the lower sessionId wins so every client agrees.
 */
export const locksByShape = (
  states: Iterable<unknown>,
  selfSessionId: string,
): ReadonlyMap<string, LockHolder> => {
  const out = new Map<string, LockHolder>();
  for (const s of states) {
    if (!isState(s) || !s.heldShapeId || s.sessionId === selfSessionId) continue;
    const prev = out.get(s.heldShapeId);
    if (!prev || s.sessionId < prev.sessionId)
      out.set(s.heldShapeId, {
        sessionId: s.sessionId,
        name: s.name,
        color: holderColor(s.sessionId),
      });
  }
  return out;
};

/** A grab is allowed only if nobody else holds the shape. */
export const canGrab = (
  states: Iterable<unknown>,
  selfSessionId: string,
  shapeId: string,
): boolean => !locksByShape(states, selfSessionId).has(shapeId);

/** After a simultaneous grab, the higher sessionId lets go. */
export const mustRelease = (
  states: Iterable<unknown>,
  selfSessionId: string,
  shapeId: string,
): boolean => {
  const holder = locksByShape(states, selfSessionId).get(shapeId);
  return holder !== undefined && holder.sessionId < selfSessionId;
};
