import { describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidDevice } from '../src/device.js';

/**
 * A device whose agent is told whether the app asks for the keyboard, or is not, `told`, and whose input method service
 * says `said` of it: what was sent to the device, in order.
 */
function withKeyboard(told: boolean, said = '') {
  const sent: string[] = [];
  const d = new AndroidDevice('emulator-5640', {
    exec: (_serial: string, command: string) => (sent.push(command), Promise.resolve(said)),
  } as unknown as Adb);
  Object.assign(d, {
    call: (method: string) => (sent.push(method), Promise.resolve({ result: { told } })),
    key: (key: string) => (sent.push(`key ${key}`), Promise.resolve({})),
  });
  return { d, sent };
}

describe('the on-screen keyboard closed', () => {
  const ASKED = 'dumpsys input_method | grep -m 1 mInputShown';

  it('is closed by the agent, which looks whether the app asks for it and presses Back in one step', async () => {
    const { d, sent } = withKeyboard(true);
    await d.dismissKeyboard();
    expect(sent).toEqual(['keyboard.hide']);
  });

  it('takes Back on an Android that does not tell the agent, while the system says it is shown', async () => {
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
