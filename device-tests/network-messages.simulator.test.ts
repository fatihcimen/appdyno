import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, SIM_FIXTURE, type Call } from './helpers.js';
import { screenNow, screenSays, talkServer } from './net-servers.js';
import { Simctl, simulatorProvider } from './workspace.js';

/**
 * The messages of a stream of server-sent events and of a WebSocket task, by the probe in an app on a simulator
 * (APPDYNO_IOS_UDID): listed open with their count as they come, read by the connection's id, waited for by their text,
 * and the connection's end.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
process.env.APPDYNO_STATE_DIR = join(
  realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-messages-'))),
  'state',
);

describe.skipIf(!udid)("a stream's and a socket's messages, by the probe on a simulator", () => {
  const ctx = new ServerContext(DEFAULT_POLICY, [simulatorProvider()], { device: udid, app: APP });
  const call = opCaller(checkedOps(ctx));
  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  let web: Awaited<ReturnType<typeof talkServer>>;
  beforeAll(async () => {
    web = await talkServer();
    await new Simctl().install(udid, SIM_FIXTURE);
    await ok('launch_app');
    await ok('capture_network', { action: 'start', via: 'probe', app: APP, bodies: true });
  }, 240_000);
  afterAll(async () => {
    await call('capture_network', { action: 'stop' });
    await ctx.end();
    ctx.close();
    web.close();
  });

  it('lists a stream open with its events as they come, gives them by its id, waits for one, and ends it', async () => {
    const url = `http://127.0.0.1:${web.port}/events`;
    expect((await screenSays(ok, url, 'events', /events 2: two/)).said).toBe('events 2: two');
    const open = (await ok('capture_network', { action: 'read' })).text;
    const listed = new RegExp(
      `^(\\d+) GET ${url.replaceAll('.', '\\.')} open \\d+ m?s, 2 in, 0 out, last message \\d+ m?s ago$`,
      'm',
    ).exec(open);
    expect(listed, open).not.toBeNull();
    expect(open).not.toContain('in flight');
    const id = Number(listed?.[1]);
    const one = (await ok('capture_network', { action: 'read', id })).text.split('\n');
    expect(one.slice(-3)).toEqual([
      'messages: the last 2 of 2 kept',
      expect.stringMatching(/^ {2}\d\d:\d\d:\d\d\.\d{3} in event tick 21 B: one$/),
      expect.stringMatching(/^ {2}\d\d:\d\d:\d\d\.\d{3} in event 9 B: two$/),
    ]);
    const found = await ok('capture_network', { action: 'check', contains: '/events', has: 'two' });
    expect(found.text).toMatch(/^found: \d+ GET .*\/events open/);
    web.endStreams();
    expect(await screenNow(ok, /events ended after 3/)).toBe('events ended after 3');
    const ended = (await ok('capture_network', { action: 'read', contains: '/events' })).text;
    expect(ended).toMatch(/\/events 200 \d+ ms \d+ B, 3 in, 0 out$/m);
  }, 240_000);

  it('lists a WebSocket task open with the messages its app sends and receives, and its close', async () => {
    const url = `http://127.0.0.1:${web.port}/talk`;
    expect((await screenSays(ok, url, 'socket', /socket got 2: bytes/)).said).toBe(
      'socket got 2: bytes',
    );
    web.say('from the server');
    await screenNow(ok, /socket got 3: from the server/);
    const read = await ok('capture_network', { action: 'read' });
    const listed =
      /^(\d+) GET ws:\/\/127\.0\.0\.1:\d+\/talk open \d+ m?s, 3 in, 2 out, last message/m.exec(
        read.text,
      );
    expect(listed, read.text).not.toBeNull();
    expect(read.data.unseen).toBeUndefined();
    const said = (await ok('capture_network', { action: 'read', id: Number(listed?.[1]) })).text;
    for (const m of [
      / out text 5 B: hello$/m,
      / out binary 3 B$/m,
      / in text 5 B: hello$/m,
      / in binary 3 B$/m,
      / in text 15 B: from the server$/m,
    ])
      expect(said).toMatch(m);
    web.closeSockets();
    await screenNow(ok, /socket ended after 3/);
    const ended = (await ok('capture_network', { action: 'read', contains: '/talk' })).text;
    expect(ended).toMatch(/ws:\/\/127\.0\.0\.1:\d+\/talk 101 \d+ ms 23 B, 3 in, 2 out$/m);
    // ended, it has its headers each way, as a request has, and its messages after them
    const whole = (await ok('capture_network', { action: 'read', id: Number(listed?.[1]) })).text;
    expect(whole).toMatch(/^response headers:\n {2}\S/m);
    expect(whole).not.toMatch(/body/);
    expect(whole).toContain('messages: the last 5 of 5 kept');
  }, 240_000);
});
