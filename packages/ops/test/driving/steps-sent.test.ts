import { expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { act, connect } from './shared.js';

const TAP = { tool: 'tap_screen', x: 10, y: 10 };
const LOOK = { tool: 'check_element', selector: { text: 'Form' } };
const LOST = { tool: 'tap_screen', selector: { text: 'Nothing like it' } };

/** What a run whose last step fails says of what went out, in its text and its fields. */
const failed = async (steps: object[]) => {
  const device = new FakeDevice();
  const { call } = await connect(device);
  const r = await call('run_steps', { steps, read: 'none' });
  expect(r.error, r.text).toBe(true);
  return { text: r.text, dispatched: r.data.dispatched, sent: act(device).length };
};

it(
  'says a run touched the app where a step before the one that failed did',
  fakeTimed(async () => {
    const r = await failed([TAP, TAP, LOST]);
    expect(r.sent).toBe(2);
    expect(r.dispatched).toBe(true);
    expect(r.text).toContain('\nstep 3 sent nothing; steps 1 and 2 did, and stand');
    // the step's own words would read as the call's: nothing sent, so send all of it again
    expect(r.text).not.toContain('no touch was sent');
  }),
);

it(
  'says a tool that acts did, and not a look or a wait',
  fakeTimed(async () => {
    const clear = { tool: 'press_key', key: 'home' };
    const r = await failed([LOOK, clear, { tool: 'wait', ms: 1 }, LOST]);
    expect(r.dispatched).toBe(true);
    expect(r.text).toContain('\nstep 4 sent nothing; step 2 did, and stands');
  }),
);

it(
  'leaves a run that touched nothing as its step says it',
  fakeTimed(async () => {
    const r = await failed([LOOK, LOST]);
    expect(r).toMatchObject({ sent: 0, dispatched: false });
    expect(r.text).toContain('(no touch was sent)');
    expect(r.text).not.toContain('stand');
  }),
);

it(
  'says of a check that failed after a touch that the touch stands',
  fakeTimed(async () => {
    const r = await failed([TAP, { ...LOOK, check: 'absent', timeoutMs: 100 }]);
    expect(r.dispatched).toBe(true);
    expect(r.text).toContain('\nstep 2 sent nothing; step 1 did, and stands');
  }),
);
