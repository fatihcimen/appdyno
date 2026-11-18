import { join } from 'node:path';
import { run, type DeviceCertificates } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Simctl } from './simctl.js';

/** Where a simulator's trustd keeps the roots added to it, a row each by the certificate's SHA-256: not the keychain. */
const TRUST_STORE = 'private/var/protected/trustd/private/TrustStore.sqlite3';
const SHA256 = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** A certificate's row, as sqlite takes its key: what is not a SHA-256 never reaches the statement. */
function row(sha256: string) {
  if (!SHA256.test(sha256)) throw new DeviceError('INVALID_ARGUMENT', `not a SHA-256: ${sha256}`);
  return `from tsettings where sha256 = X'${sha256.replaceAll(':', '')}'`;
}

/**
 * The roots a simulator trusts, added by simctl and each taken back by its own row: `simctl keychain reset` leaves them,
 * and empties every app's keychain.
 */
export class SimulatorCertificates implements DeviceCertificates {
  constructor(
    private readonly simctl: Simctl,
    private readonly udid: string,
  ) {}

  private async sql(statement: string, ...flags: string[]) {
    const home = (await this.simctl.exec(['getenv', this.udid, 'HOME'])).trim();
    // trustd may hold the file a moment
    const args = [...flags, '-cmd', '.timeout 3000', join(home, TRUST_STORE), statement];
    return (await run('sqlite3', args)).stdout.trim();
  }

  cannot(): Promise<string | undefined> {
    return Promise.resolve(undefined);
  }

  async trusts(sha256: string) {
    return (await this.sql(`select count(*) ${row(sha256)}`, '-readonly')) !== '0';
  }

  async add(file: string) {
    await this.simctl.exec(['keychain', this.udid, 'add-root-cert', file]);
    return undefined;
  }

  async remove(sha256: string) {
    await this.sql(`delete ${row(sha256)}`);
    // a check reads the store again each time; trustd is started again all the same, so nothing it kept holds
    await this.simctl.exec([
      'spawn',
      this.udid,
      'launchctl',
      'kickstart',
      '-k',
      'user/foreground/com.apple.trustd',
    ]);
  }
}
