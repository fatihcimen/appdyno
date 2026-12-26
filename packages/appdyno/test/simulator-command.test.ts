import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LEAN_IDS } from '@appdyno/core';
import { launchdFiles, Simctl } from '@appdyno/driver-apple';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asHost } from '@appdyno/testing/fake-host.js';
import { simulatorCommand, takeFull } from '../src/simulator-command.js';

asHost('darwin');

const MINE = '0B000000-0000-4000-8000-0000000000B1';
const TWIN = '0B000000-0000-4000-8000-0000000000B2';
const OLD = '0B000000-0000-4000-8000-0000000000B3';
const IOS_27 = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';
const IOS_26 = 'com.apple.CoreSimulator.SimRuntime.iOS-26-5';

/** This Mac's simulators as simctl lists them: two share a name, and one is of a runtime with no list. */
function simctlSaying(state = 'Shutdown') {
  const sim = (udid: string, name: string) => ({ udid, name, state, isAvailable: true });
  const said: string[] = [];
  const simctl = Object.assign(new Simctl({}), {
    exec: (args: string[]) => {
      said.push(args.join(' '));
      if (args.join(' ') === 'list -j devices')
        return Promise.resolve(
          JSON.stringify({
            devices: {
              [IOS_27]: [
                sim(MINE, 'Mine'),
                sim(TWIN, 'Twin'),
                sim(`${TWIN.slice(0, -1)}9`, 'Twin'),
              ],
              [IOS_26]: [sim(OLD, 'Old')],
            },
          }),
        );
      if (args[0] === 'list')
        return Promise.resolve(
          JSON.stringify({
            runtimes: [
              { identifier: IOS_27, name: 'iOS 27.2' },
              { identifier: IOS_26, name: 'iOS 26.5' },
            ],
          }),
        );
      return Promise.resolve('');
    },
  });
  return { simctl, said };
}

async function run(args: string[], state?: string) {
  const out: string[] = [];
  const err: string[] = [];
  const { simctl, said } = simctlSaying(state);
  const code = await simulatorCommand(
    args,
    (l) => out.push(l),
    (l) => err.push(l),
    simctl,
  );
  return { code, out, err, said };
}

const store = (udid: string) =>
  readFileSync(
    join(launchdFiles.folder, `com.apple.CoreSimulator.SimDevice.${udid}`, 'disabled.plist'),
    'utf8',
  );

beforeEach(() => {
  launchdFiles.folder = mkdtempSync(join(tmpdir(), 'appdyno-launchd-'));
});
afterEach(() => {
  launchdFiles.folder = '/private/var/tmp';
  vi.unstubAllEnvs();
});

describe('appdyno simulator lean', () => {
  it('turns the list off on a simulator named by its name, says which by what they serve, and --undo turns them on', async () => {
    const lean = await run(['lean', 'Mine']);
    expect(lean.code).toBe(0);
    expect(lean.out[0]).toBe('Mine (iOS 27.2): 79 jobs turned off, as it boots next:');
    expect(lean.out).toContain(
      '  widgets and wallpaper: com.apple.chronod, com.apple.liveactivitiesd, com.apple.PosterBoard',
    );
    expect(store(MINE)).toContain('<key>com.apple.chronod</key>\n\t<true/>');
    expect((await run(['lean', MINE.toLowerCase()])).out).toEqual([
      'Mine (iOS 27.2): all of the list is off already, so nothing changed',
    ]);
    const undo = await run(['lean', 'Mine', '--undo']);
    expect(undo.out[0]).toBe('Mine (iOS 27.2): 79 jobs turned on again, as it boots next:');
    expect(store(MINE)).not.toContain('<true/>');
  });

  it('leaves on what --keep names, turning it on again where it was off, and refuses a name it does not know', async () => {
    const lean = await run(['lean', 'Mine', '--keep', 'siri,widgets']);
    expect(lean.out[0]).toBe('Mine (iOS 27.2): 67 jobs turned off, as it boots next:');
    expect(lean.out.join('\n')).not.toMatch(/widgets and wallpaper|Siri and speech/);
    const other = await run(['lean', 'Mine', '--keep', 'widgets,maps']);
    expect(other.out).toEqual([
      'Mine (iOS 27.2): 9 jobs turned off, as it boots next:',
      expect.stringMatching(/^ {2}Siri and speech: /) as unknown,
      'Mine (iOS 27.2): 5 jobs turned on again, as it boots next:',
      expect.stringMatching(/^ {2}maps: /) as unknown,
    ]);
    expect((await run(['lean', 'Mine', '--keep', 'widgets,maps'])).out).toEqual([
      'Mine (iOS 27.2): each feature is as asked already, so nothing changed',
    ]);
    await expect(run(['lean', 'Mine', '--keep', 'sound'])).rejects.toThrow('no feature sound');
    expect((await run(['lean', 'Mine', '--keep', 'siri', '--undo'])).code).toBe(2);
  });

  it("says what an earlier appdyno's list had off and this one keeps on, turned on again", async () => {
    await run(['lean', 'Mine']);
    const file = join(
      launchdFiles.folder,
      `com.apple.CoreSimulator.SimDevice.${MINE}`,
      'disabled.plist',
    );
    writeFileSync(
      file,
      store(MINE).replace('<dict>', '<dict>\n\t<key>com.apple.gamed</key>\n\t<true/>'),
    );
    const { out } = await run(['lean', 'Mine']);
    expect(out).toEqual([
      'Mine (iOS 27.2): 1 job an earlier appdyno turned off turned on again, as it boots next: com.apple.gamed',
    ]);
    expect(store(MINE)).toContain('<key>com.apple.gamed</key>\n\t<false/>');
  });

  it("asks a booted one's own launchctl, and says it takes hold once it boots again", async () => {
    const { out, said } = await run(['lean', MINE], 'Booted');
    expect(out[0]).toBe(
      'Mine (iOS 27.2): 79 jobs turned off, once it is shut down and booted again, as a running one keeps its services:',
    );
    expect(said).toContain(`spawn ${MINE} launchctl disable system/com.apple.chronod`);
  });

  it('changes nothing where the name is shared, the runtime has no list, or the words are wrong', async () => {
    await expect(run(['lean', 'Twin'])).rejects.toThrow(`2 simulators are named Twin: ${TWIN}`);
    const old = await run(['lean', 'Old']);
    expect(old).toMatchObject({
      code: 1,
      err: ['Old (iOS 26.5): iOS 26.5 has no lean list here, so nothing changed'],
    });
    expect((await run(['fat', 'Mine'])).code).toBe(2);
    expect((await run(['lean'])).code).toBe(2);
  });
});

describe('appdyno simulator features', () => {
  it('lists what a lean one has off, by the names --keep takes, with no simulator named', async () => {
    const { out, said } = await run(['features']);
    expect(out).toHaveLength(LEAN_IDS.simulator.length);
    expect(out[0]).toMatch(
      /^ {2}siri +Siri and speech\. When off, .+; what it saves was not measured by itself$/,
    );
    expect(out.find((l) => l.startsWith('  widgets'))).toMatch(/; saves memory: about 1\.9 GB/);
    expect(said).toEqual([]);
    const json = JSON.parse((await run(['features', '--json'])).out.join('')) as {
      features: { id: string }[];
    };
    expect(json.features.map((f) => f.id)).toEqual([...LEAN_IDS.simulator]);
  });

  it('says how each stands on the one named, and turns on and off those asked alone', async () => {
    await run(['lean', 'Mine']);
    const { out } = await run(['features', 'Mine', '--on', 'siri,maps', '--off', 'health']);
    expect(out[0]).toBe('Mine (iOS 27.2), shut down:');
    const stand = (lines: string[]): Record<string, string> =>
      Object.fromEntries(
        lines.slice(1).map((l) => {
          const [id = '', state = ''] = l.trim().split(/\s+/);
          return [id, state] as const;
        }),
      );
    const off = Object.fromEntries(LEAN_IDS.simulator.map((id) => [id, 'off']));
    expect(stand(out)).toEqual({ ...off, siri: 'on', maps: 'on' });
    const json = JSON.parse((await run(['features', 'Mine', '--json'])).out.join('')) as {
      id: string;
      running: boolean;
      features: { id: string; state: string }[];
    };
    expect(json).toMatchObject({ id: MINE, name: 'Mine', system: 'iOS 27.2', running: false });
    expect(json.features.filter((f) => f.state === 'on').map((f) => f.id)).toEqual([
      'siri',
      'maps',
    ]);
  });

  it('says of a booted one what waits for its next boot', async () => {
    // its launchd lists none of the jobs, as one that booted lean
    const { out, said } = await run(['features', 'Mine', '--on', 'maps'], 'Booted');
    expect(out[0]).toBe('Mine (iOS 27.2), running:');
    expect(out.find((l) => l.startsWith('  maps'))).toMatch(/^ {2}maps +on from its next boot /);
    expect(said).toContain(`spawn ${MINE} launchctl list`);
  });

  it('says so where the runtime has no list, and changes nothing with no simulator named', async () => {
    expect(await run(['features', 'Old'])).toMatchObject({
      code: 1,
      err: ['Old: iOS 26.5 has no lean list here, so nothing of it can be off'],
    });
    expect((await run(['features', '--off', 'maps'])).code).toBe(2);
  });
});

describe('--full', () => {
  it('is taken from manage-simulator alone, as the variable a simulator is made by', () => {
    vi.stubEnv('APPDYNO_FULL_SIMULATORS', '');
    const rest = ['--action', 'create', '--full'];
    takeFull('use-device', rest);
    expect(rest).toHaveLength(3);
    takeFull('manage-simulator', rest);
    expect(rest).toEqual(['--action', 'create']);
    expect(process.env.APPDYNO_FULL_SIMULATORS).toBe('1');
    // what stays on goes the same way
    vi.stubEnv('APPDYNO_KEEP_FEATURES', '');
    const kept = ['create', '--keep', 'siri,widgets', '--name', 'iPhone 17 Pro'];
    takeFull('manage-simulator', kept);
    expect(kept).toEqual(['create', '--name', 'iPhone 17 Pro']);
    expect(process.env.APPDYNO_KEEP_FEATURES).toBe('siri,widgets');
    takeFull('manage-simulator', ['create', '--name', 'android-36', '--keep', 'sound']);
    expect(process.env.APPDYNO_KEEP_FEATURES).toBe('sound');
    // one of another kind, one with no names, and one beside --full are refused, and none is made
    for (const [words, why] of [
      [['--name', 'android', '--keep', 'siri'], 'an emulator has no feature siri'],
      [['--name', 'iPhone 17 Pro', '--keep', 'sound'], 'a simulator has no feature sound'],
      [['--keep', '--name', 'android'], '--keep needs the features'],
      [['--name', 'android', '--keep'], '--keep needs the features'],
      [['--name', 'android', '--keep', 'sound', '--full'], '--full keeps every feature on'],
    ] as const)
      expect(() => takeFull('manage-simulator', ['create', ...words]), why).toThrow(why);
  });
});
