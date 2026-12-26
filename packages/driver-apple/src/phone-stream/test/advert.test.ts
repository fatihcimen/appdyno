import { describe, expect, it, vi } from 'vitest';
import { advertTag, siphash } from '../pairing-wire.js';
import { firstProved, phonesToTry, type FoundPhone } from '../wifi.js';

const IRK = Buffer.alloc(16, 0x5a);
const KNOWN = { phone: 'PAIRED-NAME', phoneIrk: IRK.toString('base64') };
const advert = (phone: string, tag?: string): FoundPhone => ({
  phone,
  host: `${phone}.local.`,
  port: 49152,
  ...(tag !== undefined && { tag }),
});

describe("a phone's adverts", () => {
  it('are told apart by SipHash-2-4, as its reference vectors have it', () => {
    const key = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex');
    expect(siphash(key, Buffer.alloc(0))).toBe(0x726fdb47dd0e0e31n);
    expect(siphash(key, Buffer.from('000102030405060708090a0b0c0d0e', 'hex'))).toBe(
      0xa129ca6149be45e5n,
    );
  });

  it("give a tag of 6 bytes from the name, whichever way the name's letters are written", () => {
    const tag = advertTag(IRK, 'A1B2C3D4-0000-1111-2222-333344445555');
    expect(Buffer.from(tag, 'base64')).toHaveLength(6);
    expect(advertTag(IRK, 'a1b2c3d4-0000-1111-2222-333344445555')).toBe(tag);
    expect(advertTag(Buffer.alloc(16, 1), 'A1B2C3D4-0000-1111-2222-333344445555')).not.toBe(tag);
  });

  it('pick the phone by its tag alone, under a name it never paired by, and no other', () => {
    const ours = advert('NEW-NAME', advertTag(IRK, 'NEW-NAME'));
    const found = [
      advert('PAIRED-NAME', 'AAAAAAAA'),
      advert('OTHER'),
      ours,
      advert('THIRD', advertTag(Buffer.alloc(16, 1), 'THIRD')),
    ];
    expect(phonesToTry(found, KNOWN)).toEqual([ours]);
    expect(phonesToTry(found, { phone: 'PAIRED-NAME' })).toEqual([found[0], ...found.slice(1)]);
  });

  it('so a phone whose key is kept is the only one asked to prove itself', async () => {
    const ours = advert('NEW-NAME', advertTag(IRK, 'NEW-NAME'));
    const prove = vi.fn((p: FoundPhone) => Promise.resolve(p.phone));
    const looks = [() => Promise.resolve([advert('OTHER', 'AAAAAAAA'), ours])];
    await expect(firstProved(looks, KNOWN, prove)).resolves.toBe('NEW-NAME');
    expect(prove).toHaveBeenCalledOnce();
    const none = vi.fn();
    await expect(
      firstProved([() => Promise.resolve([advert('OTHER', 'AAAAAAAA')])], KNOWN, none),
    ).rejects.toMatchObject({ need: 'not-connected', message: 'the phone is not on this network' });
    expect(none).not.toHaveBeenCalled();
  });
});
