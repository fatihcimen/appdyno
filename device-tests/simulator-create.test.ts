import { afterAll, assert, describe, expect, it } from 'vitest';
import { simulatorProvider, Simctl } from './workspace.js';
import { type Answer, opsOn } from './helpers.js';

/**
 * Creates a simulator of a model and starts it, with APPDYNO_IOS_UDID set for a Mac that has simulators at all: what
 * it makes is deleted again, and nothing else is touched.
 */
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

describe.skipIf(!SIMULATOR)('a simulator of a model', () => {
  const simctl = new Simctl();
  let made: string | undefined;
  const { call, ctx } = opsOn(simulatorProvider(), SIMULATOR, 'dev.appdyno.fixture');
  afterAll(async () => {
    if (!made) return;
    await ctx.forget(made);
    await simctl.shutdown(made);
    await simctl.exec(['delete', made]);
  }, 240_000);

  it('is created on a runtime that runs it, and started', async () => {
    const r = await call('manage_simulator', {
      action: 'create',
      name: 'iPhone SE (3rd generation)',
    });
    // one made that did not start stays on this Mac, its id only in the refusal's words: it is deleted all the same
    made =
      r.data.serial ??
      /([0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}) did not start/.exec(r.text)?.[1];
    ok(r);
    assert(made);
    expect(await simctl.state(made)).toBe('Booted');
    expect(ok(await call('list_devices', { selected: true })).data.serial).toBe(made);
    expect(r.text).toContain(`xcrun simctl delete ${made}`);
    const none = await call('manage_simulator', { action: 'create', name: 'Nokia 3310' });
    expect(none.data.code).toBe('NOT_FOUND');
    expect(none.text).toContain('no runtime on this Mac runs a Nokia 3310');
  }, 240_000);
});
