import { PUSH_TYPES } from '@appdyno/core';
import type {
  BiometricAnswer,
  DeviceEvent,
  DeviceEvents,
  Push,
  PushRoute,
  PushTokenKind,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { ApnsPush } from './apns-push.js';
import type { Devicectl } from './devicectl.js';
import { PhoneApnsTarget, type PhoneBuild } from './phone-apns.js';
import type { PhoneLogs } from './phone-logs.js';

const PHONE_CANNOT = {
  push: "a real iPhone takes a push only from Apple's servers, once a person sets APNs up with `appdyno push setup apns`: else open the app's deep link, or push to a simulator",
  tapped: 'nothing taps a push on an iPhone but a person: push an alert, and a person taps it',
  // seen on one iPhone with no face enrolled: `devicectl device simulate biometrics` says so and exits 0, so it proves nothing
  biometric:
    'an iPhone takes biometrics only from a person: devicectl reads it as supporting no simulation',
  keychain: "an iPhone's keychain is emptied only by erasing it",
  call: 'an iPhone takes calls only from the network',
  sms: 'an iPhone takes messages only from the network',
} as const;

/** An iPhone's one-time events: a push by APNs, once a person sets it up; for each other, why not. */
export class PhoneEvents implements DeviceEvents {
  private readonly target: PhoneApnsTarget;
  private readonly apns: ApnsPush;

  constructor(ctl: Devicectl, builds: Map<string, PhoneBuild>, logs?: PhoneLogs) {
    this.target = new PhoneApnsTarget(ctl, builds, undefined, logs);
    this.apns = new ApnsPush(this.target);
  }

  pushRoutes(): Promise<PushRoute[]> {
    return new Promise((resolve) => {
      const byApns = this.apns.routes();
      resolve(
        PUSH_TYPES.map(
          (type) =>
            // APNs, once set up, takes every type but a tap, which no setup makes
            byApns.find((r) => r.type === type) ?? {
              type,
              why: type === 'tapped' ? PHONE_CANNOT.tapped : PHONE_CANNOT.push,
            },
        ),
      );
    });
  }

  async push(app: string, push: Push): Promise<string> {
    const route = (await this.pushRoutes()).find((r) => r.type === push.type);
    if (!route || 'why' in route) throw new DeviceError('UNSUPPORTED', route?.why ?? push.type);
    return this.apns.push(app, push);
  }

  pushToken(app: string, token: string, kind?: PushTokenKind) {
    this.apns.typed(app, token, kind);
  }

  /** Lets go of each app's console followed for its tokens. */
  close() {
    this.target.close();
  }

  biometric(_answer: BiometricAnswer): Promise<undefined> {
    return Promise.reject(new DeviceError('UNSUPPORTED', PHONE_CANNOT.biometric));
  }

  resetKeychain(): Promise<number> {
    return Promise.reject(new DeviceError('UNSUPPORTED', PHONE_CANNOT.keychain));
  }

  cannot(event: DeviceEvent) {
    return PHONE_CANNOT[event];
  }

  call(): Promise<void> {
    return Promise.reject(new DeviceError('UNSUPPORTED', PHONE_CANNOT.call));
  }

  sms(): Promise<void> {
    return Promise.reject(new DeviceError('UNSUPPORTED', PHONE_CANNOT.sms));
  }
}
