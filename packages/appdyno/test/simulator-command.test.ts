import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    expect(lean.out[0]).toBe('Mine (iOS 27.2): 80 jobs turned off, as it boots next:');
    expect(lean.out).toContain(
      '  widgets and wallpaper: com.apple.chronod, com.apple.liveactivitiesd, com.apple.PosterBoard',
    );
    expect(store(MINE)).toContain('<key>com.apple.chronod</key>\n\t<true/>');
    expect((await run(['lean', MINE.toLowerCase()])).out).toEqual([
      'Mine (iOS 27.2): all of the list is off already, so nothing changed',
    ]);
    const undo = await run(['lean', 'Mine', '--undo']);
    expect(undo.out[0]).toBe('Mine (iOS 27.2): 80 jobs turned on again, as it boots next:');
    expect(store(MINE)).not.toContain('<true/>');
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
      'Mine (iOS 27.2): 80 jobs turned off, once it is shut down and booted again, as a running one keeps its services:',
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

describe('--full', () => {
  it('is taken from manage-simulator alone, as the variable a simulator is made by', () => {
    vi.stubEnv('APPDYNO_FULL_SIMULATORS', '');
    const rest = ['--action', 'create', '--full'];
    takeFull('use-device', rest);
    expect(rest).toHaveLength(3);
    takeFull('manage-simulator', rest);
    expect(rest).toEqual(['--action', 'create']);
    expect(process.env.APPDYNO_FULL_SIMULATORS).toBe('1');
  });
});
