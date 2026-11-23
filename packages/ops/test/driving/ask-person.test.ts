import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

describe('a person asked to do what no tool can', () => {
  it('holds no turn of the device: a tap sent while the ask waits goes at once, and the screen it changes ends the ask', async () => {
    const { call } = await connect(new FakeDevice());
    await call('read_screen');
    // as a client that left the ask waiting and typed what the person gave it in the chat
    const asked = call('ask_person', { reason: 'the passcode', timeoutS: 6 });
    await new Promise((r) => setTimeout(r, 500));
    const tapped = await call('tap_screen', { selector: { text: 'Form' }, read: 'none' });
    expect(tapped.error).toBe(false);
    expect((await asked).data).toMatchObject({ by: 'screen' });
  });

  it('takes the screen an action sent just before it left, not that action’s own change, for its start', async () => {
    const { call } = await connect(new FakeDevice());
    await call('read_screen');
    const [tapped, asked] = await Promise.all([
      call('tap_screen', { selector: { text: 'Form' }, read: 'none' }),
      call('ask_person', { reason: 'Face ID', timeoutS: 2 }),
    ]);
    expect(tapped.error).toBe(false);
    expect(asked.data).toMatchObject({ by: 'timeout' });
    // as a step, within the turn its call holds
    const steps = await call('run_steps', {
      steps: [{ tool: 'ask_person', reason: 'Face ID', timeoutS: 1 }],
      read: 'none',
    });
    expect(steps.text).toContain('1. no answer in 1 s: Face ID');
  });
});
