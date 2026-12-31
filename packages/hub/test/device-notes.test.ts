import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device, ListedDevice } from '@appdyno/core';
import { DEFAULT_POLICY, deviceLog, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HubList } from '../src/hub-list.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
});
afterEach(() => vi.unstubAllEnvs());

it('keeps when a phone came to the list, what it waited for and when it left, each once', async () => {
  let listed: ListedDevice[] = [];
  const need = vi.fn((): Promise<'not-trusted' | undefined> => Promise.resolve(undefined));
  const list = new HubList(
    new ServerContext(DEFAULT_POLICY, [
      {
        list: () => Promise.resolve(listed),
        handles: () => true,
        need,
        open: () =>
          ({
            hardware: () => Promise.resolve({ platform: 'android', controls: [], name: 'Galaxy' }),
          }) as unknown as Device,
      },
    ]),
    { showing: () => undefined, windowUp: () => undefined, tell: () => undefined },
  );
  const said = () => deviceLog(10).map((l) => `${l.serial ?? 'Mac'}: ${l.said}`);
  const phone: ListedDevice = { serial: 'R58M', state: 'device', ready: true };
  await list.refresh();
  expect(said()).toEqual([]);
  listed = [phone];
  await list.refresh();
  await list.refresh();
  need.mockResolvedValue('not-trusted');
  listed = [{ ...phone, state: 'unauthorized', ready: false }];
  await list.refresh();
  listed = [];
  await list.refresh();
  await list.refresh();
  listed = [phone];
  need.mockResolvedValue(undefined);
  await list.refresh();
  expect(said()).toEqual([
    'R58M: listed',
    'R58M: listed, waiting not-trusted',
    'R58M: gone from the list',
    'R58M: listed',
  ]);
});
