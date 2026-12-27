import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  caProfile,
  caProfileId,
  commonName,
  macName,
  must,
  PasscodeWanted,
  type DeviceCertificates,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { loadPhoneStream } from './mirror-phone.js';
import type { PhoneStreamModule } from './phone-stream-port.js';
import { noAlert, type InSettings } from './settings-app.js';
import { installProfile, setTrust, trustOf } from './settings-profile.js';

/** Where the profile a CA becomes on an iPhone is installed, and taken back by Remove Profile. */
const PROFILES = 'Settings, General, VPN & Device Management';

/**
 * What a person does on an iPhone for a CA, where appdyno has no runner on it or no way to hand it a profile: by the URL appdyno's proxy
 * gives the CA it keeps for the phone at, once, or by a file sent to it. Named as Apple's page names them; VPN ve Aygıt Yönetimi and Sertifika Güven Ayarları, their Turkish, were read on iOS 27.2.
 */
const byHand = (file: string, url?: string) =>
  url
    ? `an iPhone trusts a CA only by a person's hands, and once for this phone, as appdyno keeps this CA for it: open ${url} in Safari on it, on this Mac's network, and allow the download; install the profile in ${PROFILES}, then turn it on in Settings, General, About, Certificate Trust Settings, under Enable full trust for root certificates. While it is trusted, appdyno's proxy reads the HTTPS of every app on the phone that goes through it, not only the app under test's. Remove Profile in ${PROFILES} takes it back`
    : `an iPhone trusts a CA only by a person's hands: open ${file} on it (AirDrop it from this Mac, or mail it), install the profile in ${PROFILES}, then turn on full trust for it in Settings, General, About, Certificate Trust Settings. Remove Profile in ${PROFILES} takes it back`;

/** What an answer adds of a CA put on the phone. */
const INSTALLED_SAID =
  "installed as a profile and trusted in the phone's Settings app by the runner, as a person does it";

/**
 * The CAs of an iPhone. One goes on as a profile named for this Mac: the phone's own service for profiles is handed it
 * and lists and removes it by its identifier, so that no other profile is ever touched, and the runner installs it and
 * turns its trust on in Settings, as only a person's hands may. It comes off by the service alone.
 */
export class PhoneCertificates implements DeviceCertificates {
  /** The profile whose passcode a call left asked for on the phone, for the next to go on from. */
  private waits: string | undefined;

  constructor(
    private readonly udid: string,
    private readonly load: () => Promise<PhoneStreamModule | undefined> = loadPhoneStream,
    private readonly settings?: InSettings,
  ) {}

  get inSettings() {
    return !!this.settings;
  }

  steps(file: string, url?: string) {
    return byHand(file, url);
  }

  private async here(file: string, url?: string) {
    const stream = await this.load();
    if (!stream || !this.settings) throw new DeviceError('UNSUPPORTED', byHand(file, url));
    return { stream, inSettings: this.settings };
  }

  cannot(file: string, url?: string) {
    return this.here(file, url).then(
      () => undefined,
      (e: unknown) => (e as Error).message,
    );
  }

  async installed(sha256: string) {
    const { stream } = await this.here('the certificate');
    return (await stream.profiles(this.udid)).includes(caProfileId(sha256));
  }

  /** Settings is opened for one the phone holds alone, as its trust is read there. */
  async trusts(sha256: string, name?: string) {
    if (!(await this.installed(sha256))) return false;
    const { inSettings } = await this.here('the certificate');
    return inSettings((h) => trustOf(h, must(name, "the certificate's name")));
  }

  async add(file: string, sha256: string) {
    const { stream, inSettings } = await this.here(file);
    const id = caProfileId(sha256);
    const pem = readFileSync(file, 'utf8');
    const name = must(commonName(new X509Certificate(pem)), "the certificate's name");
    const resume = this.waits === id;
    this.waits = undefined;
    const installed = () => this.installed(sha256);
    const there = await installed();
    try {
      await inSettings(async (h) => {
        if (!there) {
          // an alert that stands there now is another's: the one that comes next says the profile came
          if (!resume) {
            noAlert(await h.read());
            await stream.queueProfile(this.udid, caProfile(pem, await macName()));
          }
          await installProfile(h, id, installed, resume);
        }
        await setTrust(h, name, true);
      });
    } catch (e) {
      if (e instanceof PasscodeWanted) this.waits = id;
      throw e;
    }
    return INSTALLED_SAID;
  }

  async remove(sha256: string, name?: string, trustAlone = false) {
    const { stream, inSettings } = await this.here('the certificate');
    if (!trustAlone) await stream.removeProfile(this.udid, caProfileId(sha256));
    else if (await this.installed(sha256))
      await inSettings((h) => setTrust(h, must(name, "the certificate's name"), false));
  }
}
