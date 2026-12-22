import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';
import { Adb, androidProvider, Simctl, simulatorProvider } from './workspace.js';
import { opsOn, SIM_FIXTURE, type Call } from './helpers.js';

/**
 * The accessibility settings sweep on the fixture's accessibility screen: each setting set, the screen checked under
 * it, and each put back as it was, read from the device itself; on the emulator APPDYNO_ANDROID_SERIAL names (a phone's
 * settings are a person's) and the simulator APPDYNO_IOS_UDID names.
 */
const APP = 'dev.appdyno.fixture';
const A11Y = 'appdyno-fixture://open/a11y';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const EMULATOR = ANDROID.startsWith('emulator-');
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';

type Sweep = {
  ran: { setting: string; value: string; outcome: string; why?: string }[];
  restored: string[];
  notRestored: string[];
};
type Finding = { rule: string; variant?: { setting: string; value: string }; criteria: string[] };
const sweepOf = (data: unknown) =>
  data as { sweep: Sweep; issues: Finding[]; tested: string[]; criteria?: { sc: string }[] };

/** What a setting reads before the sweep and after it, by the tool's own read, which is the device's. */
const reads = async (call: Call, names: string[]): Promise<Record<string, unknown>> => {
  const values = await Promise.all(
    names.map(async (n) => (await call('set_device', { name: n })).data.value),
  );
  return Object.fromEntries(names.map((n, i) => [n, values[i]]));
};

describe.skipIf(!EMULATOR)('the settings sweep on an emulator', () => {
  const t = opsOn(androidProvider(new Adb()), ANDROID, APP);
  const adb = (...words: string[]) =>
    execFileSync('adb', ['-s', ANDROID, 'shell', ...words], { encoding: 'utf8' }).trim();
  beforeAll(() => async () => {
    await t.call('set_device', { name: 'restore' });
    await t.ctx.end();
    t.ctx.close();
  });

  it('checks the screen under each setting and puts each back, the device reading as before', async () => {
    await t.call('launch_app', { app: APP, restart: true, read: 'none' });
    await t.call('open_link', { url: A11Y, read: 'none' });
    const names = ['text_size', 'dark_mode', 'bold_text', 'orientation'];
    const before = await reads(t.call, names);
    const fontScale = adb('settings', 'get', 'system', 'font_scale');
    const r = await t.call('check_screen', {
      check: 'accessibility',
      settings: ['text', 'dark', 'bold', 'landscape'],
    });
    expect(r.error, r.text).toBe(false);
    console.log(r.text);
    const { sweep, issues, tested } = sweepOf(r.data);
    expect(sweep.notRestored).toEqual([]);
    expect(sweep.ran.map((x) => x.setting)).toEqual(['text', 'dark', 'bold', 'landscape']);
    for (const x of sweep.ran)
      expect(['checked', 'not-set'], JSON.stringify(x)).toContain(x.outcome);
    expect(await reads(t.call, names)).toEqual(before);
    expect(adb('settings', 'get', 'system', 'font_scale')).toBe(fontScale);
    // `a11y_fixed` is 15 dp whatever the text size: its frame does not grow
    expect(issues.some((f) => f.rule === 'text-not-resized' && f.variant?.setting === 'text')).toBe(
      true,
    );
    // the cut text of the fixture is cut at the default already: a best practice, never a second finding at 200 %
    const cut = issues.filter((f) => f.rule === 'clipped-at-200');
    expect(cut.every((f) => f.variant?.setting === 'text')).toBe(true);
    if (sweep.ran[0]?.outcome === 'checked') expect(tested).toContain('1.4.4');
    expect(r.text).toMatch(/^settings: .*all put back$/m);
  }, 240_000);
});

describe.skipIf(!SIMULATOR)('the settings sweep on a simulator', () => {
  const t = opsOn(simulatorProvider(), SIMULATOR, APP);
  beforeAll(async () => {
    await new Simctl().install(SIMULATOR, SIM_FIXTURE);
    return async () => {
      await t.call('set_device', { name: 'restore' });
      await t.ctx.end();
      t.ctx.close();
    };
  }, 240_000);

  it('finds the fixed-size text at AX3, puts the text size and Larger Accessibility Sizes back, and the others', async () => {
    await t.call('launch_app', { app: APP, restart: true, read: 'none' });
    await t.call('open_link', { url: A11Y, read: 'none' });
    const names = ['text_size', 'dark_mode', 'increase_contrast', 'bold_text'];
    // Larger Accessibility Sizes is no set_device name: the sweep holds it beside an accessibility size, read here by the device
    const all = async () => ({
      ...(await reads(t.call, names)),
      larger_sizes: await (await t.ctx.session()).device.settings.get('larger_sizes'),
    });
    const before = await all();
    const r = await t.call('check_screen', {
      check: 'accessibility',
      settings: ['text', 'dark', 'contrast', 'bold'],
    });
    expect(r.error, r.text).toBe(false);
    console.log(r.text);
    const { sweep, issues } = sweepOf(r.data);
    expect(sweep.notRestored).toEqual([]);
    expect(sweep.ran[0]).toMatchObject({ setting: 'text', value: 'accessibility-extra-large' });
    expect(await all()).toEqual(before);
    // `a11y_fixed` is 15 pt whatever the size: its frame does not grow
    expect(issues.some((f) => f.rule === 'text-not-resized' && f.variant?.setting === 'text')).toBe(
      true,
    );
    // the dark screen is another picture: no finding that dark changed nothing
    expect(issues.some((f) => f.rule === 'dark-unchanged')).toBe(false);
  }, 300_000);

  it('goes back to portrait after landscape, the screen tall again', async () => {
    const r = await t.call('check_screen', { check: 'accessibility', settings: ['landscape'] });
    expect(r.error, r.text).toBe(false);
    expect(sweepOf(r.data).sweep).toMatchObject({ notRestored: [] });
    // the device's own turn, read apart from the sweep's word for it: portrait, or tall where it does not say which way
    const turn = await t.call('set_device', { name: 'orientation' });
    expect(turn.error ? turn.text : '').toBe('');
    expect(turn.text).toMatch(/^orientation: portrait/);
  }, 180_000);
});
