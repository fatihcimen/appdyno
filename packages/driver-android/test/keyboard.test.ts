import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidDevice } from '../src/device.js';

/**
 * A device whose agent has the system close the keyboard, `asks`, or finds no such call, and whose input method service
 * says `said` of it: what was sent to the device, in order.
 */
function withKeyboard(asks: boolean, said = '') {
  const sent: string[] = [];
  const d = new AndroidDevice('emulator-5640', {
    exec: (_serial: string, command: string) => (sent.push(command), Promise.resolve(said)),
  } as unknown as Adb);
  Object.assign(d, {
    call: (method: string) => (sent.push(method), Promise.resolve({ result: { asked: asks } })),
    key: (key: string) => (sent.push(`key ${key}`), Promise.resolve({})),
  });
  return { d, sent };
}

describe('the on-screen keyboard closed', () => {
  const ASKED = 'dumpsys input_method | grep -m 1 mInputShown';

  it('is closed by the system, with no key that an app which closed its own would take', async () => {
    const { d, sent } = withKeyboard(true);
    await d.dismissKeyboard();
    expect(sent).toEqual(['keyboard.hide']);
  });

  it('takes Back on an Android that cannot be asked, while the system says it is shown', async () => {
    const { d, sent } = withKeyboard(false, '      mInputShown=true\n');
    await d.dismissKeyboard();
    expect(sent).toEqual(['keyboard.hide', ASKED, 'key back']);
  });

  it('takes no key there once the app has closed it, as Back would leave the screen', async () => {
    const { d, sent } = withKeyboard(false, '  mShowRequested=false mInputShown=false\n');
    await d.dismissKeyboard();
    expect(sent).toEqual(['keyboard.hide', ASKED]);
  });

  it('takes Back there where the system does not say', async () => {
    const { d, sent } = withKeyboard(false);
    await d.dismissKeyboard();
    expect(sent).toEqual(['keyboard.hide', ASKED, 'key back']);
  });
});
