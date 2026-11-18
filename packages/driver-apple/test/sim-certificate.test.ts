import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SimulatorCertificates } from '../src/sim-certificate.js';
import type { Simctl } from '../src/simctl.js';

const UDID = '3B990184-CFB6-40EA-ACA8-248D4C836C0E';

/** A simulator's home with trustd's store as iOS 26 and 27 have it, and simctl's add as a row of it. */
function simulator() {
  const home = mkdtempSync(join(tmpdir(), 'sim-certificate-'));
  const store = join(home, 'private/var/protected/trustd/private');
  mkdirSync(store, { recursive: true });
  const db = join(store, 'TrustStore.sqlite3');
  // prettier-ignore
  execFileSync('sqlite3', [db, 'CREATE TABLE tsettings(sha256 BLOB NOT NULL DEFAULT \'\', subj BLOB NOT NULL DEFAULT \'\', tset BLOB, data BLOB, uuid BLOB NOT NULL DEFAULT \'\', UNIQUE(sha256,uuid))']);
  const keychain = join(home, 'Library/Keychains');
  mkdirSync(keychain, { recursive: true });
  execFileSync('sqlite3', [join(keychain, 'keychain-2-debug.db'), 'CREATE TABLE genp(agrp)']);
  const sent: string[][] = [];
  const exec = (args: string[]) => {
    sent.push(args);
    if (args[0] === 'getenv') return Promise.resolve(`${home}\n`);
    if (args[2] === 'add-root-cert') {
      const sha = new X509Certificate(readFileSync(String(args[3]))).fingerprint256;
      execFileSync('sqlite3', [
        db,
        `insert into tsettings(sha256, uuid) values (X'${sha.replaceAll(':', '')}', X'01')`,
      ]);
    }
    return Promise.resolve('');
  };
  const pems = ['one', 'two'].map((n) => {
    const file = join(home, `${n}.pem`);
    // prettier-ignore
    execFileSync('/usr/bin/openssl', ['req', '-x509', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(home, `${n}.key`), '-out', file, '-days', '1', '-subj', `/CN=${n}`], { stdio: 'ignore' });
    return { file, sha256: new X509Certificate(readFileSync(file)).fingerprint256 };
  });
  const keychainFile = join(keychain, 'keychain-2-debug.db');
  return {
    sent,
    pems,
    keychainFile,
    certs: new SimulatorCertificates({ exec } as unknown as Simctl, UDID),
  };
}

describe("a simulator's roots", () => {
  it("takes back one by its own row in trustd's store, the other roots and the keychain as they were, and starts trustd again", async () => {
    const { sent, pems, keychainFile, certs } = simulator();
    const [one, two] = pems;
    if (!one || !two) throw new Error('no CAs');
    expect(await certs.cannot()).toBeUndefined();
    expect(await certs.trusts(one.sha256)).toBe(false);
    await certs.add(one.file);
    await certs.add(two.file);
    expect(sent).toContainEqual(['keychain', UDID, 'add-root-cert', one.file]);
    const keychainAt = statSync(keychainFile).mtimeMs;
    await certs.remove(one.sha256);
    expect(await certs.trusts(one.sha256)).toBe(false);
    expect(await certs.trusts(two.sha256)).toBe(true);
    expect(statSync(keychainFile).mtimeMs).toBe(keychainAt);
    expect(sent).toContainEqual([
      'spawn',
      UDID,
      'launchctl',
      'kickstart',
      '-k',
      'user/foreground/com.apple.trustd',
    ]);
    // nothing but a SHA-256 reaches a statement
    await expect(certs.remove("00' or 1=1 --")).rejects.toThrow(/not a SHA-256/);
    expect(await certs.trusts(two.sha256)).toBe(true);
  });
});
