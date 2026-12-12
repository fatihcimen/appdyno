import { mkdirSync, mkdtempSync, statfsSync, writeFileSync, type StatsFs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { launchdFiles } from '../src/sim-lean.js';
import { Simulators } from '../src/simulators.js';
import type { Simctl } from '../src/simctl.js';

vi.mock('node:fs', async (actual) => {
  const fs = await actual<typeof import('node:fs')>();
  return { ...fs, statfsSync: vi.fn(fs.statfsSync) };
});

const BASE = '0A000000-0000-4000-8000-000000000001';

beforeEach(() => {
  // the default set's folder, under a home of this test's own
  const home = mkdtempSync(join(tmpdir(), 'appdyno-sim-home-'));
  const data = join(home, 'Library/Developer/CoreSimulator/Devices', BASE, 'data');
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, 'kept'), Buffer.alloc(1_048_576, 1));
  vi.stubEnv('HOME', home);
  // launchd's stores, which a copy takes and a delete leaves none of, in a folder of the test's own
  launchdFiles.folder = mkdtempSync(join(tmpdir(), 'appdyno-launchd-'));
});
afterEach(() => {
  launchdFiles.folder = '/private/var/tmp';
  vi.unstubAllEnvs();
});

it("clones a simulator in the default set where the disk holds it grown to its base's size, and deletes one", async () => {
  const said: string[] = [];
  const simulators = new Simulators({
    exec: (args: string[]) => {
      said.push(args.join(' '));
      return Promise.resolve(args[0] === 'clone' ? '0C000000-0000-4000-8000-000000000001\n' : '');
    },
  } as unknown as Simctl);
  expect(await simulators.copy(BASE, 'appdyno-pool-1')).toBe(
    '0C000000-0000-4000-8000-000000000001',
  );
  vi.mocked(statfsSync).mockReturnValueOnce({ bavail: 16, bsize: 4096 } as StatsFs);
  await expect(simulators.copy(BASE, 'appdyno-pool-2')).rejects.toMatchObject({
    code: 'UNSUPPORTED',
    message: `a clone of ${BASE} may grow to its 0.0 GB, and this disk has 0.0 GB free`,
  });
  await simulators.remove('0C000000-0000-4000-8000-000000000001');
  expect(said).toEqual([
    `clone ${BASE} appdyno-pool-1`,
    'delete 0C000000-0000-4000-8000-000000000001',
  ]);
});
