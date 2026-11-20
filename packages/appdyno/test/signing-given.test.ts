import { describe, expect, it } from 'vitest';
import { signingOf } from '../src/allow.js';

// a made-up id
const A = 'AAAAA11111';

describe("a program's signing", () => {
  it('takes a team alone, as an id, or a profile with its keychain', () => {
    expect(signingOf({ team: A })).toEqual({ team: A });
    expect(() => signingOf({ team: 'abc' })).toThrow(/team id/);
    expect(signingOf({ profile: '/p', keychain: '/k' })).toEqual({ profile: '/p', keychain: '/k' });
    expect(() => signingOf({ keychain: '/k' })).toThrow(/profile/);
  });
});
