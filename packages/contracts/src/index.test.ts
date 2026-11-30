import { describe, expect, it } from 'vitest';
import { Operation, PushRequest } from './index.ts';

const base = {
  op_id: '01937a2b-1c2d-7e3f-8a4b-5c6d7e8f9a0b',
  client_time: '2026-11-30T20:15:00+13:00',
};

describe('Operation', () => {
  it('accepts a valid settings.patch', () => {
    const op = Operation.parse({ ...base, type: 'settings.patch', payload: { display_name: '  Ari ', theme: 'dark' } });
    expect(op.payload).toEqual({ display_name: 'Ari', theme: 'dark' });
  });

  it('rejects unknown op types', () => {
    expect(Operation.safeParse({ ...base, type: 'money.steal', payload: {} }).success).toBe(false);
  });

  it('rejects unknown payload fields (strict)', () => {
    expect(
      Operation.safeParse({ ...base, type: 'settings.patch', payload: { theme: 'light', is_admin: true } }).success,
    ).toBe(false);
  });

  it('rejects empty patches and bad values', () => {
    expect(Operation.safeParse({ ...base, type: 'settings.patch', payload: {} }).success).toBe(false);
    expect(Operation.safeParse({ ...base, type: 'settings.patch', payload: { theme: 'neon' } }).success).toBe(false);
    expect(
      Operation.safeParse({ ...base, type: 'settings.patch', payload: { display_name: 'x'.repeat(61) } }).success,
    ).toBe(false);
  });

  it('requires a UUID op_id', () => {
    expect(
      Operation.safeParse({ ...base, op_id: 'not-a-uuid', type: 'settings.patch', payload: { theme: 'light' } })
        .success,
    ).toBe(false);
  });
});

describe('PushRequest', () => {
  it('bounds batch size', () => {
    expect(PushRequest.safeParse({ ops: [] }).success).toBe(false);
    expect(PushRequest.safeParse({ ops: Array(51).fill({}) }).success).toBe(false);
    expect(PushRequest.safeParse({ ops: [{}] }).success).toBe(true);
  });
});
