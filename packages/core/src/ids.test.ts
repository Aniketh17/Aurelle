import { describe, expect, it } from 'vitest';
import { isUuid, uuidv7, uuidv7Time } from './ids.ts';

describe('uuidv7', () => {
  it('produces RFC 9562 version-7 UUIDs', () => {
    const id = uuidv7();
    expect(isUuid(id)).toBe(true);
    expect(id[14]).toBe('7');
    expect('89ab').toContain(id[19]);
  });

  it('encodes the timestamp', () => {
    const t = Date.UTC(2026, 10, 30, 8, 0, 0);
    expect(uuidv7Time(uuidv7(t))).toBe(t);
  });

  it('is unique and sortable within the same millisecond', () => {
    const t = Date.now();
    const ids = Array.from({ length: 500 }, () => uuidv7(t));
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
  });
});
