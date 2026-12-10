import { describe, expect, it } from 'vitest';
import {
  MAX_NAME_LENGTH,
  MAX_SIGNAL_MESSAGE_BYTES,
  isPolite,
  parseClientMessage,
  parseServerMessage,
} from './protocol';

const s = JSON.stringify;

describe('parseClientMessage', () => {
  it('accepts hello and sanitizes the name', () => {
    expect(parseClientMessage(s({ type: 'hello', sessionId: 'abc', name: '  Sam  ' }))).toEqual({
      type: 'hello',
      sessionId: 'abc',
      name: 'Sam',
    });
    const long = parseClientMessage(s({ type: 'hello', sessionId: 'a', name: 'x'.repeat(99) }));
    expect(long).toMatchObject({ name: 'x'.repeat(MAX_NAME_LENGTH) });
    expect(parseClientMessage(s({ type: 'hello', sessionId: 'a', name: '' }))).toMatchObject({
      name: 'Guest',
    });
  });

  it('accepts description and ice, dropping unknown fields', () => {
    const d = { type: 'description', to: 'b', description: { type: 'offer', sdp: 'v=0' }, x: 1 };
    expect(parseClientMessage(s(d))).toEqual({
      type: 'description',
      to: 'b',
      description: { type: 'offer', sdp: 'v=0' },
    });
    const ice = { type: 'ice', to: 'b', candidate: { candidate: '', sdpMid: null } };
    expect(parseClientMessage(s(ice))).toEqual(ice);
  });

  it('rejects malformed input', () => {
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('[]')).toBeNull();
    expect(parseClientMessage(s({ type: 'hello', name: 'x' }))).toBeNull();
    expect(parseClientMessage(s({ type: 'hello', sessionId: '', name: 'x' }))).toBeNull();
    expect(parseClientMessage(s({ type: 'description', to: 'b', description: {} }))).toBeNull();
    expect(parseClientMessage(s({ type: 'nope' }))).toBeNull();
    expect(parseClientMessage(' '.repeat(MAX_SIGNAL_MESSAGE_BYTES + 1))).toBeNull();
  });
});

describe('parseServerMessage', () => {
  it('accepts each server message type', () => {
    const msgs = [
      {
        type: 'welcome',
        self: { sessionId: 'a', name: 'A' },
        peers: [],
        roomConfig: { capacity: 8 },
      },
      { type: 'peer-joined', peer: { sessionId: 'b', name: 'B' } },
      { type: 'peer-left', sessionId: 'b' },
      { type: 'description', from: 'b', to: 'a', description: { type: 'answer', sdp: 'v=0' } },
      { type: 'ice', from: 'b', to: 'a', candidate: { candidate: 'c' } },
      { type: 'error', code: 'ROOM_FULL' },
    ];
    for (const m of msgs) expect(parseServerMessage(s(m))).toEqual(m);
  });

  it('rejects unknown error codes and missing fields', () => {
    expect(parseServerMessage(s({ type: 'error', code: 'WAT' }))).toBeNull();
    expect(parseServerMessage(s({ type: 'welcome', peers: [] }))).toBeNull();
    expect(parseServerMessage(s({ type: 'ice', candidate: { candidate: 'c' } }))).toBeNull();
  });
});

describe('isPolite', () => {
  it('gives exactly one side of a pair the polite role', () => {
    expect(isPolite('b', 'a')).toBe(true);
    expect(isPolite('a', 'b')).toBe(false);
  });
});
