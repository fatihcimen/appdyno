import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Devicectl } from '../src/devicectl.js';
import { PhoneApps } from '../src/phone-manage.js';

const PHONE = '00008110-0011223344556677';
const APP = 'dev.appdyno.fixture';

/** A phone whose app has `looks` as its processes, a look at a time and the last from then on. */
function phone(
  looks: (number[] | Error)[],
  terminate: () => Promise<unknown> = () => Promise.resolve({}),
) {
  const left = [...looks];
  const asked: string[][] = [];
  const ctl = Object.assign(new Devicectl(PHONE), {
    // a look takes its time, as the tool's own does
    pids: async () => {
      await new Promise((r) => setTimeout(r, 250));
      const look = left.length > 1 ? left.shift() : left[0];
      if (look instanceof Error) throw look;
      return look ?? [];
    },
    json: (args: string[]) => {
      asked.push(args);
      return terminate();
    },
  });
  return { ctl, asked };
}

/** What a stop was refused with, once the time it may take has passed. */
async function told(stop: Promise<unknown>) {
  const said = stop.then(
    () => undefined,
    (e: unknown) => (e as Error).message,
  );
  await vi.advanceTimersByTimeAsync(10_000);
  return said;
}

describe("an iPhone app's stop", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('returns once the app is gone, and asks nothing of one that does not run', async () => {
    const runs = phone([[77], [77], []]);
    expect(await told(runs.ctl.terminate(APP))).toBeUndefined();
    expect(runs.asked).toHaveLength(1);
    const idle = phone([[]]);
    expect(await told(idle.ctl.terminate(APP))).toBeUndefined();
    expect(idle.asked).toEqual([]);
  });

  it('has its log let go before the app is told to stop: a followed app that ended left the phone its log service stuck', async () => {
    const order: string[] = [];
    const runs = phone([[77], []], () => Promise.resolve(order.push('told to stop')));
    runs.ctl.ending = (app) => void order.push(`let go of ${app}`);
    await told(runs.ctl.terminate(APP));
    expect(order).toEqual([`let go of ${APP}`, 'told to stop']);
  });

  it('has its log let go before each other way it is ended, too', async () => {
    vi.useRealTimers();
    const order: string[] = [];
    const ctl = Object.assign(new Devicectl(PHONE), {
      pid: () => Promise.resolve(77),
      json: (args: string[]) => {
        order.push(args.slice(1, 3).join(' '));
        return Promise.resolve({});
      },
      ending: (app: string) => void order.push(`let go of ${app}`),
    });
    const apps = new PhoneApps(ctl);
    await apps.launchWith(APP, {});
    await apps.uninstall(APP);
    expect(order).toEqual([
      `let go of ${APP}`,
      'process launch',
      `let go of ${APP}`,
      'uninstall app',
    ]);
  });

  it('is done where the tool failed and the app is gone all the same', async () => {
    const gone = phone([[77], []], () => Promise.reject(new Error('no such process')));
    expect(await told(gone.ctl.terminate(APP))).toBeUndefined();
  });

  it('is refused, with why, where the app still runs: its data was replaced under it', async () => {
    const locked = phone([[77]], () => Promise.reject(new Error('the phone is locked')));
    expect(await told(locked.ctl.terminate(APP))).toBe(`${APP} still runs: the phone is locked`);
    expect(await told(phone([[77]]).ctl.terminate(APP))).toBe(
      `${APP} still runs 5 s after it was told to stop`,
    );
  });

  it('takes no failed look for the app being gone', async () => {
    const back = phone([[77], new Error('no answer'), [77]]);
    expect(await told(back.ctl.terminate(APP))).toContain('still runs');
    const never = phone([[77], new Error('no answer')]);
    expect(await told(never.ctl.terminate(APP))).toContain('no answer');
  });
});
