import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { APP, out, probeSession, SECRET, serial, server } from './net-probe-android.js';
import { sleep } from './workspace.js';

/**
 * The network probe in a debuggable app on Android (APPDYNO_ANDROID_SERIAL: an emulator or a phone), through the
 * `capture_network` tool, as the simulator's suite runs it: the fixture's HttpURLConnection and OkHttp, plain and over
 * TLS, read whole, kept and hidden, written as a HAR, ruled and slowed, kept in the app started again, strict, and
 * nothing left on the device once a capture or a session ends.
 */
describe.skipIf(!serial)('the network probe on Android', () => {
  const s = probeSession();
  let a: Awaited<ReturnType<typeof server>>;
  let b: Awaited<ReturnType<typeof server>>;

  beforeAll(async () => {
    [a, b] = await Promise.all([server('a'), server('b')]);
    s.routes = [`a.test to=localhost:${a.port}`, `b.test to=localhost:${b.port}`];
    s.open();
    expect(await s.deviceProxy()).toBe('null null');
    await s.ok('launch_app');
    return async () => {
      await s.ctx.end();
      s.ctx.close();
      a.close();
      b.close();
    };
  }, 120_000);

  // a capture a failed case left running refuses the start of every case after it
  afterEach(async ({ task }) => {
    if (task.result?.state === 'fail') await s.call('capture_network', { action: 'stop' });
  });

  it('starts in the app with nothing of the device changed, and reads both clients, plain and over TLS, whole and hidden', async () => {
    const paths = await s.ok('capture_network', { action: 'paths' });
    expect(paths.text).toMatch(
      /^probe: the requests of a debuggable build, restarted with the probe/m,
    );
    const began = Date.now();
    const started = await s.ok('capture_network', { action: 'start', via: 'probe', bodies: true });
    out(`START ${Date.now() - began} ms`);
    expect(started.text).toMatch(
      /^capturing by probe: dev\.appdyno\.fixture was restarted with it/,
    );
    expect(await s.deviceProxy()).toBe('null null');
    expect(await s.markers()).toMatch(/^appdyno-net-[0-9a-f]{8}$/m);
    await s.rules();
    expect((await s.send(`http://a.test/json?token=${SECRET}`)).said).toMatch(/^fetched 200 \d+/);
    expect((await s.send('https://a.test/tls')).said).toMatch(/^fetched 200 \d+/);
    expect((await s.send('https://b.test/ok', 'okhttp')).said).toMatch(/^fetched 200 \d+/);
    const read = await s.ok('capture_network', { action: 'read' });
    out(read.text);
    expect(read.text).toMatch(/^a\.test:\n {2}\d+ GET \/json\?token 200 /m);
    expect(read.text).toMatch(/^ {2}\d+ GET \/tls 200 /m);
    expect(read.text).toMatch(/^b\.test:\n {2}\d+ GET \/ok 200 /m);
    expect(await s.listed('/json')).toMatch(/GET http:\/\/a\.test\/json\?token=••• 200/);
    const tls = await s.one('/tls');
    out(tls);
    expect(tls).toContain('"from":"a"');
    expect(tls).toMatch(/Set-Cookie: •••/);
    for (const hidden of [SECRET, 'server-key-0042', 'server-cookie-55'])
      expect(read.text + tls).not.toContain(hidden);
    expect((await s.send('http://a.test/big')).said).toBe('fetched 200 200000');
    expect(await s.one('/big')).toContain('response body: 200000 B, not text or not kept');
    // an address and a card's number in a link are hidden by their shape
    const who = 'http://a.test/big?mail=qa%40example.com&card=4111111111111111';
    expect((await s.send(who)).said).toBe('fetched 200 200000');
    expect(await s.listed('mail=')).toMatch(/\/big\?mail=•••&card=••• 200 /);
  }, 240_000);

  it('shows a request that has not ended, and then its end', async () => {
    await s.ok('open_link', { url: 'appdyno-fixture://open/network' });
    await s.ok('type_text', {
      selector: { id: 'url_input' },
      text: 'http://a.test/hang',
      replace: true,
    });
    await s.ok('tap_screen', { selector: { id: 'fetch' } });
    await sleep(1500);
    const during = await s.ok('capture_network', { action: 'read' });
    expect(during.text).toMatch(/\nin flight: 1 \(GET http:\/\/a\.test\/hang \d+ ms\)/);
    a.held.splice(0).forEach((end) => end());
    await sleep(1000);
    const after = await s.listed('/hang');
    expect(after).not.toContain('in flight');
    expect(after).toMatch(/GET http:\/\/a\.test\/hang 200 \d+ ms 4 B/);
  }, 120_000);

  it('writes the capture as a HAR that reads back, as clean as an answer', async () => {
    const cwd = process.cwd();
    process.chdir(s.dir);
    try {
      const saved = await s.ok('capture_network', { action: 'read', save: 'probe.har' });
      expect(saved.text).toMatch(/saved \d+ requests as HAR 1\.2 in .*probe\.har/);
      const text = readFileSync(join(s.dir, 'appdyno-network/probe.har'), 'utf8');
      const har = JSON.parse(text) as { log: { entries: { request: { url: string } }[] } };
      expect(har.log.entries.some((e) => e.request.url === 'https://a.test/tls')).toBe(true);
      for (const hidden of [SECRET, 'server-key-0042', 'server-cookie-55'])
        expect(text).not.toContain(hidden);
      const back = await s.ok('capture_network', {
        action: 'read',
        har: join(s.dir, 'appdyno-network/probe.har'),
      });
      expect(back.text).toMatch(/^(\d+) of \1 from/);
    } finally {
      process.chdir(cwd);
    }
  });

  it('answers, fails, delays and sends elsewhere by its rules, and leaves one that is off alone', async () => {
    await s.rules(
      'a.test/mocked status=503 body="{\\"error\\":\\"down\\"}"',
      'a.test/once query="page=2" status=201 times=1',
      'a.test/offline fail=offline',
      `a.test/late delayMs=1500 to=localhost:${a.port}`,
      `a.test/moved to=localhost:${b.port}`,
      'a.test/json status=500 off',
    );
    const before = a.seen.length;
    const mocked = await s.send('https://a.test/mocked', 'okhttp');
    expect(mocked.said).toBe('fetched 503 16');
    expect(a.seen.length).toBe(before);
    expect((await s.send('http://a.test/once?page=2')).status).toBe(201);
    expect((await s.send('http://a.test/once?page=2')).status).toBe(200);
    expect((await s.send('http://a.test/offline')).said).toMatch(/^failed: /);
    expect((await s.send('http://a.test/late')).ms).toBeGreaterThanOrEqual(1500);
    expect((await s.send('http://a.test/moved')).text).not.toContain('fetched 5');
    expect(b.seen.at(-1)).toBe('GET /moved');
    expect((await s.send('http://a.test/json')).status).toBe(200);
    const read = await s.ok('capture_network', { action: 'read', contains: 'a.test' });
    out(read.text);
    expect(read.text).toMatch(/\/mocked 503 .*\[mocked\]/);
    expect(read.text).toMatch(/\/offline \d+ ms 0 B failed: .* \[failed by a rule\]/);
    expect(Number(/\/late 200 (\d+) ms/.exec(read.text)?.[1])).toBeGreaterThanOrEqual(1500);
    expect(read.text).toMatch(/^rule [0-9a-f]{6} \(off\): .* \(0 taken\)$/m);
  }, 240_000);

  it('keeps its rules in the app started again, and says when the app runs as a process it is not in', async () => {
    await s.rules('a.test/json status=418 body=teapot');
    await s.ok('launch_app', { restart: true });
    // the platform's client takes a 4xx for a missing file: OkHttp says its status
    expect((await s.send('http://a.test/json', 'okhttp')).status).toBe(418);
    // started by someone else, as a person's tap on its icon does: no debugger, no probe
    await s.sh(`am force-stop ${APP}; am start -W -n ${APP}/.MainActivity`);
    const read = await s.ok('capture_network', { action: 'read', contains: 'teapot' });
    expect(read.text).toMatch(
      /runs as a process the probe is not in: its requests since are not seen/,
    );
    await s.ok('launch_app', { restart: true });
    expect((await s.send('http://a.test/json', 'okhttp')).status).toBe(418);
    await s.rules();
    expect((await s.send('http://a.test/json')).status).toBe(200);
  }, 240_000);

  it('slows the app: a wait before each request, a speed down, and requests lost', async () => {
    await s.ok('capture_network', { action: 'throttle', throttle: 'delayMs=800' });
    expect((await s.send('http://a.test/json')).ms).toBeGreaterThanOrEqual(800);
    // 200 kB at 100 kB a second
    await s.ok('capture_network', { action: 'throttle', throttle: 'down=100000' });
    const paced = await s.send('http://a.test/big');
    out(`100 kB/s: ${paced.ms} ms`);
    expect(paced.ms).toBeGreaterThanOrEqual(1800);
    await s.ok('capture_network', { action: 'throttle', throttle: 'loss=100' });
    expect((await s.send('http://a.test/json')).said).toMatch(/^failed: /);
    const read = await s.ok('capture_network', { action: 'read', status: 'failed', limit: 1 });
    out(read.text);
    expect(read.text).toMatch(/ failed: .* \[lost by the throttle\]$/m);
    expect(read.text).toMatch(/^throttle: loss=100$/m);
    await s.ok('capture_network', { action: 'throttle', throttle: 'full' });
    expect((await s.send('http://a.test/json')).status).toBe(200);
  }, 240_000);

  it('says a request that failed with the tap that made it, and under strict refuses the tap', async () => {
    const fetched = async (path: string) => {
      await s.ok('open_link', { url: 'appdyno-fixture://open/network' });
      await s.ok('type_text', {
        selector: { id: 'url_input' },
        text: `http://a.test${path}`,
        replace: true,
      });
      const tap = await s.call('tap_screen', { selector: { id: 'fetch' } });
      await sleep(1_000);
      return [tap, await s.call('tap_screen', { selector: { id: 'fetch_result' } })] as const;
    };
    const [tap, next] = await fetched('/fail');
    expect(`${tap.text}\n${next.text}`).toMatch(/^network: GET a\.test\/fail 500 .*\(id \d+/m);
    expect(tap.error).toBe(false);
    await s.ok('capture_network', { action: 'mock', strict: true });
    const [refused, late] = await fetched('/fail?n=2');
    const strict = refused.error ? refused : late;
    expect(strict.data.code).toBe('CHECK_FAILED');
    expect(strict.text).toMatch(/network strict: GET a\.test\/fail 500 .*\(id \d+/);
    await s.ok('capture_network', { action: 'mock', strict: false });
  }, 180_000);

  it('leaves no file, port or setting once the capture stops, and the probe left in the app does nothing more', async () => {
    expect(s.kept()).toHaveLength(1);
    const stop = await s.ok('capture_network', { action: 'stop' });
    expect(stop.text).toMatch(/stays in the app until it next starts, and does nothing more there/);
    expect(s.kept()).toEqual([]);
    expect(await s.markers()).not.toContain('appdyno-net-');
    expect(await s.reverses()).not.toMatch(/tcp:\d+ tcp:\d+/);
    expect(await s.deviceProxy()).toBe('null null');
    // a made-up host reaches nothing with no proxy before it, as the app in its own process would find
    expect((await s.send('http://a.test/json')).said).toMatch(/^failed: UnknownHostException/);
    if (serial.startsWith('emulator-'))
      expect((await s.send(`http://10.0.2.2:${a.port}/json`)).status).toBe(200);
  }, 120_000);

  it('starts the probe for a rule where no capture runs, and a session that ends takes it all back', async () => {
    const set = await s.rules('a.test/json status=500');
    expect(set.text).toMatch(
      /^started a capture by the probe: dev\.appdyno\.fixture was restarted with it/,
    );
    expect((await s.send('http://a.test/json', 'okhttp')).status).toBe(500);
    await s.ctx.end();
    expect(s.kept()).toEqual([]);
    expect(await s.markers()).not.toContain('appdyno-net-');
    expect(await s.reverses()).not.toMatch(/tcp:\d+ tcp:\d+/);
    s.open();
  }, 180_000);
});
