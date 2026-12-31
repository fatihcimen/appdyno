import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf, flowHelpers } from './harness.js';

describe('a recording saved', () => {
  let dir: string;
  let device: FakeDevice;
  const { context } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    device.screen = 'home';
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const saved = async (touch: string) => {
    const call = callerOf(context());
    await call('run_flow', { action: 'record' });
    await call('tap_screen', { selector: { text: touch } });
    const file = join(dir, 'state', 'exports', 'a.flow');
    return (await call('run_flow', { action: 'stop', file })).text;
  };

  it('says it ends on another screen than it began on, as a replay of an app that brings that back starts there', async () => {
    // NetNewsWire brings back its last screen: a flow that ended elsewhere failed 2 of 2, and passed 2 of 2 with fresh clear
    const text = await saved('Form');
    expect(text).toContain('look at the end: another screen than the start');
    expect(text).toContain('`fresh clear`');
  });

  it("keeps a run_steps wait as the flow's own wait, so that a replay waits there too", async () => {
    const call = callerOf(context());
    await call('run_flow', { action: 'record' });
    await call('run_steps', {
      steps: [
        { tool: 'tap_screen', selector: { text: 'Form' } },
        { tool: 'wait', ms: 300 },
      ],
    });
    const r = await call('run_flow', {
      action: 'stop',
      file: join(dir, 'state', 'exports', 'a.flow'),
    });
    expect(r.text).toMatch(/\ntap role=button text="Form"\nwait 300\n/);
  });

  it('says nothing of it where it ends on the screen it began on', async () => {
    expect(await saved('Ana sayfa')).not.toContain('look at the end');
  });

  it("says it in the first step's one line where that brought an app already running to the front", async () => {
    // the line of a running first step tells already that a replay begins where the app is: said twice, it was 159 characters more
    const call = callerOf(context());
    await call('run_flow', { action: 'record' });
    await call('launch_app');
    await call('tap_screen', { selector: { text: 'Form' } });
    const file = join(dir, 'state', 'exports', 'a.flow');
    const r = await call('run_flow', { action: 'stop', file });
    expect(r.text).toContain('\nlaunch !running\n');
    expect(r.data.flagged).toEqual([
      expect.stringMatching(
        /^step 1: running: a replay begins where the app is; .*launch-app --restart instead, or a `fresh clear` line for an app that reopens its last screen$/,
      ),
    ]);
    expect(r.text).not.toContain('look at the end');
  });
});

describe('a replay that fails on a target not there', () => {
  let dir: string;
  const { context, refusal } = flowHelpers(
    () => new FakeDevice(),
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const failed = async (steps: string) => {
    const file = join(dir, 'flows', 'a.flow');
    mkdirSync(join(dir, 'flows'), { recursive: true });
    writeFileSync(file, `app dev.app\n\n${steps}`);
    return (await refusal(callerOf(context())('run_flow', { action: 'run', file }))).message;
  };
  const listings = (text: string) => text.match(/^\d+ elements: ref role "label" x,y flags/gm);

  it('lists the screen once, where its first step said it whole too', async () => {
    expect(listings(await failed('tap text="Nowhere"\n'))).toHaveLength(1);
  });

  it("lists the screen once, without the step's word that it did not change", async () => {
    // as NetNewsWire's replay that a launch began: 3,055 characters, the screen's count said twice
    const text = await failed('launch\ntap text="Nowhere"\n');
    expect(listings(text)).toHaveLength(1);
    expect(text).not.toContain('screen unchanged');
  });
});
