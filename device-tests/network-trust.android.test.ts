import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createServer as createTlsServer, type Server } from 'node:tls';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadProbe, probed } from '../packages/driver-android/src/net-probe.js';
import { sessionCa } from '../packages/ops/src/proxy/tls.js';
import { APP, out, probeSession, serial, server } from './net-probe-android.js';
import { screenNow, screenSays, talkServer } from './net-servers.js';
import { sleep } from './workspace.js';

/**
 * What the Android probe leaves of the app's own trust (APPDYNO_ANDROID_SERIAL): a pin in its code, a certificate of
 * another issuer; its WebSocket and stream of events through the probe; and what the probe adds to a cold start.
 */
const LAUNCHES = Number(process.env.APPDYNO_PROBE_LAUNCHES ?? 5);

/** A TLS server on this Mac for `127.0.0.1`, answering 200 to anything, with the key and certificate given. */
async function tlsServer(pair: { key: Buffer; cert: string }) {
  const s: Server = createTlsServer(pair, (c) => {
    c.on('error', () => undefined);
    c.once('data', () =>
      c.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok'),
    );
  });
  s.on('tlsClientError', () => undefined);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return { port: (s.address() as AddressInfo).port, close: () => s.close() };
}

/** A certificate for `127.0.0.1` signed by the CA in `capture`'s folder, by `openssl` as the proxy signs its own. */
function loopbackLeaf(capture: string) {
  const ca = (f: string) => join(capture, 'ca', f);
  const ext = ca('loopback.cnf');
  writeFileSync(
    ext,
    '[leaf]\nbasicConstraints = critical, CA:FALSE\nkeyUsage = critical, digitalSignature\nextendedKeyUsage = serverAuth\nsubjectAltName = IP:127.0.0.1\n',
  );
  // prettier-ignore
  execFileSync('/usr/bin/openssl', ['x509', '-req', '-sha256', '-in', ca('leaf.csr'), '-CA', ca('ca.pem'), '-CAkey', ca('ca.key'), '-set_serial', '0x51', '-days', '1', '-extfile', ext, '-extensions', 'leaf', '-out', ca('loopback.pem')]);
  return {
    key: readFileSync(ca('leaf.key')),
    cert: `${readFileSync(ca('loopback.pem'), 'utf8')}${readFileSync(ca('ca.pem'), 'utf8')}`,
  };
}

describe.skipIf(!serial)("the Android probe and the app's own trust", () => {
  const s = probeSession();
  let a: Awaited<ReturnType<typeof server>>;

  beforeAll(async () => {
    a = await server('a');
    s.routes = [`a.test to=localhost:${a.port}`];
    s.open();
    await s.ok('launch_app');
    await s.ok('capture_network', { action: 'start', via: 'probe' });
    await s.rules();
    return async () => {
      await s.ctx.end();
      s.ctx.close();
      a.close();
    };
  }, 120_000);

  it("fails a request a pin in the app's code refuses, never sent, and says so by its host", async () => {
    const before = a.seen.length;
    const pinned = await s.send('https://a.test/pinned', 'pin');
    out(`PIN ${pinned.said}`);
    expect(pinned.said).toMatch(/^failed: SSLPeerUnverifiedException: Certificate pinning fai/);
    // OkHttp checks its pins once the handshake is done, and before it sends anything
    expect(a.seen.length).toBe(before);
    const read = await s.listed('a.test');
    out(read);
    expect(read).toMatch(
      /CONNECT https:\/\/a\.test .*failed: the app ended the connection after its TLS handshake, with no request: a pin of its own refused/,
    );
  }, 120_000);

  it("takes one CA more than the platform's, the capture's: a certificate of another issuer is still refused", async () => {
    const sdk = Number(await s.sh('getprop ro.build.version.sdk'));
    const capture = join(
      s.dir,
      'state/network',
      readdirSync(join(s.dir, 'state/network')).find((f) => !f.endsWith('.json')) ?? '',
    );
    // a CA made as the capture's is, which the app was never told of
    await sessionCa(join(s.dir, 'foreign'));
    const foreign = await tlsServer(loopbackLeaf(join(s.dir, 'foreign')));
    const ours = await tlsServer(loopbackLeaf(capture));
    const ports = [foreign.port, ours.port];
    try {
      // the device's own loopback, which the probe sends to no proxy: the app's trust meets each certificate itself
      for (const p of ports) await s.adb.run(['-s', serial, 'reverse', `tcp:${p}`, `tcp:${p}`]);
      for (const button of ['fetch', 'okhttp']) {
        const refused = await s.send(`https://127.0.0.1:${foreign.port}/`, button);
        const taken = await s.send(`https://127.0.0.1:${ours.port}/`, button);
        out(
          `TRUST sdk ${sdk} ${button}: another issuer ${refused.said}; the capture's ${taken.said}`,
        );
        // the screen cuts the line: CertPathValidatorException, trust anchor not found
        expect(refused.said).toMatch(
          /^failed: SSLHandshakeException: java\.security\.cert\.CertPathV/,
        );
        // Android 17 gives the loopback a network security config of its own, which the probe leaves its own trust
        if (sdk < 37) expect(taken.said).toBe('fetched 200 2');
        else expect(taken.said).toMatch(/^failed: SSLHandshakeException/);
      }
    } finally {
      for (const p of ports)
        await s.adb.run(['-s', serial, 'reverse', '--remove', `tcp:${p}`]).catch(() => '');
      foreign.close();
      ours.close();
    }
  }, 180_000);

  it("reads OkHttp's WebSocket and its stream of events through it, their messages each way", async () => {
    const talk = await talkServer();
    await s.rules(`c.test to=localhost:${talk.port}`);
    try {
      expect((await screenSays(s.ok, 'http://c.test/events', 'events', /events 2: two/)).said).toBe(
        'events 2: two',
      );
      expect(
        (await screenSays(s.ok, 'ws://c.test/talk', 'socket', /socket got 2: bytes/)).said,
      ).toBe('socket got 2: bytes');
      talk.say('from the server');
      await screenNow(s.ok, /socket got 3: from the server/);
      const open = (await s.ok('capture_network', { action: 'read', contains: 'c.test' })).text;
      out(open);
      expect(open).toMatch(/GET ws:\/\/c\.test\/talk open \d+ m?s, 3 in, 2 out/);
      expect(open).toMatch(/GET http:\/\/c\.test\/events open \d+ m?s, 2 in, 0 out/);
    } finally {
      talk.closeSockets();
      talk.endStreams();
      await sleep(500);
      talk.close();
      await s.rules();
    }
  }, 180_000);

  it('adds to a cold start of the app what the debugger and the load cost, measured by am start', async () => {
    const held = probed.read(serial);
    if (!held) throw new Error('no probe is held');
    const total = (said: string) => Number(/TotalTime: (\d+)/.exec(said)?.[1]);
    const cold = async (probe: boolean) => {
      // a phone's screen that went off with its timeout draws nothing, and a start then has no TotalTime
      await s.sh(`input keyevent KEYCODE_WAKEUP; am force-stop ${APP}`);
      await sleep(500);
      const started = s.adb.exec(
        serial,
        `am start -W -S ${probe ? '-D --suspend ' : ''}-n ${APP}/.MainActivity`,
        {
          timeoutMs: 60_000,
        },
      );
      if (probe) await loadProbe(s.adb, serial, held);
      return total(await started);
    };
    const plain: number[] = [];
    const probe: number[] = [];
    // in turn, so that what else the host does falls on both alike
    for (let i = 0; i < LAUNCHES; i++) {
      plain.push(await cold(false));
      probe.push(await cold(true));
    }
    const median = (xs: number[]) => {
      const v = xs.toSorted((x, y) => x - y);
      return v.length % 2
        ? (v[(v.length - 1) / 2] ?? 0)
        : ((v[v.length / 2 - 1] ?? 0) + (v[v.length / 2] ?? 0)) / 2;
    };
    const delta = median(probe) - median(plain);
    out(
      `LAUNCH ${serial} n=${LAUNCHES} plain ${median(plain)} [${plain.join(' ')}] probe ${median(probe)} [${probe.join(' ')}] delta ${delta}`,
    );
    expect(plain.concat(probe).every((t) => t > 0)).toBe(true);
    expect(delta).toBeLessThan(1_500);
    // the start a person sees after: the probe in its new process
    await s.ok('launch_app', { restart: true });
  }, 600_000);
});
