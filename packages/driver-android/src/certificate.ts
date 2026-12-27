import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { openssl, type DeviceCertificates } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { shq, type Adb } from './adb.js';
import { SettingsCertificates, type SettingsHands } from './settings-certificate.js';

/** The CAs a person added, a file each named by its subject's old OpenSSL hash: what a security config calls "user". */
const USER_STORE = '/data/misc/user/0/cacerts-added';
const NAME = /^[0-9a-f]{8}\.\d+$/;
/** What Settings has the system send when it adds or takes one: an app that runs forgets the CAs it looked up. */
const CHANGED = 'am broadcast -a android.security.action.TRUST_STORE_CHANGED >/dev/null';
const DONE = 'appdyno-done';

const TRUSTED_WHERE =
  'An app trusts a CA of the user store only where its network security config takes user CAs: a debug build may, a release build seldom';

/** What a person does where appdyno puts no CA, by Settings' words on API 34 and 37: a phone's may differ. */
export const caByHand = (serial: string, file: string) =>
  `Android takes this CA from a person here, in Settings: adb -s ${serial} push ${file} /sdcard/Download/, then Settings, Security & privacy, More security & privacy, Encryption & credentials, Install a certificate, CA certificate, Install anyway, and pick it (Settings' search finds "CA certificate" where the way differs); Trusted credentials, User, the certificate, Uninstall takes it back. appdyno sets no screen lock, where a phone asks for one. ${TRUSTED_WHERE}`;

/**
 * The CAs in a device's user store. An emulator's are put there and taken back by root as Settings does, a file each: no
 * screen lock, and no other CA touched. Only an emulator's root is asked, as a phone's su would ask its owner: a phone's go
 * on, are read and come off in its own Settings, by `hands` on its screen.
 */
export class AndroidCertificates implements DeviceCertificates {
  private rooted: Promise<boolean> | undefined;
  private readonly inApp: SettingsCertificates | undefined;

  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
    hands?: SettingsHands,
  ) {
    if (hands && !serial.startsWith('emulator-'))
      this.inApp = new SettingsCertificates(
        serial,
        (command) => adb.exec(serial, command),
        (from, to) => adb.run(['-s', serial, 'push', from, to]),
        hands,
      );
  }

  get inSettings() {
    return !!this.inApp;
  }

  steps(file: string) {
    return caByHand(this.serial, file);
  }

  private hasRoot() {
    this.rooted ??= this.serial.startsWith('emulator-')
      ? this.adb.exec(this.serial, 'su 0 id -u 2>&1').then(
          (out) => out.trim() === '0',
          (e: unknown) => {
            // a device that was offline a moment is asked again next time
            this.rooted = undefined;
            throw e;
          },
        )
      : Promise.resolve(false);
    return this.rooted;
  }

  /** `script` as root, refused where there is none to ask, and failed where it did not reach its end. */
  private async root(script: string) {
    if (!(await this.hasRoot()))
      throw new DeviceError('UNSUPPORTED', caByHand(this.serial, 'the certificate'));
    const out = await this.adb.exec(
      this.serial,
      `su 0 sh -c ${shq(`${script} && echo ${DONE}`)} 2>&1`,
    );
    if (!out.includes(DONE))
      throw new DeviceError('INTERNAL', `the user store refused it: ${out.trim().slice(0, 200)}`);
    return out.slice(0, out.lastIndexOf(DONE));
  }

  /** Each file of the user store, by its name, with the SHA-256 of the certificate in it. */
  private async files() {
    const out = await this.root(
      `for f in ${USER_STORE}/*; do [ -f "$f" ] && echo "\${f##*/} $(base64 -w 0 "$f")"; done; true`,
    );
    const found = new Map<string, string>();
    for (const [name = '', b64 = ''] of out.split('\n').map((l) => l.trim().split(' '))) {
      if (!NAME.test(name)) continue;
      try {
        found.set(name, new X509Certificate(Buffer.from(b64, 'base64')).fingerprint256);
      } catch {
        // not a certificate: none of this tool's
      }
    }
    return found;
  }

  async cannot(file: string) {
    return this.inApp || (await this.hasRoot()) ? undefined : caByHand(this.serial, file);
  }

  async trusts(sha256: string, name?: string) {
    if (this.inApp) return this.inApp.trusts(sha256, name);
    return [...(await this.files()).values()].includes(sha256);
  }

  async add(file: string, sha256 = '') {
    if (this.inApp) {
      await this.inApp.add(file, sha256);
      return `installed in the phone's Settings app, as a person does it. ${TRUSTED_WHERE}`;
    }
    const taken = await this.files();
    const { stdout } = await openssl(['x509', '-subject_hash_old', '-noout', '-in', file]);
    let name = '';
    for (let n = 0; !name || taken.has(name); n++) name = `${stdout.trim()}.${n}`;
    if (!NAME.test(name))
      throw new DeviceError('INTERNAL', `no name for it in the user store: ${name}`);
    const at = `${USER_STORE}/${name}`;
    const pem = Buffer.from(readFileSync(file, 'utf8')).toString('base64');
    await this.root(
      `mkdir -p ${USER_STORE} && chown system:system ${USER_STORE} && chmod 755 ${USER_STORE} && echo ${pem} | base64 -d > ${at} && chown system:system ${at} && chmod 644 ${at} && { restorecon ${at} >/dev/null 2>&1; true; } && ${CHANGED}`,
    );
    return `in the user store as ${name}. ${TRUSTED_WHERE}`;
  }

  async remove(sha256: string, name?: string) {
    if (this.inApp) return this.inApp.remove(sha256, name);
    const names = [...(await this.files())].filter(([, sha]) => sha === sha256).map(([n]) => n);
    const files = names.map((n) => `${USER_STORE}/${n}`).join(' ');
    await this.root(`${names.length > 0 ? `rm -f ${files}; ` : ''}${CHANGED}`);
  }
}
