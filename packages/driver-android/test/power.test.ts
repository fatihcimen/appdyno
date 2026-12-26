import { describe, expect, it } from 'vitest';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { AndroidPower, DOZE_ON, ON_BATTERY_SAID } from '../src/power.js';

const APP = 'dev.app';

/**
 * A device as an emulator with API 37 answered each command, its state kept: deep Doze forced or not, the charger, Battery
 * Saver's two settings, the app's bucket and its background op. What it was sent is kept in turn.
 */
function device(guard = 'Enabled: no-auto-reset', lag = 0) {
  const s = {
    deep: 'ACTIVE',
    force: 'false',
    plugged: true,
    /** What the power service reads, `lag` reads of it after an unplug. */
    powered: true,
    reads: 0,
    lowPower: '0',
    sticky: 'null',
    bucket: '10',
    op: '',
  };
  const sent: string[] = [];
  const one = (c: string): string => {
    sent.push(c);
    if (c === 'dumpsys deviceidle get deep') return `${s.deep}\n`;
    if (c === 'dumpsys deviceidle get force') return `${s.force}\n`;
    if (c === 'dumpsys deviceidle force-idle deep') {
      [s.deep, s.force] = ['IDLE', 'true'];
      return 'Now forced in to deep idle mode\n';
    }
    if (c === 'dumpsys deviceidle unforce') {
      [s.deep, s.force] = ['ACTIVE', 'false'];
      return 'Light state: ACTIVE, deep state: ACTIVE\n';
    }
    if (c === 'dumpsys batterystats enable no-auto-reset') return `${guard}\n`;
    if (c === 'dumpsys battery unplug') {
      [s.plugged, s.reads] = [false, 0];
      return '';
    }
    if (c === 'dumpsys power | grep mIsPowered') {
      if (!s.plugged && s.reads++ >= lag) s.powered = false;
      return `    mIsPowered=${String(s.powered)}\n`;
    }
    if (c === 'settings get global low_power') return `${s.lowPower}\n`;
    if (c === 'settings get global low_power_sticky') return `${s.sticky}\n`;
    // on a charger, as the power service reads it, the system leaves Battery Saver off, as an emulator did
    if (c === 'cmd power set-mode 1' && !s.powered) [s.lowPower, s.sticky] = ['1', '1'];
    if (c === 'cmd power set-mode 0') [s.lowPower, s.sticky] = ['0', s.plugged ? s.sticky : '0'];
    if (c === 'settings delete global low_power_sticky') s.sticky = 'null';
    if (c === 'settings put global low_power_sticky 0') s.sticky = '0';
    if (c === `am get-standby-bucket ${APP}`) return `${s.bucket}\n`;
    const bucket = new RegExp(`^am set-standby-bucket ${APP} (\\w+)$`).exec(c)?.[1];
    if (bucket)
      s.bucket = { active: '10', rare: '40', restricted: '45', never: '50' }[bucket] ?? s.bucket;
    if (c === `cmd appops get ${APP} RUN_ANY_IN_BACKGROUND`)
      return s.op ? `RUN_ANY_IN_BACKGROUND: ${s.op}\n` : 'No operations.\nDefault mode: allow\n';
    const op = new RegExp(`^cmd appops set ${APP} RUN_ANY_IN_BACKGROUND (\\w+)$`).exec(c)?.[1];
    if (op) s.op = op;
    return '';
  };
  const sh = (command: string) =>
    Promise.resolve(
      command
        .split('; ')
        .map((c) => one(c))
        .join(''),
    );
  return { power: new AndroidPower(sh), s, sent };
}

describe("Android's power states", () => {
  it('unplugs only with the battery count kept, and refuses a build that would reset it', async () => {
    const { power, s, sent } = device();
    await power.unplug();
    expect(sent).toEqual([
      'dumpsys batterystats enable no-auto-reset',
      'dumpsys battery unplug',
      'dumpsys power | grep mIsPowered',
    ]);
    expect(s.plugged).toBe(false);
    const old = device('unknown option');
    await expect(old.power.unplug()).rejects.toThrow(/never told it runs on battery/);
    expect(old.s.plugged).toBe(true);
  });

  it(
    'turns Battery Saver on where the power service takes the unplug some reads later, as a busy device did',
    fakeTimed(async () => {
      const { power, s } = device('Enabled: no-auto-reset', 3);
      await power.unplug();
      expect(s.powered).toBe(false);
      await power.setSaver('on');
      expect(await power.saver()).toBe('on');
    }),
  );

  it('forces deep Doze, reads it with the state of the moment, and lets it go', async () => {
    const { power, sent } = device();
    expect(await power.doze()).toBe('off (now ACTIVE)');
    expect(await power.setDoze('on')).toBe(DOZE_ON);
    // the charger is the caller's, once its record is written down
    expect(sent).not.toContain('dumpsys battery unplug');
    expect(await power.doze()).toBe('on (now IDLE)');
    // put back as it was read, its moment after it
    await power.setDoze('off (now ACTIVE)');
    expect(await power.doze()).toBe('off (now ACTIVE)');
    await expect(power.setDoze('deep')).rejects.toThrow('doze: on or off, not deep');
  });

  it('turns Battery Saver on unplugged, and back to never set, with no sticky value left', async () => {
    const { power, s } = device();
    expect(await power.saver()).toBe('default (now off)');
    // on a charger the system leaves it off
    await power.setSaver('on');
    expect(await power.saver()).toBe('default (now off)');
    await power.unplug();
    expect(await power.setSaver('on')).toBe(ON_BATTERY_SAID);
    expect(await power.saver()).toBe('on');
    await power.setSaver('default (now off)');
    expect([s.lowPower, s.sticky]).toEqual(['0', 'null']);
    // a sticky value a person left is put back as off, which the next unplug keeps off
    await power.setSaver('on');
    await power.setSaver('off');
    expect([await power.saver(), s.sticky]).toEqual(['off', '0']);
  });

  it("sets the app's bucket by its name, a never-opened app's too, and refuses an exempted one", async () => {
    const { power, s } = device();
    expect(await power.bucket(APP)).toBe('active');
    expect(await power.setBucket('rare', APP)).toBe(ON_BATTERY_SAID);
    expect(await power.bucket(APP)).toBe('rare');
    await power.setBucket('never', APP);
    expect(await power.bucket(APP)).toBe('never');
    await expect(power.setBucket('exempted', APP)).rejects.toThrow(/standby_bucket: active, /);
    s.bucket = '5';
    await expect(power.setBucket('rare', APP)).rejects.toThrow(
      'dev.app is exempted: the system keeps it out of buckets',
    );
  });

  it('restricts the app in the background and puts back the default it never had set', async () => {
    const { power, s } = device();
    expect(await power.background(APP)).toBe('default (now allowed)');
    await power.setBackground('restricted', APP);
    expect([s.op, await power.background(APP)]).toEqual(['ignore', 'restricted']);
    await power.setBackground('default (now allowed)', APP);
    // the op set back to default reads so, as a never-set one reads no operations
    expect([s.op, await power.background(APP)]).toEqual(['default', 'default (now allowed)']);
    await expect(power.setBackground('off', APP)).rejects.toThrow(/background: restricted, /);
  });
});
