import { inCall, must } from '@appdyno/core';
import { CLOUD_KEYS, FakeCloud } from '@appdyno/testing/fake-cloud.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CloudHttp } from '../src/http.js';
import type { CloudKeys } from '../src/service.js';
import { CloudSession } from '../src/session.js';
import { servicesAt } from './services.js';

let fake: FakeCloud;
beforeEach(async () => {
  fake = await FakeCloud.start();
});
afterEach(() => fake.stop());

const PIXEL = { platform: 'android', model: 'Google Pixel 9', version: '16.0' } as const;
const session = (
  name: 'browserstack' | 'testmu' = 'browserstack',
  o: { keys?: CloudKeys; idleMs?: number; madeMs?: number; startMs?: number } = {},
) => {
  const http = new CloudHttp(servicesAt(fake.url)[name], o.keys ?? CLOUD_KEYS);
  return new CloudSession(http, { id: `${name}:x-1`, ...PIXEL }, o.idleMs, o.madeMs, o.startMs);
};
const refused = async (p: Promise<unknown>) => {
  const e = (await p.then(
    () => new Error('nothing was refused'),
    (x: unknown) => x,
  )) as Error & { code?: string; hint?: string };
  expect(`${e.message} ${String(e.hint)}`).not.toContain(CLOUD_KEYS.key);
  return `${String(e.code)}: ${e.message}`;
};

describe.each(['browserstack', 'testmu'] as const)('a session of %s', (name) => {
  it('is asked for the device, the build and the limits, and says its page', async () => {
    const s = session(name);
    const up = await s.start('bs://app0');
    expect(up.app).toBe('com.example.shop');
    expect(up.page).toBe(
      name === 'browserstack'
        ? 'https://app-automate.browserstack.com/builds/b1/sessions/s1'
        : 'https://appautomation.lambdatest.com/build',
    );
    const { caps } = must(fake.open[0], 'the session');
    const options = (caps['bstack:options'] ?? caps['LT:Options']) as Record<string, unknown>;
    expect(options).toMatchObject({ idleTimeout: 300, appiumVersion: '3.9.0' });
    // what is typed is masked in the logs the service keeps
    expect(JSON.stringify(options)).toMatch(/[mM]askCommands":(\["setValues"\]|"setValues")/);
    expect(await s.send('GET', 'window/rect')).toMatchObject({ width: 1080 });
  });

  it('is still there after the minute without a command that Appium gives one', async () => {
    fake.second = 2;
    const s = session(name);
    await s.start('bs://app0');
    await new Promise((r) => setTimeout(r, 200));
    expect(await s.send('GET', 'orientation')).toBe('PORTRAIT');
  });

  it('is ended once, and refuses what comes after without a new one', async () => {
    const s = session(name);
    await s.start('bs://app0');
    expect(await s.end('was ended')).toBeUndefined();
    expect(fake.open).toEqual([]);
    expect(await refused(s.send('GET', 'source'))).toMatch(
      /^DEVICE_GONE: the session of .* was ended/,
    );
    expect(await s.end('was ended')).toBeUndefined();
    expect(fake.sessions.size).toBe(1);
  });

  it('says that every parallel session is in use, and asks for none', async () => {
    fake.trouble.running = 2;
    expect(await refused(session(name).start('bs://app0'))).toMatch(
      /^DEVICE_CLAIMED: .*all 2 parallel sessions of this account are in use/,
    );
    expect(fake.sessions.size).toBe(0);
  });

  it('says which variables hold a wrong key, and not the key', async () => {
    const keys = { user: 'someone_else', key: 'wrong' };
    const said = await refused(session(name, { keys }).start('bs://app0'));
    expect(said).toMatch(
      /^PERMISSION_REQUIRED: .*(BROWSERSTACK|LT)_USERNAME and (BROWSERSTACK|LT)_ACCESS_KEY/,
    );
    expect(said).not.toContain(keys.key);
  });
});

describe('a session that ends by itself', () => {
  it('is ended here after the idle limit, counted from the last request', async () => {
    // four pauses are over the limit together, and each a second under it, which a busy Mac may lose between two calls
    const s = session('browserstack', { idleMs: 1_500 });
    await s.start('bs://app0');
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 450));
      await s.send('GET', 'source');
    }
    expect(fake.open).toHaveLength(1);
    await expect.poll(() => fake.open.length, { timeout: 10_000 }).toBe(0);
    expect(fake.sessions.get('s1')?.ended).toBe('deleted');
    expect(await refused(s.send('GET', 'source'))).toContain('without a call');
  });

  it("is told by the service's own words where its limit or the device ended it", async () => {
    const s = session();
    await s.start('bs://app0');
    fake.end(must(fake.open[0], 'it'), 'idle');
    expect(await refused(s.send('GET', 'source'))).toMatch(
      /^DEVICE_GONE: .*ended by BrowserStack: \[BROWSERSTACK_IDLE_TIMEOUT\]/,
    );
    await s.start('bs://app0');
    const message = '[BROWSERSTACK_UI_STOPPED] The session was manually stopped from the dashboard';
    fake.trouble.command = { error: 'unknown error', message };
    expect(await refused(s.send('GET', 'source'))).toMatch(/^DEVICE_GONE: .*UI_STOPPED/);
    await s.start('bs://app0');
    fake.end(must(fake.open.at(-1), 'it'), 'lost');
    expect(await refused(s.send('GET', 'source'))).toContain('terminated or not started');
  });
});

it("is over by the hub's own words, and its end is then no failure", async () => {
  const s = session();
  await s.start('bs://app0');
  const words = 'Session not started or terminated';
  fake.trouble.command = { error: words, message: words };
  expect(await refused(s.send('GET', 'source'))).toMatch(/^DEVICE_GONE/);
  expect(await s.end('was let go')).toBeUndefined();

  // one that was over at the service before: what is asked of it to be sure is refused, and that is no failure either
  await s.start('bs://app0');
  fake.end(must(fake.open.at(-1), 'it'), 'lost');
  expect(await refused(s.send('GET', 'source'))).toMatch(/^DEVICE_GONE/);
  expect(await s.end('was let go')).toBeUndefined();
  expect(fake.requests.filter((r) => r.startsWith('DELETE'))).toHaveLength(2);
});

describe('a refusal while the session runs on', () => {
  it.each([
    ['unexpected alert open', 'Modal dialog present with text: Your session has timed out'],
    ['unknown error', 'Xcode was terminated because of a session of its own'],
    ['timeout', 'The session of the app was not started in 20000 ms'],
  ])('is its own, whatever it says of a session: %s, %s', async (error, message) => {
    const s = session();
    await s.start('bs://app0');
    fake.trouble.command = { error, message };
    expect(await refused(s.send('POST', 'actions'))).toMatch(/^\w+: the device refused: /);
    expect(await s.send('GET', 'orientation')).toBe('PORTRAIT');
    expect(fake.open).toHaveLength(1);
  });
});

it("is ended at the service where the phone's own server has lost its session", async () => {
  const s = session();
  await s.start('bs://app0');
  // the server on the phone says it in the same words as Appium before it, whose session runs on
  const message = 'A session is either terminated or not started';
  fake.trouble.command = { error: 'invalid session id', message };
  expect(await refused(s.send('GET', 'source'))).toMatch(/^DEVICE_GONE/);
  expect(await s.end('was let go')).toBeUndefined();
  expect(fake.open).toEqual([]);
});

describe('a session that does not start', () => {
  it.each([
    ['[BROWSERSTACK_INVALID_DEVICE] No such device', 'NOT_FOUND'],
    ['[BROWSERSTACK_ALL_PARALLELS_IN_USE] All parallel tests are in use', 'DEVICE_CLAIMED'],
    ['[BROWSERSTACK_COULD_NOT_LAUNCH_APP] The app could not be launched', 'INVALID_ARGUMENT'],
    [`something of ${CLOUD_KEYS.user}:${CLOUD_KEYS.key}`, 'INTERNAL'],
  ])('is refused by what the service said: %s', async (said, code) => {
    fake.trouble.start = said;
    expect(await refused(session().start('bs://app0'))).toMatch(new RegExp(`^${code}: `));
  });

  it('is ended as it comes, where the client stopped waiting for it', async () => {
    fake.trouble.startMs = 200;
    const s = session();
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 50);
    const said = await refused(inCall({ signal: stop.signal }, () => s.start('bs://app0')));
    expect(said).toMatch(/^CANCELLED/);
    expect(fake.sessions.get('s1')?.ended).toBe('deleted');
  });

  it('is ended where the end comes while it is being made', async () => {
    fake.trouble.startMs = 200;
    const s = session();
    const start = refused(s.start('bs://app0'));
    await new Promise((r) => setTimeout(r, 50));
    await s.end('was let go');
    expect(await start).toMatch(/^DEVICE_GONE: .* was let go/);
    expect(fake.open).toEqual([]);
    expect(s.running).toBeUndefined();
  });

  it('begins none where the client stopped waiting while the plan was asked for its room', async () => {
    fake.trouble.roomMs = 200;
    const s = session();
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 50);
    const said = await refused(inCall({ signal: stop.signal }, () => s.start('bs://app0')));
    expect(said).toMatch(/^CANCELLED/);
    expect(fake.requests.filter((r) => r.startsWith('POST'))).toEqual([]);
  });

  it('begins none where the end comes while the plan is asked for its room', async () => {
    fake.trouble.roomMs = 200;
    const s = session();
    const start = refused(s.start('bs://app0'));
    await new Promise((r) => setTimeout(r, 50));
    await s.end('was let go');
    expect(await start).toMatch(/^DEVICE_GONE: .* was let go/);
    expect(fake.sessions.size).toBe(0);
  });

  it('is ended as it comes where it comes late, and no end before says that nothing runs', async () => {
    fake.trouble.startMs = 300;
    const s = session('browserstack', { madeMs: 50 });
    const start = refused(s.start('bs://app0'));
    await new Promise((r) => setTimeout(r, 50));
    expect(await s.end('was let go')).toContain('a session was still being made');
    // as the session's own end asks again, once the call that waited has given up
    expect(await s.end('was let go')).toContain('a session was still being made');
    await start;
    await expect.poll(() => fake.sessions.get('s1')?.ended).toBe('deleted');
    await expect.poll(() => s.end('was let go')).toBeUndefined();
    expect(s.running).toBeUndefined();
  });

  const AT = 'end it at https://app-automate.browserstack.com';
  it.each([
    ['no answer came in its time', { startMs: 250 }, /^TIMEOUT: BrowserStack did not answer/],
    ['the connection dropped', { unheard: 'dropped' }, /^OFFLINE: BrowserStack cannot be reached/],
    ['a gateway gave up on it', { unheard: 'gateway' }, /^\w+: BrowserStack refused: 504/],
  ] as const)('may run on there where %s, which is said', async (_, trouble, why) => {
    fake.trouble = trouble;
    const said = await refused(session('browserstack', { startMs: 100 }).start('bs://app0'));
    expect(said).toMatch(why);
    expect(said).toContain('a session may run there');
    expect(said).toContain(AT);
    await expect.poll(() => fake.open.length).toBe(1);
  });

  it('may run on there where its end was asked for before, which that end says', async () => {
    fake.trouble = { startMs: 150, unheard: 'dropped' };
    const s = session();
    const start = refused(s.start('bs://app0'));
    await new Promise((r) => setTimeout(r, 50));
    expect(await s.end('was let go')).toContain(AT);
    await start;
  });

  it('says a service that cannot be reached, as a network that is down', async () => {
    const s = session();
    await fake.stop();
    expect(await refused(s.start('bs://app0'))).toMatch(
      /^OFFLINE: BrowserStack cannot be reached: [^:]*ECONNREFUSED [\d.:]+$/,
    );
    fake = await FakeCloud.start();
  });
});
