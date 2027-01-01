import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidDevice } from '../src/device.js';
import { overLock, WINDOWS_READ } from '../src/passcode.js';
import { focusOf, VIEWS_READ } from '../src/views.js';
import { FOCUS_READ, FOCUSED_APP_READ, KEYGUARD_READ } from '../src/window-dump.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

/**
 * fixtures/window/*.txt are real `dumpsys window`, with only its section headers and the lines read here kept:
 * after-an-anr on a Samsung SM-A525F (Android 14) back on its lock screen after the fixture's ANR, no-anr on a Xiaomi
 * 25078RA3EY (Android 16) that had none since boot, mirror-open-* on each with the fixture's form under a mirror.
 * mirror-open-xiaomi-apps is that Xiaomi's `dumpsys window visible-apps`, the lines its views are read by kept.
 */
const recorded = (name: string) => join(import.meta.dirname, 'fixtures/window', `${name}.txt`);
/** The read itself, run here on a recorded dump in place of the phone's. */
const read = (name: string, command: string) =>
  execSync(command.replace('dumpsys window', `cat ${recorded(name)}`), { encoding: 'utf8' });

describe('a read of the window dump', () => {
  it("takes what is true now, not the last ANR's copy", () => {
    expect(read('after-an-anr', FOCUS_READ)).toContain('NotificationShade');
    expect(read('after-an-anr', KEYGUARD_READ)).toContain('isKeyguardShowing=true');
  });

  it('reads the same with no ANR since boot', () => {
    expect(read('no-anr', FOCUS_READ)).toContain('mCurrentFocus=null');
    expect(read('no-anr', KEYGUARD_READ)).toContain('isKeyguardShowing=false');
  });

  it.each(['samsung', 'xiaomi'])("reads the phone's own display, not a mirror's: %s", (phone) => {
    const dump = `mirror-open-${phone}`;
    expect(read(dump, FOCUS_READ)).toContain('FormActivity');
    expect(read(dump, KEYGUARD_READ)).toContain('isKeyguardShowing=false');
  });

  it("finds the app in front on the phone's own display, which a mirror's stands before", () => {
    // each whole command as the phone's shell runs it, its dumpsys a stand-in
    const ran = (command: string) =>
      execSync(
        `dumpsys() { case "$1" in window) cat ${recorded('mirror-open-xiaomi-apps')};; *) echo "asked $*";; esac; }; ${command}`,
        { encoding: 'utf8' },
      );
    const views = ran(VIEWS_READ);
    expect(views).toContain('asked activity dev.appdyno.fixture/.FormActivity');
    expect(focusOf(views)).toMatchObject({ component: 'dev.appdyno.fixture/.FormActivity' });
    expect(ran(FOCUSED_APP_READ)).toContain('dev.appdyno.fixture/.FormActivity');
    // what a code for the lock screen is typed by: the window with the focus, and nothing over it
    expect(overLock(ran(WINDOWS_READ))).toBeUndefined();
  });

  it(
    'a read of a dozing display wakes it, though the app is still listed',
    fakeTimed(async () => {
      const commands: string[] = [];
      const exec = (_serial: string, command: string) => {
        commands.push(command);
        return Promise.resolve(command.includes('dumpsys power') ? 'mWakefulness=Dozing\n' : '');
      };
      const windows = [{ type: 1, pkg: 'dev.app', layer: 0, b: [0, 0, 1080, 2400] }];
      const device = new AndroidDevice('s', { exec } as unknown as Adb);
      const call = () => Promise.resolve({ result: { windows, nodes: [], dark: true } });
      await Object.assign(device, { call }).tree();
      expect(commands).toContain('input keyevent KEYCODE_WAKEUP');
    }),
  );

  it('a look at a dozing display leaves it as it is', async () => {
    const commands: string[] = [];
    const exec = (_serial: string, command: string) => {
      commands.push(command);
      return Promise.resolve(command.includes('dumpsys power') ? 'mWakefulness=Dozing\n' : '');
    };
    const windows = [{ type: 1, pkg: 'dev.app', layer: 0, b: [0, 0, 1080, 2400] }];
    const device = new AndroidDevice('s', { exec } as unknown as Adb);
    const params: unknown[] = [];
    const call = (_method: string, p: unknown) => {
      params.push(p);
      return Promise.resolve({ result: { windows, nodes: [], dark: true } });
    };
    await Object.assign(device, { call }).tree({ asItIs: true });
    expect(commands).toEqual([]);
    expect(params).toEqual([{}]);
  });

  it(
    'a phone locked since its last ANR is seen as locked, and is dismissed',
    fakeTimed(async () => {
      const commands: string[] = [];
      const exec = (_serial: string, command: string) => {
        commands.push(command);
        return Promise.resolve(
          command.includes('dumpsys window')
            ? `mWakefulness=Awake\n${read('after-an-anr', KEYGUARD_READ)}`
            : '',
        );
      };
      const state = await new AndroidDevice('s', { exec } as unknown as Adb).ensureAwake();
      expect(state.locked).toBe(true);
      expect(commands).toContain('wm dismiss-keyguard');
    }),
  );
});
