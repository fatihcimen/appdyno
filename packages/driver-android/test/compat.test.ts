import { describe, expect, it } from 'vitest';
import { AndroidCompat, KILLS, overridesOf } from '../src/compat.js';

const APP = 'dev.appdyno.fixture';

/**
 * `dumpsys platform_compat` and `am compat` as an emulator with API 37 printed them, with the overrides it holds; `user`:
 * as a Xiaomi with Android 16, a user build, answered for the fixture's release build, which is not debuggable.
 */
function device(held: Record<string, boolean>, user = false) {
  const sent: string[] = [];
  const line = (id: number, name: string, gate: string) => {
    const over = held[name];
    const o =
      over === undefined
        ? ''
        : `; packageOverrides={${APP}=${String(over)}}; rawOverrides={${APP}=${String(over)}}`;
    return `ChangeId(${id}; name=${name}; ${gate}${o})`;
  };
  const one = (c: string) => {
    sent.push(c);
    if (c === `pm path ${APP}`) return `package:/data/app/${APP}/base.apk\n`;
    if (c === 'dumpsys platform_compat')
      return [
        line(357141415, 'UNIVERSAL_RESIZABLE_BY_DEFAULT', 'enableSinceTargetSdk=36; overridable'),
        line(377864165, 'DISABLE_OPT_OUT_EDGE_TO_EDGE', 'enableSinceTargetSdk=36'),
        'ChangeId(263259275; name=OVERRIDE_ENABLE_COMPAT_FAKE_FOCUS; disabled; packageOverrides={com.other=true})',
      ].join('\n');
    const m = /^am compat (enable|disable|reset) (\w+) (\S+)$/.exec(c);
    if (!m) return '';
    const [, verb = '', name = ''] = m;
    // a change marked overridable is taken there all the same
    if (user && name !== 'UNIVERSAL_RESIZABLE_BY_DEFAULT')
      return 'Cannot override a change on a non-debuggable app and user build.\n';
    if (verb === 'reset') Reflect.deleteProperty(held, name);
    else held[name] = verb === 'enable';
    return `${verb === 'reset' ? 'Reset' : verb === 'enable' ? 'Enabled' : 'Disabled'} change for ${APP}.\n`;
  };
  const sh = (command: string) => Promise.resolve(command.split('; ').map(one).join(''));
  return { compat: new AndroidCompat(sh), held, sent };
}

describe("an Android app's target behaviours", () => {
  it("reads the app's own overrides of the set, and no other app's or change's", () => {
    const dump = `ChangeId(357141415; name=UNIVERSAL_RESIZABLE_BY_DEFAULT; enableSinceTargetSdk=36; packageOverrides={com.a=true, ${APP}=false}; overridable)\nChangeId(1; name=OVERRIDE_X; disabled; packageOverrides={${APP}=true})`;
    expect([...overridesOf(dump, APP)]).toEqual([['UNIVERSAL_RESIZABLE_BY_DEFAULT', 'off']]);
    expect([...overridesOf(dump, 'com.a')]).toEqual([['UNIVERSAL_RESIZABLE_BY_DEFAULT', 'on']]);
  });

  it('holds what is asked, changes only what differs, and puts back the overrides a person had', async () => {
    const { compat, held, sent } = device({ DISABLE_OPT_OUT_EDGE_TO_EDGE: true });
    const was = await compat.get(APP);
    expect(was).toBe('DISABLE_OPT_OUT_EDGE_TO_EDGE on');
    expect(
      await compat.set('UNIVERSAL_RESIZABLE_BY_DEFAULT off, DISABLE_OPT_OUT_EDGE_TO_EDGE on', APP),
    ).toBe(KILLS);
    expect(sent.filter((c) => c.startsWith('am compat'))).toEqual([
      `am compat disable UNIVERSAL_RESIZABLE_BY_DEFAULT ${APP}`,
    ]);
    expect(await compat.get(APP)).toBe(
      'UNIVERSAL_RESIZABLE_BY_DEFAULT off, DISABLE_OPT_OUT_EDGE_TO_EDGE on',
    );
    await compat.set(was, APP);
    expect(held).toEqual({ DISABLE_OPT_OUT_EDGE_TO_EDGE: true });
    await compat.set('none', APP);
    expect(await compat.get(APP)).toBe('none');
  });

  it('refuses a change that needs a reboot, one outside the set, an app not there, and what the system refuses', async () => {
    const { compat } = device({});
    await expect(compat.set('RESTRICT_LOCAL_NETWORK on', APP)).rejects.toThrow(
      /takes effect only after the device restarts/,
    );
    await expect(compat.set('OVERRIDE_X on', APP)).rejects.toThrow(
      /compat: each of UNIVERSAL_RESIZABLE_BY_DEFAULT/,
    );
    await expect(compat.set('UNIVERSAL_RESIZABLE_BY_DEFAULT maybe', APP)).rejects.toThrow(
      /with on or off/,
    );
    const missing = new AndroidCompat(() => Promise.resolve(''));
    await expect(missing.set('none', 'com.none')).rejects.toThrow('com.none is not installed');
    const user = device({}, true);
    expect(await user.compat.set('UNIVERSAL_RESIZABLE_BY_DEFAULT off', APP)).toBe(KILLS);
    await expect(user.compat.set('DISABLE_OPT_OUT_EDGE_TO_EDGE off', APP)).rejects.toThrow(
      'the system refused it: Cannot override a change on a non-debuggable app and user build.',
    );
  });
});
