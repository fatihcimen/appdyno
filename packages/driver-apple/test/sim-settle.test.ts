import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostCan } from '@appdyno/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import type { ListedApp } from '../src/sim-data.js';
import { appsElsewhere, settleTimes } from '../src/sim-settle.js';
import { Simulators } from '../src/simulators.js';

const BASE = '0A000000-0000-4000-8000-000000000001';
const COPY = '0C000000-0000-4000-8000-000000000001';
const BOOTING = 'Unable to lookup in current state: Booting';
const bundle = (udid: string) =>
  `/Users/a/Library/Developer/CoreSimulator/Devices/${udid}/data/Containers/Bundle/Application/1F000000-0000-4000-8000-000000000001/Fixture.app`;
const elsewhere = `dev.appdyno.fixture at ${bundle(BASE)}`;

/** What a clone lists: Safari, and the fixture in the base's folder for its first `early` looks, then in its own. */
function clone(early: number) {
  let looks = 0;
  const list = (): Promise<Record<string, ListedApp>> =>
    Promise.resolve({
      'com.apple.mobilesafari': { ApplicationType: 'System', Path: '/Library/Safari.app' },
      'dev.appdyno.fixture': {
        ApplicationType: 'User',
        Path: bundle(++looks <= early ? BASE : COPY),
      },
    });
  return { list, looks: () => looks };
}

beforeEach(() => {
  settleTimes.everyMs = 1;
});
afterEach(() => {
  settleTimes.boundMs = 120_000;
  settleTimes.everyMs = 1_000;
  vi.unstubAllEnvs();
});

it('names each app a person installed that a clone lists in another folder, at the first list', async () => {
  const { list, looks } = clone(3);
  expect(await appsElsewhere(list, COPY)).toEqual([elsewhere]);
  expect(await appsElsewhere(list, COPY, true)).toEqual([]);
  expect(looks()).toBe(4);
});

it("waiting for its own, is refused past its bound, naming each app still in another's folder", async () => {
  settleTimes.boundMs = 30;
  await expect(appsElsewhere(clone(Infinity).list, COPY, true)).rejects.toMatchObject({
    code: 'TIMEOUT',
    message: `${COPY} still lists ${elsewhere}, not in its own folder, 0 s after its boot`,
  });
});

it('looks again where the list fails, and is refused saying so past its bound', async () => {
  let looks = 0;
  const { list } = clone(0);
  await appsElsewhere(() => (++looks === 1 ? Promise.reject(new Error(BOOTING)) : list()), COPY);
  expect(looks).toBe(2);
  settleTimes.boundMs = 0;
  await expect(appsElsewhere(() => Promise.reject(new Error(BOOTING)), COPY)).rejects.toThrow(
    `simctl listapps ${COPY} failed: ${BOOTING}, 0 s after its boot`,
  );
});

/**
 * A booted clone as simctl answers for it, in the default set under a home of the test's own: the fixture in the base's
 * folder until it has booted `early` times more, and LaunchServices' files in its own.
 */
function booted(early: number) {
  const home = mkdtempSync(join(tmpdir(), 'appdyno-sim-home-'));
  vi.stubEnv('HOME', home);
  const lsd = join(home, 'Library/Developer/CoreSimulator/Devices', COPY, 'data/var/db/lsd');
  mkdirSync(lsd, { recursive: true });
  for (const f of [
    'com.apple.LaunchServices-1-v2.csstore',
    'com.apple.LaunchServices.InstallJournal',
  ])
    writeFileSync(join(lsd, f), '');
  const said: string[] = [];
  let boots = 0;
  const simctl = {
    // a boot looks for it, to say where its memory is not shared
    list: () => Promise.resolve([]),
    exec: (args: string[]) => {
      said.push(args.join(' '));
      return Promise.resolve(`{
  "com.apple.mobilesafari" = { ApplicationType = System; Path = "/Library/Safari.app"; };
  "dev.appdyno.fixture" = { ApplicationType = User; Path = "${bundle(boots < early ? BASE : COPY)}"; };
}`);
    },
    boot: (udid: string) => {
      said.push(`boot ${udid}`);
      boots++;
      return Promise.resolve();
    },
    shutdown: (udid: string) => {
      said.push(`shutdown ${udid}`);
      return Promise.resolve();
    },
  } as unknown as Simctl;
  return { simulators: new Simulators(simctl, () => Promise.resolve()), said, lsd };
}

it.runIf(hostCan('iOS'))(
  'leaves a clone that lists its apps in its own folder as it is',
  async () => {
    const { simulators, said } = booted(0);
    expect(await simulators.settled(COPY)).toBe(false);
    expect(said).toEqual([`listapps ${COPY}`]);
  },
);

it.runIf(hostCan('iOS'))(
  "makes one that lists them in its base's its own: shut down, its records forgotten, booted again",
  async () => {
    const { simulators, said, lsd } = booted(1);
    expect(await simulators.settled(COPY)).toBe(true);
    expect(said).toEqual([
      `listapps ${COPY}`,
      `shutdown ${COPY}`,
      `boot ${COPY}`,
      `listapps ${COPY}`,
    ]);
    expect(readdirSync(lsd)).toEqual(['com.apple.LaunchServices.InstallJournal']);
  },
);

it.runIf(hostCan('iOS'))(
  'is refused where it lists them elsewhere still, once booted again',
  async () => {
    settleTimes.boundMs = 0;
    const { simulators } = booted(2);
    await expect(simulators.settled(COPY)).rejects.toThrow(
      `${COPY} still lists ${elsewhere}, not in its own folder`,
    );
    await expect(simulators.settled('not-a-udid')).rejects.toThrow(
      'not a simulator id: not-a-udid',
    );
  },
);
