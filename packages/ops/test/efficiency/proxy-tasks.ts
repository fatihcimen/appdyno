import { readFileSync } from 'node:fs';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import { must, sleep } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { captures } from '../../src/network-capture.js';
import { origin, viaTunnel, type Answer } from '../proxy/proxy-net.js';
import { clientOf, type Call } from './kit.js';

/**
 * A task on an emulator through appdyno's own proxy, its app's HTTPS to a server on this Mac at the emulator's name
 * for it, as a person's app talks to a server under development; the app trusts the capture's CA, as a debug build
 * does once set_device certificate put it there. `app` is what the app sends while the agent's calls go on.
 */
async function onEmulator(
  steps: (o: {
    say: (tool: string, args?: Record<string, unknown>) => Promise<string>;
    app: (path: string, o?: Parameters<typeof viaTunnel>[3]) => Promise<Answer>;
  }) => Promise<boolean>,
): Promise<{ calls: Call[]; proof: boolean }> {
  const web = await origin();
  const trusted = getCACertificates('default');
  // the proxy checks the server's certificate against the system's CAs: here the Mac's server's own is one
  setDefaultCACertificates([
    ...trusted,
    ...must(web.ca.match(/-----BEGIN[^]+?-----END CERTIFICATE-----/g), 'its CAs'),
  ]);
  const device = new FakeDevice();
  let proxy = 'none';
  device.settings = {
    get: (name) => Promise.resolve(name === 'proxy' ? proxy : 'none'),
    set: (name, value) => {
      if (name === 'proxy') proxy = value;
      return Promise.resolve(undefined);
    },
  };
  try {
    const { call, calls } = await clientOf(device);
    const say = async (tool: string, args: Record<string, unknown> = {}) =>
      (await call(tool, args)).text;
    const app = async (path: string, o: Parameters<typeof viaTunnel>[3] = {}) => {
      const { ca, log } = must(captures.read(device.serial)?.handle, 'the capture');
      const url = `https://10.0.2.2:${String(web.https)}${path}`;
      const got = await viaTunnel(
        Number(proxy.split(':')[1]),
        url,
        readFileSync(String(ca), 'utf8'),
        o,
      );
      // the proxy writes a request's line as its answer goes: the app has the answer a moment before
      const logged = () =>
        readFileSync(String(log), 'utf8')
          .split('\n')
          .some((l) => l.includes(`"${url}"`) && l.includes('"status":'));
      for (let i = 0; i < 100 && !logged(); i++) await sleep(20);
      return got;
    };
    return { proof: await steps({ say, app }), calls };
  } finally {
    setDefaultCACertificates(trusted);
    web.close();
  }
}

export const PROXY_TASKS = [
  {
    name: "an app's HTTPS through appdyno's proxy, read whole",
    run: () =>
      onEmulator(async ({ say, app }) => {
        await say('capture_network', { action: 'start', via: 'proxy', bodies: true });
        const sent = await app('/v1/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"user":"ada","remember":true}',
        });
        const list = await say('capture_network', { action: 'read' });
        const id = Number(must(/^\s*(\d+) POST \/v1\/login /m.exec(list)?.[1], 'its id'));
        const whole = await say('capture_network', { action: 'read', id });
        await say('capture_network', { action: 'stop' });
        return (
          'status' in sent &&
          sent.status === 200 &&
          whole.includes('request body (30 B):\n  | {"user":"ada","remember":true}')
        );
      }),
  },
  {
    name: 'a rule that changes the real answer',
    run: () =>
      onEmulator(async ({ say, app }) => {
        await say('capture_network', { action: 'start', via: 'proxy' });
        await say('capture_network', {
          action: 'mock',
          rules: ['10.0.2.2/zipped set="data.plan=premium"'],
        });
        const got = await app('/zipped');
        const list = await say('capture_network', { action: 'read' });
        await say('capture_network', { action: 'stop' });
        return (
          'body' in got &&
          got.body.includes('"plan":"premium"') &&
          list.includes('[changed by a rule]')
        );
      }),
  },
];
