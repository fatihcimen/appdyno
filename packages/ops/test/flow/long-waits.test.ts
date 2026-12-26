import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf, flowHelpers } from './harness.js';

describe("a flow's waits longer than a tool's own most", () => {
  let dir: string;
  let device: FakeDevice;
  const { context, refusal } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    mkdirSync(join(dir, 'flows'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const run = (...lines: string[]) => {
    const file = join(dir, 'flows', 'r.flow');
    writeFileSync(file, `app dev.app\n${lines.join('\n')}\n`);
    return callerOf(context())('run_flow', { action: 'run', file });
  };
  /** The form comes on its own, as a sync that ends. */
  const formAfter = (ms: number) =>
    void setTimeout(() => {
      device.screen = 'form';
    }, ms);

  it('wait past 15 s for what comes later, and go on as it comes', async () => {
    formAfter(40_000);
    const began = Date.now();
    await run('wait_for text="Gönder" timeoutMs=120000');
    expect(Date.now() - began).toBeGreaterThanOrEqual(40_000);
    expect(Date.now() - began).toBeLessThan(45_000);
  });

  it('wait as long for a check of an element', async () => {
    formAfter(20_000);
    await run('assert text="Gönder" check=enabled timeoutMs=60000');
    expect(device.screen).toBe('form');
  });

  it('end at their own time, and say it whole', async () => {
    const began = Date.now();
    const wait = await refusal(run('wait_for text="Never" timeoutMs=40000'));
    expect(wait.code).toBe('TIMEOUT');
    expect(wait.message).toContain('text="Never" not shown after 40000 ms');
    expect(Date.now() - began).toBeGreaterThanOrEqual(40_000);
    expect(Date.now() - began).toBeLessThan(45_000);
    const check = await refusal(run('assert text="Never" timeoutMs=20000'));
    expect(check.code).toBe('CHECK_FAILED');
  });

  it('are no longer than one watch for a check of what moves, which would pass for a time it did not see', async () => {
    const e = await refusal(run('assert text="Form" check=moves expect=false timeoutMs=60000'));
    expect(e.message).toContain('line 2: assert: timeoutMs is 0 to 15000');
  });

  it('are refused past ten minutes, before anything runs', async () => {
    const e = await refusal(run('launch', 'wait_for text="Form" timeoutMs=600001'));
    expect(e.message).toContain('line 3: wait_for: timeoutMs is 0 to 600000');
    expect(device.calls.filter((c) => c.name === 'launch')).toEqual([]);
  });
});
