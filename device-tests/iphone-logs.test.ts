import { describe, beforeAll, expect, it, vi } from 'vitest';
import { sleep } from '@appdyno/core';
import { tokensIn } from '../packages/driver-apple/src/apns-push.js';
import { Devicectl, launched } from '../packages/driver-apple/src/devicectl.js';
import { PhoneApnsTarget } from '../packages/driver-apple/src/phone-apns.js';
import { PhoneLogs } from '../packages/driver-apple/src/phone-logs.js';
import { IPHONE, IPHONE_FIXTURE } from './helpers.js';

/**
 * Our own iPhone (APPDYNO_IPHONE_UDID), awake and open, with the fixture (APPDYNO_IPHONE_FIXTURE_APP): the fixture's log as
 * the phone's log relay gives it, with the app left running, and no runner. Lines go in by the fixture's own link, which
 * reaches the running app.
 */
const FIXTURE = 'dev.appdyno.fixture';
const MINUTES = Number(process.env.APPDYNO_IPHONE_LOG_MINUTES ?? 5);

describe.runIf(IPHONE)("an iPhone app's log, with the app left running", () => {
  const ctl = new Devicectl(IPHONE);
  const logs = new PhoneLogs(ctl);
  let pid = 0;
  const now = async () => Math.max(...(await ctl.pids(FIXTURE)));
  const link = async (text: string) =>
    launched(await ctl.launch(FIXTURE, `appdyno-fixture://log/${text}`))?.processIdentifier;
  /** The newest read until a line has the words, or the time is up. */
  const until = async (words: string, ms: number) => {
    const end = Date.now() + ms;
    for (;;) {
      const read = await logs.read({ app: FIXTURE, level: 'info', maxLines: 500 });
      const line = read.lines.find((l) => l.includes(words));
      if (line || Date.now() > end) return { line, read };
      await sleep(100);
    }
  };

  beforeAll(async () => {
    await ctl.install(IPHONE_FIXTURE);
    await ctl.terminate(FIXTURE);
    return async () => {
      logs.close();
      await ctl.terminate(FIXTURE);
    };
  }, 120_000);

  it('keeps the first line of an app a launch started, and a line by link within 2 s, in the same process', async () => {
    await logs.launch(FIXTURE);
    pid = await now();
    expect((await until('appdyno-fixture started', 2_000)).line).toBeDefined();
    const nonce = `i1-${Date.now()}`;
    expect(await link(nonce)).toBe(pid);
    const sent = Date.now();
    const { line, read } = await until(nonce, 2_000);
    expect(Date.now() - sent).toBeLessThan(2_000);
    expect(line).toMatch(/ Df \[dev\.appdyno\.fixture:link\] appdyno-fixture log i1-\d+$/);
    expect(read.source).toBe(`os_trace_relay pid ${pid}`);
  }, 60_000);

  it(`reads ${MINUTES} minutes of a line a second, none lost or twice, in order, the app never started again`, async () => {
    const run = `i1-run-${Date.now()}`;
    const count = MINUTES * 60;
    const pids = new Set<number | undefined>();
    for (let n = 1; n <= count; n++) {
      const next = Date.now() + 1_000;
      pids.add(await link(`${run}-${n}`));
      await sleep(Math.max(0, next - Date.now()));
    }
    await until(`${run}-${count}`, 2_000);
    const read = await logs.read({ app: FIXTURE, level: 'info', maxLines: 20_000 });
    const got = read.lines.flatMap((l) => {
      const n = new RegExp(`${run}-(\\d+)$`).exec(l)?.[1];
      return n ? [Number(n)] : [];
    });
    expect(got).toEqual(Array.from({ length: count }, (_, i) => i + 1));
    expect([...pids]).toEqual([pid]);
    // a line that says what was not seen has its words right after its time
    expect(read.lines.filter((l) => l.slice(24).startsWith('-- '))).toEqual([]);
  }, 1_200_000);

  it('gives a push its token from the log, with the app left running', async () => {
    // made up, as no fixture signed here can register for pushes, and no push is sent
    const token = 'ab'.repeat(32);
    expect(await link(`device-token-${token}`)).toBe(pid);
    expect((await until(token, 2_000)).line).toBeDefined();
    const follow = vi.fn();
    const target = new PhoneApnsTarget(ctl, new Map(), follow, logs);
    const read = await target.lines(FIXTURE, 'device');
    expect(read).not.toHaveProperty('relaunched');
    expect(tokensIn(read.lines)).toContainEqual({ token, kind: 'device' });
    expect(follow).not.toHaveBeenCalled();
    expect(await now()).toBe(pid);
  }, 60_000);

  it('relaunches for a token the log has not, and the log follows the new process, saying what it did not see', async () => {
    const target = new PhoneApnsTarget(ctl, new Map(), undefined, logs);
    const read = await target.lines(FIXTURE, 'voip');
    target.close();
    expect(read).toMatchObject({ relaunched: true });
    const again = await now();
    expect(again).not.toBe(pid);
    const { line, read: after } = await until(`process ${pid} is gone`, 2_000);
    expect(line).toContain(`process ${pid} is gone, and process ${again} is followed from`);
    expect(after.source).toBe(`os_trace_relay pid ${again}`);
  }, 120_000);
});
