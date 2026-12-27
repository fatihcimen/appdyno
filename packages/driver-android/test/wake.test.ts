import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it } from 'vitest';
import { wakeScreen } from '../src/wake.js';

/** A phone by its `dumpsys power` and keyguard, each key it was sent, and how often it was told a person is here. */
function phone(state: { awake: boolean; locked?: boolean }) {
  const keys: string[] = [];
  let told = 0;
  const here = () => Promise.resolve(++told);
  const shell = (command: string) => {
    if (command.startsWith('input ')) keys.push(command.replace('input ', ''));
    if (command.includes('KEYCODE_WAKEUP')) state.awake = true;
    if (command === 'wm dismiss-keyguard') state.locked = false;
    return Promise.resolve(
      command.includes('dumpsys power')
        ? `mWakefulness=${state.awake ? 'Awake' : 'Asleep'}\nisKeyguardShowing=${String(state.locked === true)}\n`
        : 'mCurrentFocus=Window{1 u0 dev.app/.Main}',
    );
  };
  return {
    keys,
    told: () => told,
    wake: () => wakeScreen(shell, () => ({ w: 720, h: 1600 }), here),
  };
}

describe('a screen made ready', () => {
  it(
    'starts the timeout of a lit one again with no key, which would wait on an app that does not answer',
    fakeTimed(async () => {
      const p = phone({ awake: true });
      expect(await p.wake()).toEqual({ woke: false, unlocked: false, locked: false });
      expect(p.keys).toEqual([]);
      expect(p.told()).toBe(1);
    }),
  );

  it(
    'wakes a dark one, whose timeout starts with that',
    fakeTimed(async () => {
      const p = phone({ awake: false });
      expect(await p.wake()).toEqual({ woke: true, unlocked: false, locked: false });
      expect(p.keys).toEqual(['keyevent KEYCODE_WAKEUP']);
      expect(p.told()).toBe(0);
    }),
  );

  it(
    'sends no other key to a lock screen',
    fakeTimed(async () => {
      const p = phone({ awake: true, locked: true });
      expect(await p.wake()).toEqual({ woke: false, unlocked: true, locked: false });
      expect(p.keys).toEqual([]);
    }),
  );
});
