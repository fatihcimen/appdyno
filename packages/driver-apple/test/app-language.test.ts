import { describe, expect, it } from 'vitest';
import type { AppManager } from '@appdyno/core';
import { Devicectl } from '../src/devicectl.js';
import { appLanguage, launchLanguage } from '../src/manage.js';
import { PhoneApps, PhoneSettings } from '../src/phone-manage.js';
import { Simctl } from '../src/simctl.js';
import { SimulatorApps } from '../src/simulator-manage.js';
import { SimulatorSettings } from '../src/sim-settings.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
const PHONE = '00008110-000000000000001E';
const APP = 'dev.appdyno.fixture';

/** A simulator where `running` apps run, and what it was asked. */
const simulator = (running: string[] = []) => {
  const asked: string[][] = [];
  // its own launch that starts afresh, with what it is held with, as a real one does
  const simctl = Object.assign(new Simctl({}), {
    exec: (args: string[]) => Promise.resolve((asked.push(args), '')),
    pid: (_: string, app: string) => Promise.resolve(running.includes(app) ? 42 : 0),
    terminate: (_: string, app: string) => {
      asked.push(['terminate', app]);
      return Promise.resolve();
    },
    launch: (_: string, app: string) => {
      asked.push(['launch', app]);
      return Promise.resolve('');
    },
  });
  return {
    settings: new SimulatorSettings(simctl, SIM),
    apps: new SimulatorApps(simctl, SIM),
    asked,
  };
};

describe("an app's language", () => {
  it("of one launch is that launch's alone on a simulator and an iPhone: launch_app holds none", async () => {
    // where a launch's language stays, launch_app holds it as `locale` does: on iOS the next plain launch was in it
    const stays = (apps: AppManager) => apps.languageStays;
    expect(stays(new PhoneApps(new Devicectl(PHONE)))).toBeUndefined();
    const { apps, asked } = simulator();
    expect(stays(apps)).toBeUndefined();
    await apps.launchWith(APP, { language: 'tr' });
    await apps.launchWith(APP, {});
    expect(asked.map((a) => a.slice(3).join(' '))).toEqual([
      `${APP} -AppleLanguages (tr) -AppleLocale tr`,
      APP,
    ]);
  });

  it("starts in a pseudo-language by Android's name for it, in the arguments iOS reads for each", async () => {
    const { apps, asked } = simulator();
    await apps.launchWith(APP, { language: 'en-XA' });
    await apps.launchWith(APP, { language: 'ar-XB' });
    expect(asked.map((a) => a.slice(3).join(' '))).toEqual([
      `${APP} -NSDoubleLocalizedStrings YES`,
      `${APP} -AppleTextDirection YES -NSForceRightToLeftWritingDirection YES`,
    ]);
  });

  it('is held for its launches on a simulator, which says so, and the whole simulator is left alone', async () => {
    const { settings, asked } = simulator([APP]);
    expect(await settings.get('locale', APP)).toBe('');
    expect(await settings.set('locale', 'tr-TR', APP)).toBe(
      `${APP}'s launches by this tool, not the system's own text: app "" for the whole simulator`,
    );
    expect(await settings.get('locale', APP)).toBe('tr-TR');
    expect(launchLanguage(SIM, APP)).toEqual([
      '-AppleLanguages',
      '(tr-TR)',
      '-AppleLocale',
      'tr_TR',
    ]);
    expect(launchLanguage(SIM, APP, 'de')).toEqual([
      '-AppleLanguages',
      '(de)',
      '-AppleLocale',
      'de',
    ]);
    expect(launchLanguage(SIM, 'other.app')).toEqual([]);
    // it ran, so it started again in it
    expect(asked).toEqual([
      ['terminate', APP],
      ['launch', APP],
    ]);
    await settings.set('locale', '', APP);
    expect(appLanguage(SIM, APP)).toBe('');
  });

  it('says it holds when the app does not start again, and reads as held, so that restore lets it go', async () => {
    const asked: string[][] = [];
    const simctl = {
      exec: (args: string[]) => Promise.resolve((asked.push(args), '')),
      pid: () => Promise.resolve(42),
      terminate: () => {
        return Promise.reject(new Error('the phone went away'));
      },
      launch: () => Promise.resolve(undefined),
    } as unknown as Simctl;
    const settings = new SimulatorSettings(simctl, SIM);
    await expect(settings.set('locale', 'tr-TR', APP)).rejects.toThrow(
      `${APP} is held in tr-TR for this tool's launches, but did not start again: the phone went away`,
    );
    // what is held reads back, so it stays written down to be put back
    expect(await settings.get('locale', APP)).toBe('tr-TR');
    expect(launchLanguage(SIM, APP)).toContain('(tr-TR)');
    await settings.set('locale', '', APP).catch(() => undefined);
    expect(launchLanguage(SIM, APP)).toEqual([]);
  });

  it('with no app is the whole simulator, which says so', async () => {
    const { settings, asked } = simulator();
    expect(await settings.set('locale', 'tr-TR')).toBe(
      "the whole simulator, and an app already open takes it once it starts again: app for one app's launches",
    );
    expect(asked.map((a) => a.slice(1).join(' '))).toEqual([
      `${SIM} defaults write -g AppleLocale tr_TR`,
      `${SIM} defaults write -g AppleLanguages -array tr-TR`,
    ]);
    expect(launchLanguage(SIM, APP)).toEqual([]);
  });

  it('reads the whole simulator with its languages, and puts back each key as it was or was not', async () => {
    /** The simulator's global defaults, read and written as its `defaults` does: a list as an old-style plist. */
    const sim = (kept: Record<string, string | string[]>) => {
      const simctl = {
        exec: ([, , , verb, , key = '', ...rest]: string[]) => {
          const now = kept[key];
          if (verb === 'read') {
            if (now === undefined) return Promise.reject(new Error(`${key} does not exist`));
            return Promise.resolve(
              typeof now === 'string'
                ? `${now}\n`
                : `(\n${now.map((l) => `    ${/^\w+$/.test(l) ? l : `"${l}"`}`).join(',\n')}\n)\n`,
            );
          }
          if (verb === 'delete') {
            if (now === undefined) return Promise.reject(new Error(`${key} does not exist`));
            Reflect.deleteProperty(kept, key);
          } else kept[key] = rest[0] === '-array' ? rest.slice(1) : (rest[0] ?? '');
          return Promise.resolve('');
        },
      } as unknown as Simctl;
      return new SimulatorSettings(simctl, SIM);
    };
    for (const [was, reads] of [
      [
        { AppleLocale: 'en_US', AppleLanguages: ['en-US', 'tr-TR', 'de'] },
        'en_US (languages en-US, tr-TR, de)',
      ],
      [{ AppleLocale: 'en_GB', AppleLanguages: ['en-GB'] }, 'en_GB'],
      [{ AppleLocale: 'en_US' }, 'en_US (languages none)'],
      [{ AppleLanguages: ['en'] }, '(languages en)'],
      [{}, ''],
    ] as const) {
      const kept: Record<string, string | string[]> = structuredClone(was) as never;
      const settings = sim(kept);
      const before = await settings.get('locale');
      expect(before).toBe(reads);
      await settings.set('locale', 'tr-TR');
      expect(kept).toEqual({ AppleLocale: 'tr_TR', AppleLanguages: ['tr-TR'] });
      expect(await settings.get('locale')).toBe('tr_TR');
      await settings.set('locale', before);
      expect(kept, reads).toEqual(was);
      expect(await settings.get('locale')).toBe(before);
    }
    await expect(sim({}).set('locale', 'tr_TR (languages tr-TR, $(x))')).rejects.toThrow(
      'locale: a language is as tr-TR, not $(x)',
    );
  });

  it('goes on every launch of an iPhone, and the phone itself is not the tool’s to change', async () => {
    const said: string[][] = [];
    const ctl = new Devicectl(PHONE);
    ctl.json = (args: string[]) =>
      Promise.resolve((said.push(args), { result: { runningProcesses: [] } }));
    ctl.pids = () => Promise.resolve([]);
    const phone = new PhoneSettings(ctl);
    await phone.set('locale', 'pt-BR', APP);
    await ctl.launch(APP);
    expect(said.at(-1)?.slice(-6)).toEqual([
      APP,
      '--',
      '-AppleLanguages',
      '(pt-BR)',
      '-AppleLocale',
      'pt_BR',
    ]);
    await expect(phone.set('locale', 'tr-TR')).rejects.toThrow(
      "an iPhone's language is set on the phone",
    );
    await expect(phone.set('locale', 'tr TR; x', APP)).rejects.toThrow('a language such as tr-TR');
    await phone.set('locale', '', APP);
    await ctl.launch(APP);
    expect(said.at(-1)?.at(-1)).toBe(APP);
  });
});
