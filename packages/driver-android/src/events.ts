import type {
  BiometricAnswer,
  CallAct,
  DeviceEvent,
  DeviceEvents,
  Push,
  SettingName,
} from '@appdyno/core';
import { LocalFcm } from './fcm-local.js';
import { BY_TYPE, FcmPush } from './fcm-push.js';
import { DeviceError, type Tree } from '@appdyno/protocol';
import { shq, type Adb } from './adb.js';
import { EmulatorFingerprint, PHONE_FINGERPRINT } from './fingerprint.js';
import { ANDROID_PUSHES, AndroidPush } from './push.js';
import { logcatCommand } from './logs.js';
import { emulatorConsole, noConsole, shellOf } from './settings.js';

export class AndroidEvents implements DeviceEvents {
  private readonly sh: (command: string) => Promise<string>;
  private readonly emu: (what: string, ...words: string[]) => Promise<string>;
  private readonly fingerprint: EmulatorFingerprint;
  private readonly pusher: AndroidPush;
  /** By Google's servers, once a person set FCM up. */
  private readonly fcm: FcmPush;
  /** FCM's own message straight to the app's Firebase SDK, until then. */
  private readonly local: LocalFcm;

  constructor(
    adb: Adb,
    private readonly serial: string,
    /** The screen as the agent reads it, for the steps of Settings' enrolment. */
    screen: () => Promise<Tree> = () => Promise.reject(new Error('no screen to read')),
  ) {
    this.sh = shellOf(adb, serial);
    this.emu = (what, ...words) => emulatorConsole(adb, serial, what, words);
    this.fingerprint = new EmulatorFingerprint(serial, this.sh, this.emu, screen);
    this.pusher = new AndroidPush(this.sh);
    this.local = new LocalFcm(this.sh);
    const since = Date.now();
    this.fcm = new FcmPush({
      installed: async (app) => (await this.sh(`pm path ${shq(app)}`)).startsWith('package:'),
      // the app's own lines in this session: those of the process running now
      lines: async (app) => {
        const pid = (await this.sh(`pidof ${shq(app)}`)).trim().split(/\s+/)[0];
        if (!pid) return [];
        return (
          await this.sh(logcatCommand(pid, { since, level: 'verbose', maxLines: 10_000 }))
        ).split('\n');
      },
    });
  }

  cannot(event: DeviceEvent) {
    if (this.serial.startsWith('emulator-')) return undefined;
    return event === 'biometric'
      ? PHONE_FINGERPRINT
      : noConsole(event === 'call' ? 'calls' : 'SMS');
  }

  async call(number: string, act: CallAct) {
    await this.emu(
      'calls',
      'gsm',
      act === 'ring' ? 'call' : act === 'end' ? 'cancel' : act,
      number,
    );
  }

  async sms(from: string, text: string) {
    await this.emu('SMS', 'sms', 'send', from, text.replace(/\s+/g, ' '));
  }

  async pushRoutes(app?: string) {
    const byFcm = this.fcm.routes();
    const sender = app && byFcm.length === 0 ? await this.local.sender(app) : undefined;
    return ANDROID_PUSHES.map(
      (r) => byFcm.find((f) => f.type === r.type) ?? (sender ? LocalFcm.route(r, sender) : r),
    );
  }

  async push(app: string, push: Push) {
    if (this.fcm.routes().some((r) => r.type === push.type)) return this.fcm.push(app, push);
    if (!BY_TYPE[push.type]) return this.pusher.send(app, push);
    const sender = await this.local.sender(app);
    if ('why' in sender) throw new DeviceError('UNSUPPORTED', sender.why);
    return this.local.send(app, push, sender.by);
  }

  pushToken(app: string, token: string) {
    this.fcm.typed(app, token);
  }

  biometric(answer: BiometricAnswer, setUp?: (name: SettingName, value: string) => Promise<void>) {
    return this.fingerprint.answer(answer, setUp);
  }

  resetKeychain(): Promise<number> {
    return Promise.reject(
      new DeviceError(
        'UNSUPPORTED',
        "Android has no keychain: clearing an app's data empties what it keeps",
      ),
    );
  }
}
