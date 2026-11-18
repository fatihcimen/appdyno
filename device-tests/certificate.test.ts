import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:tls';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { sessionCa } from '../packages/ops/src/proxy/tls.js';
import { opCaller, SUITE_POLICY, type Call } from './helpers.js';
import { Adb, androidProvider, inCall, run, simulatorProvider, sleep } from './workspace.js';

/**
 * `set_device certificate` on the simulator or emulator APPDYNO_CERT_DEVICE names: a client on the device trusts the CA
 * once it is added and no longer once it is taken back, by `none` and by the session's end, with nothing else changed.
 * It changes what the device trusts, so it takes a variable of its own, which no sweep of a person's device sets.
 */
const device = process.env.APPDYNO_CERT_DEVICE ?? '';
const udid = /^[0-9A-F]{8}-([0-9A-F]{4}-){3}[0-9A-F]{12}$/i.test(device) ? device : '';
const serial = device.startsWith('emulator-') ? device : '';
const APP = 'dev.appdyno.fixture';
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-certificate-device-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

/** A call the person says yes to, as a client that asks would bring their answer. */
const asked = (call: Call, args: Record<string, unknown>) =>
  inCall({ ask: () => Promise.resolve(true) }, () => call('set_device', args));

/** A TLS client for the simulator, built here: URLSession, as an app's, with nothing kept from one run to the next. */
const FETCH = `import Foundation
let done = DispatchSemaphore(value: 0)
URLSession(configuration: .ephemeral).dataTask(with: URL(string: CommandLine.arguments[1])!) { _, r, e in
  print(e.map { "failed: \\(($0 as NSError).code)" } ?? "fetched \\((r as! HTTPURLResponse).statusCode)")
  done.signal()
}.resume()
done.wait()
`;

describe.skipIf(!udid)('a CA on a simulator', () => {
  const ctx = new ServerContext(SUITE_POLICY, [simulatorProvider()], { device: udid });
  const call = opCaller(checkedOps(ctx));
  afterAll(async () => {
    await ctx.end();
    ctx.close();
  });

  it('is trusted by a client in the simulator once added, and on no new connection once taken back by its row', async () => {
    const ca = await sessionCa(join(dir, 'capture'));
    copyFileSync(ca.certFile, join(dir, 'ca.pem'));
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    writeFileSync(join(dir, 'fetch.swift'), FETCH);
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64';
    // prettier-ignore
    execFileSync('xcrun', ['-sdk', 'iphonesimulator', 'swiftc', '-target', `${arch}-apple-ios17.0-simulator`, join(dir, 'fetch.swift'), '-o', join(dir, 'fetch')]);
    const leaf = await ca.leaf('localhost');
    // a server of its own for each fetch: a TLS session taken up again would ask no certificate
    const fetched = async () => {
      const s = createServer({ SNICallback: (_, cb) => cb(null, leaf) }, (c) => {
        c.on('error', () => undefined);
        // answered once the request came: an answer before it reads to the client as a connection lost
        c.once('data', () =>
          c.end('HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'),
        );
      });
      s.on('tlsClientError', () => undefined);
      await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
      const url = `https://localhost:${(s.address() as AddressInfo).port}/`;
      try {
        // the server answers in this process, so the client is waited for without blocking it
        return (
          await run('xcrun', ['simctl', 'spawn', udid, join(dir, 'fetch'), url])
        ).stdout.trim();
      } finally {
        s.close();
      }
    };
    expect(await fetched()).toBe('failed: -1202');
    const r = await asked(call, { name: 'certificate', value: 'ca.pem' });
    expect(r.error ? r.text : '').toBe('');
    expect(r.text).toContain(`(SHA-256 ${ca.sha256}) is trusted`);
    expect(await fetched()).toBe('fetched 200');
    expect((await call('set_device', { name: 'certificate' })).text).toContain(ca.sha256);
    expect((await call('set_device', { name: 'certificate', value: 'none' })).text).toMatch(
      / taken back$/,
    );
    expect(await fetched()).toBe('failed: -1202');
    // once more, taken back by the session's end
    await asked(call, { name: 'certificate', value: 'ca.pem' });
    expect(await fetched()).toBe('fetched 200');
    await ctx.end();
    expect(await fetched()).toBe('failed: -1202');
    vi.restoreAllMocks();
  }, 180_000);
});

describe.skipIf(!serial.startsWith('emulator-'))('a CA on an emulator', () => {
  const adb = new Adb();
  const ctx = new ServerContext(SUITE_POLICY, [androidProvider(adb)], { device: serial, app: APP });
  const call = opCaller(checkedOps(ctx));
  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  const userStore = async () =>
    // a folder that is not there reads as one with nothing in it
    (
      await adb.exec(serial, "su 0 sh -c 'ls /data/misc/user/0/cacerts-added 2>/dev/null; true'")
    ).trim();
  /** The fixture's one request, in the app as it runs, and what its screen says of it. */
  const fetched = async (url: string) => {
    await ok('open_link', { url: 'appdyno-fixture://open/network' });
    await ok('type_text', { selector: { id: 'url_input' }, text: url, replace: true });
    await ok('tap_screen', { selector: { id: 'fetch' } });
    const end = Date.now() + 30_000;
    while (Date.now() < end) {
      const said = /(fetched \d+ \d+|failed: [^\n"]*)/.exec((await ok('read_screen')).text)?.[1];
      if (said) return said;
      await sleep(500);
    }
    throw new Error(`${url}: the fixture said nothing of it`);
  };
  afterAll(async () => {
    await ctx.end();
    ctx.close();
  });

  it("lets the app's HTTPS through appdyno's proxy be read once the capture's CA is trusted, and not once it is taken back", async () => {
    // an image with no root, as a Play image, is told what a person does, and nothing goes on it
    const rooted = (await adb.exec(serial, 'su 0 id -u 2>&1')).trim() === '0';
    const before = rooted ? await userStore() : '';
    await ok('launch_app');
    await ok('capture_network', { action: 'start', via: 'proxy', bodies: true });
    // hosts the proxy answers itself: a 201 comes only from a connection the app trusted
    await ok('capture_network', {
      action: 'mock',
      rules: [
        'before.test status=201 body=hi',
        'trusted.test status=201 body=hi',
        'after.test status=201 body=hi',
      ],
    });
    expect(await fetched('https://before.test/x')).toMatch(/^failed: SSLHandshakeException/);
    const r = await asked(call, { name: 'certificate', value: 'appdyno' });
    if (!rooted) {
      expect(r.text).toMatch(/^UNSUPPORTED: Android takes this CA from a person here/);
      await ok('capture_network', { action: 'stop' });
      return;
    }
    expect(r.error ? r.text : '').toBe('');
    expect(r.text).toMatch(/is trusted; in the user store as [0-9a-f]{8}\.\d+\. An app trusts/);
    expect(await fetched('https://trusted.test/x')).toBe('fetched 201 2');
    await ok('set_device', { name: 'certificate', value: 'none' });
    // the app runs on: the system's word made it forget the CA it had looked up
    expect(await fetched('https://after.test/x')).toMatch(/^failed: SSLHandshakeException/);
    expect(await userStore()).toBe(before);
    // once more, taken back by the session's end, which ends the capture first
    await asked(call, { name: 'certificate', value: 'appdyno' });
    expect(await userStore()).not.toBe(before);
    await ctx.end();
    expect(await userStore()).toBe(before);
  }, 240_000);
});
