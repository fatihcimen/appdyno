import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlertOver, caName, macName, PasscodeWanted, type DeviceCertificates } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { linkedClient } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conditions, DEFAULT_POLICY, ServerContext, type Policy } from '../src/index.js';
import { sessionCa } from '../src/proxy/tls.js';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-certificate-phone-')));
const NAME = 'appdyno – Örnek, Mac';
let sha256 = '';

beforeAll(async () => {
  const ca = await sessionCa(join(root, 'one'), NAME);
  sha256 = ca.sha256;
  writeFileSync(join(root, 'ca.pem'), readFileSync(ca.certFile));
});
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** A phone whose Settings holds its CAs apart from their trust, where a hand there puts them. */
async function onPhone(
  o: {
    policy?: Partial<Policy>;
    fails?: () => Error | undefined;
    /** Its Settings is walked for each look at its CAs, as an Android phone's is. */
    walked?: boolean;
    looks?: () => Error | undefined;
    answer?: 'accept' | 'decline';
    /** The CA's name, where it is not this suite's own. */
    ca?: string;
  } = {},
) {
  const device = new FakeDevice(`phone-${Math.random().toString(36).slice(2, 8)}`);
  device.virtual = false;
  const held = new Map<string, boolean>();
  const done: string[] = [];
  const certificates: DeviceCertificates = {
    inSettings: true,
    cannot: () => Promise.resolve(undefined),
    steps: (file, url) => `open ${url ?? file} on it, and trust it in Settings`,
    ...(!o.walked && { installed: (sha: string) => Promise.resolve(held.has(sha)) }),
    trusts: (sha, name) => {
      expect(name).toBe(o.ca ?? NAME);
      if (o.walked) done.push('look');
      const e = o.looks?.();
      if (e) return Promise.reject(e);
      return Promise.resolve(held.get(sha) === true);
    },
    add: (_, sha) => {
      done.push('add');
      const e = o.fails?.();
      if (e) return Promise.reject(e);
      held.set(sha, true);
      return Promise.resolve('trusted in Settings');
    },
    remove: (sha, name, trustAlone) => {
      expect(name).toBe(o.ca ?? NAME);
      done.push(trustAlone ? 'distrust' : 'remove');
      if (trustAlone) held.set(sha, false);
      else held.delete(sha);
      return Promise.resolve();
    },
  };
  let proxy = 'none';
  device.settings = {
    get: (name) => Promise.resolve(name === 'proxy' ? proxy : ''),
    set: (name, value) => {
      if (name === 'proxy') proxy = value;
      return Promise.resolve(undefined);
    },
    certificates,
  };
  const ctx = new ServerContext({ ...DEFAULT_POLICY, asks: 'person', ...o.policy }, [
    {
      list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => device,
    },
  ]);
  const asked: string[] = [];
  const client = await linkedClient(ctx, undefined, (q) => (asked.push(q), o.answer ?? 'accept'));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      content: { text?: string }[];
      structuredContent?: { code?: string; hint?: string };
    };
    return { text: r.content.map((c) => c.text).join('\n'), ...r.structuredContent };
  };
  const cert = (value?: string) =>
    call('set_device', { name: 'certificate', ...(value !== undefined && { value }) });
  return { call, cert, held, done, asked, device };
}

describe("set_device certificate through a phone's Settings", () => {
  it('leaves a CA a person installed before where it was, trusted no more', async () => {
    const p = await onPhone();
    p.held.set(sha256, false);
    expect((await p.cert('ca.pem')).text).toContain('is trusted; trusted in Settings');
    expect((await p.cert('none')).text).toMatch(/taken back$/);
    expect(p.done).toEqual(['add', 'distrust']);
    expect([...p.held]).toEqual([[sha256, false]]);
  });

  it('stops at the passcode, which a person types, and the same call again goes on with nothing asked twice', async () => {
    let typed = false;
    const wants = () =>
      typed ? undefined : new PasscodeWanted('the iPhone', 'to install the profile');
    const p = await onPhone({ fails: wants });
    const stopped = await p.cert('ca.pem');
    expect(stopped.code).toBe('PERMISSION_REQUIRED');
    expect(stopped.text).toContain(
      'asks for its passcode to install the profile: a person types it',
    );
    expect(stopped.hint).toMatch(/never for the passcode itself/);
    // what stands half done stays written down, so that a crash now would still take it back
    expect(p.done).toEqual(['add']);
    expect(conditions.read(p.device.serial)?.certificate?.now).toContain(sha256);
    typed = true;
    expect((await p.cert('ca.pem')).text).toContain('is trusted; trusted in Settings');
    expect(p.asked).toHaveLength(1);
    // which phone and certificate, what can be read while it is there, and that it is taken back
    expect(p.asked[0]).toMatch(
      /^Trust the CA certificate .+ on .+\? Whoever holds its key can read and change what apps that trust it send over HTTPS, until appdyno takes it back\.$/,
    );
    // taken back, a new one is asked anew
    await p.cert('none');
    await p.cert('ca.pem');
    expect(p.asked).toHaveLength(2);
  });

  it('says the steps where Settings shows another page than the one known, and takes back what other hands put on', async () => {
    const p = await onPhone({
      fails: () => new DeviceError('UNSUPPORTED', 'Settings shows no profile: its page has VPN'),
    });
    const r = await p.cert('ca.pem');
    expect(r.code).toBe('UNSUPPORTED');
    expect(r.text).toContain('Settings shows no profile: its page has VPN');
    expect(r.hint).toMatch(
      /^take these steps on the device with your own tools, or ask_person shows a person them: open .*ca\.pem on it, and trust it in Settings$/,
    );
    // the caller's own hands install it: it stays written down, and comes off as this tool's own does
    p.held.set(sha256, true);
    await p.cert('none');
    expect([p.done, p.held.size]).toEqual([['add', 'remove'], 0]);
    expect(conditions.read(p.device.serial)).toBeUndefined();
  });

  it('is refused before anyone is asked where Settings, or a certificate, is off on this server', async () => {
    for (const policy of [{ allowHome: false }, { apps: ['dev.app'] }, { locked: true }]) {
      const p = await onPhone({ policy });
      expect((await p.cert('ca.pem')).code).toBe('POLICY_DENIED');
      expect([p.asked, p.done]).toEqual([[], []]);
    }
  });

  it('asks before it looks, where a look walks through Settings, and does nothing there for a no', async () => {
    const no = await onPhone({ walked: true, answer: 'decline' });
    expect((await no.cert('ca.pem')).code).toBe('PERMISSION_REQUIRED');
    expect(no.done).toEqual([]);
    const p = await onPhone({ walked: true });
    expect((await p.cert('ca.pem')).text).toContain('is trusted; trusted in Settings');
    expect(p.done).toEqual(['look', 'add', 'look']);
    expect(p.asked).toHaveLength(1);
    // one that is there by their yes is looked at with no other; one gone since, as at a wipe, takes a new one
    expect((await p.cert('ca.pem')).text).toContain('is trusted already; put back when');
    expect(p.asked).toHaveLength(1);
    p.held.clear();
    expect((await p.cert('ca.pem')).text).toContain('is trusted; trusted in Settings');
    expect(p.asked).toHaveLength(2);
    expect((await p.cert('none')).text).toMatch(/taken back$/);
    expect([...p.held]).toEqual([]);
  });

  it('gives the steps where its Settings shows no list this tool knows, and changes nothing', async () => {
    const p = await onPhone({
      walked: true,
      looks: () => new DeviceError('UNSUPPORTED', "the phone's Settings does not show the list"),
    });
    const r = await p.cert('ca.pem');
    expect(r.code).toBe('UNSUPPORTED');
    expect(r.hint).toMatch(/^take these steps on the device with your own tools, or ask_person/);
    expect(p.done).toEqual(['look']);
    expect(conditions.read(p.device.serial)?.certificate).toBeUndefined();
  });

  it('keeps its hands off after an alert it did not ask for, and goes on by the same yes once it is gone', async () => {
    let stands = true;
    const alert = () => (stands ? new AlertOver('"Sign in" (an.app)', ['Allow']) : undefined);
    const p = await onPhone({ walked: true, fails: alert });
    const stopped = await p.cert('ca.pem');
    expect(stopped.code).toBe('PERMISSION_REQUIRED');
    // no look in Settings after it, and what may be half there stays written down for the session's end
    expect(p.done).toEqual(['look', 'add']);
    expect(conditions.read(p.device.serial)?.certificate?.now).toContain(sha256);
    stands = false;
    expect((await p.cert('ca.pem')).text).toContain('is trusted; trusted in Settings');
    expect(p.asked).toHaveLength(1);
  });

  it("takes the capture's own CA off at its stop, as its key ends with it", async () => {
    const p = await onPhone({ walked: true, ca: caName(await macName()) });
    await p.call('capture_network', { action: 'start', via: 'proxy' });
    const on = await p.cert('appdyno');
    expect(on.text).toMatch(/; taken off as the capture stops, or this session ends$/);
    expect(p.held.size).toBe(1);
    await p.call('capture_network', { action: 'stop' });
    expect([...p.held]).toEqual([]);
    expect(conditions.read(p.device.serial)).toBeUndefined();
  });
});
