import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testCommand } from '../src/test-command.js';

/** What the command hands the runner: kept here, and no flow runs. */
const handed = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock('@appdyno/ops', async (original) => {
  const ops = await original<typeof import('@appdyno/ops')>();
  return {
    ...ops,
    flowsFor: () => ({
      test: (options: Record<string, unknown>) => {
        handed.push(options);
        return Promise.reject(new Error('held'));
      },
    }),
  };
});

/** The options `appdyno test <a folder of one flow> ...words` hands the runner. */
async function optionsOf(...words: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-test-options-'));
  writeFileSync(join(dir, 'a.flow'), 'app dev.app\nassert text="Ana sayfa"\n');
  vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
  const ctx = new ServerContext(DEFAULT_POLICY, [], { tool: 'appdyno test', app: 'dev.app' });
  handed.length = 0;
  await expect(
    testCommand(
      [dir, '--artifacts', join(dir, 'out'), ...words],
      () => ctx,
      () => undefined,
      [],
    ),
  ).rejects.toThrow('held');
  return handed[0];
}

// what flows-ci and flow-phases asserted on a device, of the command's own words, held here without one
describe('appdyno test, what it hands the runner', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('retries nothing unless asked, so a flaky file fails a plain run', async () => {
    expect(await optionsOf()).toMatchObject({ retries: 0 });
    expect(await optionsOf('--retries', '2')).toMatchObject({ retries: 2 });
  });

  it("runs a flow's setup and teardown unless --no-setup says not to", async () => {
    expect(await optionsOf()).not.toHaveProperty('noSetup');
    expect(await optionsOf('--no-setup')).toMatchObject({ noSetup: true });
  });
});
