import { describe, expect, it } from 'vitest';

import type { Adb } from '../src/adb.js';
import { AndroidSettings } from '../src/settings.js';

/**
 * A phone whose person keeps the screen locked, as Android 14 and later hold its rotation: as the home screen, which
 * stands upright whatever the lock says, comes in front, the system keeps the lock's rotation, and writes it again over
 * any other once an app opens. With auto-rotate on it writes nothing.
 */
class Phone {
  auto = '0';
  user = '0';
  front = 'dev.appdyno.fixture/.ListActivity';
  opened: string[] = [];
  /** What the system writes again once the home screen is left. */
  private kept: string | undefined;

  constructor(
    private readonly sdk = 37,
    private readonly homeApp = 'com.oem.home/.Launcher',
  ) {}

  goHome() {
    if (this.sdk >= 34) this.kept ??= this.user;
    this.front = this.homeApp;
  }
  open(activity: string) {
    if (this.kept !== undefined && this.auto === '0') this.user = this.kept;
    this.kept = undefined;
    this.front = activity;
  }

  private one(command: string): string {
    const [, verb, key, v = ''] =
      /^settings (get|put|delete) system (\w+) ?(\S*)/.exec(command) ?? [];
    if (verb) {
      const at = key === 'user_rotation' ? 'user' : 'auto';
      if (verb === 'get') return this[at];
      this[at] = verb === 'put' ? v : 'null';
      return '';
    }
    if (command.startsWith('getprop ro.build.version.sdk')) return String(this.sdk);
    if (command.startsWith('dumpsys window displays'))
      return `  mFocusedApp=ActivityRecord{202050692 u0 ${this.front} t13068}`;
    if (command.startsWith('cmd package resolve-activity')) return this.homeApp;
    if (command.startsWith('am start ')) {
      this.opened.push(command);
      this.open('com.android.settings/.DateTime');
      return '';
    }
    if (command === 'input keyevent HOME') {
      this.goHome();
      return '';
    }
    throw new Error(`the phone was asked ${command}`);
  }

  settings = new AndroidSettings(
    {
      exec: (_serial: string, command: string) =>
        Promise.resolve(
          command
            .replace(/ 2>&1$/, '')
            .split('; ')
            .map((c) => this.one(c))
            .join('\n'),
        ),
    } as unknown as Adb,
    'Y9',
  );
}

describe('a turn put back on a phone whose person keeps the screen locked', () => {
  it('holds once an app opens, where the home screen stood in front as it went back', async () => {
    const phone = new Phone();
    phone.user = '1';
    phone.goHome();
    await phone.settings.set('orientation', 'auto-rotate 0, rotation 0');
    expect([phone.auto, phone.user, phone.front]).toEqual(['0', '0', 'com.oem.home/.Launcher']);
    phone.open('dev.appdyno.fixture/.ListActivity');
    expect([phone.auto, phone.user]).toEqual(['0', '0']);
  });

  it('holds where the system wrote the upright rotation itself as the home screen came', async () => {
    const phone = new Phone();
    phone.user = '1';
    phone.goHome();
    phone.user = '0';
    await phone.settings.set('orientation', 'auto-rotate 0, rotation 0');
    phone.open('dev.appdyno.fixture/.ListActivity');
    expect(phone.user).toBe('0');
  });

  it('opens nothing with an app in front, with auto-rotate on, or on an Android that keeps no rotation', async () => {
    const inApp = new Phone();
    const byTheSensor = new Phone();
    const older = new Phone(33);
    for (const phone of [inApp, byTheSensor, older]) phone.user = '1';
    byTheSensor.goHome();
    older.goHome();
    await inApp.settings.set('orientation', 'auto-rotate 0, rotation 0');
    await byTheSensor.settings.set('orientation', 'auto-rotate 1, rotation 0');
    await older.settings.set('orientation', 'auto-rotate 0, rotation 0');
    expect([inApp.opened, byTheSensor.opened, older.opened]).toEqual([[], [], []]);
    for (const phone of [inApp, byTheSensor, older]) phone.open('dev.appdyno.fixture/.Main');
    expect([inApp.user, byTheSensor.user, older.user]).toEqual(['0', '0', '0']);
  });
});
