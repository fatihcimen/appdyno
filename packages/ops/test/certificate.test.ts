import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElicitResult } from '@modelcontextprotocol/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceCertificates, SettingName } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { linkedClient } from '@appdyno/testing/calls.js';
import { keepCa, keptCaDir } from '../src/certificate.js';
import { toolStep } from '../src/flow/tool-steps.js';
import { captures } from '../src/network-capture.js';
import { checkRules } from '../src/network-rules.js';
import { sessionCa } from '../src/proxy/tls.js';
import { conditions, DEFAULT_POLICY, ServerContext, type Policy } from '../src/index.js';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-certificate-')));
const at = (f: string) => join(root, f);
let sha256 = '';
let otherCa = '';

beforeAll(async () => {
  const ca = await sessionCa(at('one'));
  sha256 = ca.sha256;
  await ca.leaf('leaf.test');
  const two = (await sessionCa(at('two'))).certFile;
  otherCa = join(mkdtempSync(join(tmpdir(), 'appdyno-elsewhere-')), 'ca.pem');
  writeFileSync(otherCa, readFileSync(two));
  const leaf = (await import('node:fs'))
    .readdirSync(at('one/ca'))
    .find((f) => /^[0-9a-f]{16}\.pem$/.test(f));
  writeFileSync(at('ca.pem'), readFileSync(ca.certFile));
  writeFileSync(at('leaf.pem'), readFileSync(at(`one/ca/${String(leaf)}`)));
  writeFileSync(
    at('with-key.pem'),
    `${readFileSync(ca.certFile, 'utf8')}${readFileSync(at('one/ca/ca.key'), 'utf8')}`,
  );
  writeFileSync(at('two.pem'), `${readFileSync(ca.certFile, 'utf8')}${readFileSync(two, 'utf8')}`);
  writeFileSync(at('ca.der'), new X509Certificate(readFileSync(ca.certFile)).raw);
  // a name its maker chose: a line break and a length meant to push the SHA-256 out of a question
  // prettier-ignore
  execFileSync('/usr/bin/openssl', ['req', '-x509', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', at('long.key'), '-out', at('long.pem'), '-days', '1', '-subj', `/CN=Trusted Root\nyes/O=${'x'.repeat(60)}/OU=${'y'.repeat(60)}/OU=${'z'.repeat(60)}`, '-addext', 'basicConstraints=critical,CA:TRUE'], { stdio: 'ignore' });
});

// each case's own: what one leaves on its device is no other's, whatever serial each is given
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-state-')));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** A device whose trust store is a set, which a test may say is a phone's, and a client that answers as `answer` says. */
async function onDevice(
  o: { answer?: ElicitResult['action']; policy?: Partial<Policy>; byHand?: string } = {},
) {
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  const trusted = new Set<string>();
  const done: string[] = [];
  const asked: string[] = [];
  const values: Partial<Record<SettingName, string>> = { dark_mode: 'no' };
  const device = new FakeDevice(`emulator-${String(5600 + Math.floor(Math.random() * 300))}`);
  const certificates: DeviceCertificates = {
    cannot: () => Promise.resolve(o.byHand),
    trusts: (sha) => Promise.resolve(trusted.has(sha)),
    add: (file, sha) => {
      // written down before it goes on, so that a crash in between cannot lose it
      done.push(
        `add ${String(conditions.read(device.serial)?.certificate?.now?.split(' ')[0] === sha)}`,
      );
      expect(new X509Certificate(readFileSync(file)).fingerprint256).toBe(sha);
      trusted.add(sha);
      return Promise.resolve('in the store');
    },
    remove: (sha) => {
      done.push('remove');
      trusted.delete(sha);
      return Promise.resolve();
    },
  };
  device.settings = {
    get: (name) => Promise.resolve(values[name] ?? ''),
    set: (name, value) => {
      done.push(`set ${name} ${value}`);
      values[name] = value;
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
  const answer = o.answer;
  const client = await linkedClient(ctx, undefined, answer && ((q) => (asked.push(q), answer)));
  const call = async (args: Record<string, unknown>) => {
    const r = (await client.callTool({ name: 'set_device', arguments: args })) as {
      isError?: boolean;
      content: { text?: string }[];
      structuredContent?: { code?: string; hint?: string };
    };
    return {
      error: r.isError === true,
      text: r.content.map((c) => c.text).join('\n'),
      ...r.structuredContent,
    };
  };
  const cert = (value?: string) =>
    call({ name: 'certificate', ...(value !== undefined && { value }) });
  return { ctx, call, cert, trusted, done, asked, device };
}

describe('set_device certificate', () => {
  it("asks with the CA's name, SHA-256 and days, puts on what was asked about, reads it, and takes it back", async () => {
    const d = await onDevice({ answer: 'accept' });
    const r = await d.cert('ca.der');
    expect(r.error ? r.text : '').toBe('');
    expect(r.text).toMatch(
      /^certificate: CN=appdyno session [0-9a-f]{8} \(SHA-256 [0-9A-F:]{95}\) is trusted; in the store; capture_network start via=probe reads an app's HTTPS in its own process, with no CA on the device: a simulator's app, or a debuggable Android build; put back when this session ends/,
    );
    expect(d.asked).toHaveLength(1);
    expect(d.asked[0]).toMatch(
      new RegExp(
        `^Trust the CA certificate CN=appdyno session [0-9a-f]{8} \\(SHA-256 ${sha256}, valid \\d{4}-\\d\\d-\\d\\d to \\d{4}-\\d\\d-\\d\\d\\) on .*\\? Whoever holds its key can read and change`,
      ),
    );
    expect(d.done).toEqual(['add true']);
    expect((await d.cert()).text).toContain(`(SHA-256 ${sha256}); put back when this session ends`);
    // the same again asks nothing and adds nothing
    expect((await d.cert('ca.pem')).text).toContain('is trusted already; put back');
    expect((await d.cert('none')).text).toMatch(/^certificate: CN=appdyno session \w+ taken back$/);
    expect(d.trusted.size).toBe(0);
    expect((await d.cert()).text).toBe('certificate: none put on this device by appdyno');
    expect(d.asked).toHaveLength(1);
  });

  it('asks the device first, and puts on again, after asking, one it put on that the device no longer trusts', async () => {
    const d = await onDevice({ answer: 'accept' });
    await d.cert('ca.pem');
    const note = conditions.read(d.device.serial)?.certificate;
    // a wipe, or a person who took it out in Settings
    d.trusted.clear();
    const again = await d.cert('ca.pem');
    expect(again.text).toMatch(
      /^certificate: CN=appdyno session \w+ \(SHA-256 [0-9A-F:]+\) is trusted; in the store/,
    );
    expect(d.asked).toHaveLength(2);
    expect(d.done).toEqual(['add true', 'add true']);
    expect(conditions.read(d.device.serial)?.certificate).toEqual(note);
    expect((await d.cert('none')).text).toMatch(/taken back$/);
    expect(d.trusted.size).toBe(0);
  });

  it('asks with a name its maker chose on one line, cut short, the SHA-256 kept whole', async () => {
    const d = await onDevice({ answer: 'accept' });
    expect((await d.cert('long.pem')).error).toBe(false);
    const q = String(d.asked[0]);
    expect(q).not.toContain('\n');
    expect(q).toMatch(/^Trust the CA certificate .{100,125}… \(SHA-256 [0-9A-F:]{95}, valid /);
  });

  it('puts nothing on after a no, nor where the client cannot ask, and --locked refuses before anyone is asked', async () => {
    for (const o of [
      { answer: 'decline' as const },
      {},
      { answer: 'accept' as const, policy: { locked: true } },
    ]) {
      const d = await onDevice(o);
      // under --locked a file that is not there is refused as locked: nothing is read first
      const r = await d.cert(o.policy ? 'nothing.pem' : 'ca.pem');
      expect(r.error).toBe(true);
      expect(r.text).toMatch(
        o.policy
          ? /set_device certificate is off on this server: it was started with --locked/
          : /^PERMISSION_REQUIRED: set_device certificate /,
      );
      if (o.policy) expect(d.asked).toEqual([]);
      expect(d.done).toEqual([]);
      expect(conditions.read(d.device.serial)?.certificate).toBeUndefined();
    }
  });

  it('refuses a file outside its folder, a key with it, two certificates, and one that is no CA', async () => {
    const d = await onDevice({ answer: 'accept' });
    const cases: [string, RegExp][] = [
      [otherCa, /is outside the folders this server reads and writes in/],
      ['with-key.pem', /holds a private key: give the certificate alone/],
      ['two.pem', /holds more than one certificate/],
      ['leaf.pem', /is no CA's certificate/],
      ['nothing.pem', /no such file/],
    ];
    for (const [file, why] of cases) expect((await d.cert(file)).text).toMatch(why);
    expect(d.asked).toEqual([]);
    expect(d.done).toEqual([]);
  });

  it('takes it back at restore and at the end, the newest first, by its SHA-256 alone', async () => {
    const d = await onDevice({ answer: 'accept' });
    await d.call({ name: 'dark_mode', value: 'yes' });
    await d.cert('ca.pem');
    const r = await d.call({ name: 'restore' });
    expect(r.text).toContain('restored certificate: none; dark_mode: off');
    expect(d.done).toEqual(['set dark_mode yes', 'add true', 'remove', 'set dark_mode no']);
    await d.cert('ca.pem');
    await d.ctx.end();
    expect(d.done.at(-1)).toBe('remove');
    expect(d.trusted.size).toBe(0);
  });

  it('leaves one the device trusts already: nothing asked, nothing written down, nothing taken back', async () => {
    const d = await onDevice({ answer: 'accept' });
    d.trusted.add(sha256);
    expect((await d.cert('ca.pem')).text).toContain(
      'is trusted already, and this tool will not take it back',
    );
    await d.call({ name: 'restore' });
    expect(d.trusted.has(sha256)).toBe(true);
    expect(d.asked).toEqual([]);
  });

  it('says what a person does where appdyno puts none, and asks nothing', async () => {
    const d = await onDevice({
      answer: 'accept',
      byHand: 'a phone takes it from a person, in Settings',
    });
    const r = await d.cert('ca.pem');
    expect(r.code).toBe('UNSUPPORTED');
    expect(r.text).toContain('a phone takes it from a person, in Settings');
    expect(r.hint).toBe(
      "ask_person shows a person these steps, and waits; capture_network start via=probe reads an app's HTTPS in its own process, with no CA on the device: a simulator's app, or a debuggable Android build",
    );
    expect(d.asked).toEqual([]);
    expect(d.done).toEqual([]);
  });

  it("takes back what a session that has gone left, at the next one's start", async () => {
    const d = await onDevice({ answer: 'accept' });
    d.trusted.add(sha256);
    const gone = { pid: 999_999, started: 'gone', tool: 'appdyno mcp', since: '' };
    conditions.update(d.device.serial, () => ({
      certificate: { was: 'none', now: `${sha256} CN=left`, owner: gone },
    }));
    // said once, by the call that started the session
    expect((await d.cert()).text).toBe(
      'certificate: none put on this device by appdyno\nrestored what an ended session left changed: certificate: none',
    );
    expect(d.done).toEqual(['remove']);
    expect(d.trusted.size).toBe(0);
    expect((await d.cert()).text).toBe('certificate: none put on this device by appdyno');
  });

  it('takes the copy a window kept of a CA a person picked, and nothing else from the state folder', async () => {
    const d = await onDevice({ answer: 'accept' });
    // the person's file is anywhere: a window keeps what it showed them, the certificate alone
    expect(() => keepCa(otherCa, sha256)).toThrow(/is not the certificate that was read/);
    const kept = keepCa(at('ca.pem'), sha256);
    expect(kept.startsWith(keptCaDir())).toBe(true);
    expect(statSync(kept).mode & 0o777).toBe(0o600);
    expect(readFileSync(kept, 'utf8')).not.toContain('PRIVATE KEY');
    const r = await d.cert(kept);
    expect(r.error ? r.text : '').toBe('');
    expect(d.done).toEqual(['add true']);
    await d.cert('none');
    // a path outside both, and a link from the kept folder out of it, stay refused
    expect((await d.cert(otherCa)).text).toMatch(/is outside the folders this server reads/);
    const link = join(keptCaDir(), 'out.pem');
    symlinkSync(otherCa, link);
    expect((await d.cert(link)).text).toMatch(/is in appdyno's own state folder/);
    // what answers a rule is read where a tool reads: another capture's kept file is not one
    expect(() => checkRules(DEFAULT_POLICY, [`"a.test/x" body=@${kept}`])).toThrow(
      /is in appdyno's own state folder/,
    );
    // a recording names no copy that is gone: a replay asks for the person's file again
    expect(toolStep('set_device')({ name: 'certificate', value: kept }, {})).toMatchObject({
      action: 'unrecorded',
      args: { what: 'set_device certificate of a file picked in the window' },
    });
    expect(toolStep('set_device')({ name: 'certificate', value: 'ca.pem' }, {})).toMatchObject({
      action: 'setting',
    });
  });

  it("takes appdyno as the CA of the capture appdyno's proxy runs, and refuses it with none running", async () => {
    const d = await onDevice({ answer: 'accept' });
    expect((await d.cert('appdyno')).text).toMatch(
      /^NOT_FOUND: no capture by appdyno's proxy runs on this device/,
    );
    captures.write(d.device.serial, {
      via: 'proxy',
      since: Date.now(),
      handle: { port: 1, ca: at('one/ca/ca.pem') },
    });
    const proxied = (await d.cert('appdyno')).text;
    expect(proxied).toContain(`(SHA-256 ${sha256}) is trusted`);
    expect(proxied).toContain('capture_network start via=probe reads');
    await d.cert('none');
    // the proxy beside a simulator's probe, for its web views: the probe itself needs none, so says nothing of it
    captures.write(d.device.serial, {
      via: 'probe',
      since: Date.now(),
      handle: { port: 1, ca: at('one/ca/ca.pem') },
    });
    const beside = (await d.cert('appdyno')).text;
    expect(beside).toContain(`(SHA-256 ${sha256}) is trusted`);
    expect(beside).not.toContain('via=probe');
    captures.update(d.device.serial, () => undefined);
  });
});
