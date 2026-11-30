import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetPhone, identityFile, pairedPhones } from '../src/wifi-paired.js';

const UDID = '00008110-0000000000000001';
let home = '';

const modeOf = (path: string) => statSync(path).mode & 0o777;

/** A pairing as an older appdyno left it, with the caches. */
function leftInCaches(text = '{"host":"OLD"}') {
  const old = join(home, 'Library/Caches/appdyno/wifi-pairing');
  mkdirSync(old, { recursive: true, mode: 0o700 });
  writeFileSync(join(old, `${UDID}.json`), text, { mode: 0o600 });
  return old;
}

describe("this Mac's pairings for Wi-Fi", () => {
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
    vi.stubEnv('HOME', home);
    vi.stubEnv('APPDYNO_STATE_DIR', undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  });

  it('are kept out of the caches, and one left there is moved once, for this user alone', () =>
    onHost('darwin', () => {
      const old = leftInCaches();
      const kept = join(home, 'Library/Application Support/appdyno/wifi-pairing');
      expect(identityFile(UDID)).toBe(join(kept, `${UDID}.json`));
      expect(pairedPhones()).toEqual([UDID]);
      expect(readFileSync(join(kept, `${UDID}.json`), 'utf8')).toBe('{"host":"OLD"}');
      expect(modeOf(join(kept, `${UDID}.json`))).toBe(0o600);
      expect(modeOf(kept)).toBe(0o700);
      expect(existsSync(old)).toBe(false);
      forgetPhone(UDID);
      expect(pairedPhones()).toEqual([]);
    }));

  it('take no place of one already kept: the one left behind stays where it was', () =>
    onHost('darwin', () => {
      const kept = join(home, 'Library/Application Support/appdyno/wifi-pairing');
      mkdirSync(kept, { recursive: true, mode: 0o700 });
      writeFileSync(join(kept, `${UDID}.json`), '{"host":"NEW"}', { mode: 0o600 });
      const old = leftInCaches();
      expect(pairedPhones()).toEqual([UDID]);
      expect(readFileSync(identityFile(UDID), 'utf8')).toBe('{"host":"NEW"}');
      expect(readFileSync(join(old, `${UDID}.json`), 'utf8')).toBe('{"host":"OLD"}');
    }));

  it('go with the state where APPDYNO_STATE_DIR moves it, and nothing is moved', () =>
    onHost('darwin', () => {
      const state = join(home, 'a-run');
      vi.stubEnv('APPDYNO_STATE_DIR', state);
      const old = leftInCaches();
      expect(identityFile(UDID)).toBe(join(state, 'wifi-pairing', `${UDID}.json`));
      expect(pairedPhones()).toEqual([]);
      expect(existsSync(join(old, `${UDID}.json`))).toBe(true);
    }));
});
