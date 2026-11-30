import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeSecretTool } from '@appdyno/testing/fake-secrets.js';
import { passcodeTool } from '@appdyno/ops';
import { Devicectl } from './workspace.js';
import { IPHONE_FIXTURE, opsOn, runnerPhones, type Answer, type Call } from './helpers.js';
import { takeAgentsLost } from './one-agent.js';

/**
 * What only an iPhone's Settings app holds, set there by the runner as a person sets it, on our own iPhone by its own
 * gate, on a day with its owner: the run is given the phone as APPDYNO_SETTINGS_IPHONE and the fixture as the iPhone
 * suites take it. A phone with a passcode is given it as APPDYNO_PASSCODE_PIN, saved in a store in memory for the
 * restart a language change makes; one with none needs nothing. No sweep runs it. Each condition is read, set to
 * another value, read back, put back by `restore` and read again as it was; the phone's whole language goes to English
 * first, or from English to Turkish, in another region, every language it had kept on its list, and back, the fixture in
 * front after each. Each runs alone by `-t`, the language last, so that a put back is seen before the next change.
 */
const IPHONE = process.env.APPDYNO_SETTINGS_IPHONE ?? '';
const PASSCODE = process.env.APPDYNO_PASSCODE_PIN ?? '';
const APP = 'dev.appdyno.fixture';

describe.runIf(IPHONE && IPHONE_FIXTURE)("an iPhone's Settings app, driven by the runner", () => {
  let call: Call;
  let ops: ReturnType<typeof opsOn>;
  const read = async (name: string, app?: string) => {
    const r = await call('set_device', { name, ...(app !== undefined && { app }) });
    expect(r.error, r.text).toBe(false);
    return r;
  };
  const value = (r: Answer) => String((r.data as { value?: string }).value);
  const reads = (r: Answer, name: string) =>
    (r.data as { reads?: Record<string, string> }).reads?.[name];
  const front = async () => (await ops.ctx.session()).device.foreground();

  beforeAll(async () => {
    if (PASSCODE)
      passcodeTool(fakeSecretTool(), mkdtempSync(join(tmpdir(), 'appdyno-settings-pc-')));
    await new Devicectl(IPHONE).install(IPHONE_FIXTURE);
    ops = opsOn(runnerPhones(), IPHONE, APP);
    call = ops.call;
    await call('launch_app', { app: APP });
    if (PASSCODE) await call('set_device', { name: 'passcode', value: PASSCODE });
  }, 300_000);

  afterAll(async () => {
    // what a failed case left goes back too
    await call('set_device', { name: 'restore' }).catch(() => undefined);
    if (PASSCODE) {
      await call('set_device', { name: 'passcode', value: '' }).catch(() => undefined);
      passcodeTool(() => Promise.reject(new Error('no store outside a test')));
    }
    await call('manage_app', { action: 'uninstall', app: APP }).catch(() => undefined);
    ops.ctx.close();
  }, 600_000);

  it.each(['web_inspector', 'assistive_touch'])(
    'reads %s, turns it the other way, reads it back, and puts back what it read',
    async (name) => {
      const was = value(await read(name));
      expect(['on', 'off']).toContain(was);
      const other = was === 'on' ? 'off' : 'on';
      const set = await call('set_device', { name, value: other });
      expect(set.error, set.text).toBe(false);
      expect(reads(set, name), set.text).toBe(other);
      expect(await front()).toBe(APP);
      const back = await call('set_device', { name: 'restore' });
      expect(back.text).toContain(`restored ${name}: ${was}`);
      expect(value(await read(name))).toBe(was);
    },
    300_000,
  );

  it('reads Auto-Lock and the times its menu lists, sets another, and puts it back', async () => {
    const r = await read('auto_lock');
    const was = value(r);
    const times = /; of (.*)$/.exec(r.text)?.[1]?.split(', ') ?? [];
    expect(times).toContain(was);
    const other = times.find((t) => t !== was) ?? 'never';
    const set = await call('set_device', { name: 'auto_lock', value: other });
    expect(reads(set, 'auto_lock'), set.text).toBe(other);
    expect((await call('set_device', { name: 'restore' })).text).toContain(
      `restored auto_lock: ${was}`,
    );
    expect(value(await read('auto_lock'))).toBe(was);
  }, 300_000);

  it("sets the whole phone's language and region through its restart, and puts them back as they were", async () => {
    const was = value(await read('locale', ''));
    expect(was).toMatch(/^[\w-]+( \(languages .+\))?$/);
    // English first, or Turkish where English is, and another region: every language the phone had stays on its list
    const [first, region] = was.startsWith('en') ? ['tr', 'TR'] : ['en', 'US'];
    const listed = /\(languages (.*)\)$/.exec(was)?.[1]?.split(', ') ?? [was.replace('_', '-')];
    const bases = listed.map((id) => id.replace(/-([A-Z]{2}|\d{3})$/, ''));
    const ids = [first, ...bases.filter((b) => b !== first)].map((b) => `${b}-${region}`);
    const other = `${first}_${region} (languages ${ids.join(', ')})`;
    const set = await call('set_device', { name: 'locale', value: other, app: '' });
    expect(set.error, set.text).toBe(false);
    expect(reads(set, 'locale')).toBe(other);
    expect(await front()).toBe(APP);
    const back = await call('set_device', { name: 'restore' });
    expect(back.text, back.text).toContain(`restored locale: ${was}`);
    expect(value(await read('locale', ''))).toBe(was);
    expect(await front()).toBe(APP);
    // each change restarted the phone's home screen and Settings, and the runner with them
    takeAgentsLost();
  }, 900_000);
});
