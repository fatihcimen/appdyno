import { mkdtempSync, readFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { MAX_LINK, scrub } from '../src/bug-report.js';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { connect } from './driving/shared.js';

const SECRET = 'hunter2-sekret-value';

describe('record_session kind bug', () => {
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-bug-')));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('writes the versions, the device, the last calls by code and hint, and doctor, and sends nothing', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    const connected = vi.spyOn(Socket.prototype, 'connect');
    const d = new FakeDevice();
    const { call } = await connect(d, { policy: { secrets: [SECRET] } });
    await call('read_screen');
    d.tree = () =>
      Promise.reject(
        new DeviceError(
          'NOT_FOUND',
          `no "Pay ${SECRET}" button`,
          `look in /Users/someone/Library and on ${d.serial} with "${SECRET}" or 00008110-001A2B3C4D5E6F70, and 6F472D15-CBBE-447F-BD2D-4990E12965DB`,
        ),
      );
    expect((await call('read_screen')).error).toBe(true);
    const r = await call('record_session', { kind: 'bug', action: 'write' });
    expect(r.error).toBe(false);
    const { file, link } = r.data as { file: string; link: string };
    const text = readFileSync(file, 'utf8');
    expect(text).toMatch(/^# appdyno problem report\n/);
    expect(text).toContain(`Node ${process.versions.node}`);
    expect(text).toMatch(/- android (emulator|phone|device): Fake Phone, OS 15/);
    expect(text).toMatch(/- \d\d:\d\d:\d\d read_screen \d+ ms: ok\n/);
    expect(text).toMatch(
      /read_screen \d+ ms: NOT_FOUND \(hint: look in ~\/Library and on <device> with "…" or <device>, and <device>\)/,
    );
    expect(text).toMatch(/## appdyno doctor\n```\nok {3}node: /);
    for (const leak of [SECRET, d.serial, '/Users/', 'Pay', '00008110-001A2B3C4D5E6F70'])
      expect(text).not.toContain(leak);
    expect(link).toBe(
      'https://github.com/fatihcimen/appdyno/issues/new?template=bug_report.yml&title=read_screen%20answers%20NOT_FOUND',
    );
    expect(link.length).toBeLessThan(MAX_LINK);
    expect(r.text).toContain('nothing was sent');
    expect(fetched).not.toHaveBeenCalled();
    expect(connected).not.toHaveBeenCalled();
  });

  it("leaves out a simulator's name, which a person gave it, wherever the device and doctor's lines name it", async () => {
    const sim = '6F472D15-CBBE-447F-BD2D-4990E12965DB';
    const provider: DeviceProvider = {
      list: () =>
        Promise.resolve([
          {
            serial: sim,
            state: 'booted',
            ready: true,
            model: "iOS simulator Ada's 17",
            name: "Ada's 17",
          },
        ]),
      handles: () => true,
      open: () => new FakeDevice(sim),
      doctor: () =>
        Promise.resolve([{ name: `simulator ${sim}`, ok: true, detail: "Ada's 17, booted" }]),
    };
    const call = callerOf(new ServerContext(DEFAULT_POLICY, [provider], { device: sim }));
    const r = await call('record_session', { kind: 'bug', action: 'write' });
    const text = readFileSync((r.data as { file: string }).file, 'utf8');
    expect(text).toContain('- simulator: iOS simulator <name>\n');
    expect(text).toContain('simulator <device>: <name>, booted');
    expect(text).not.toContain('Ada');
    // a short name as a word of its own alone, and every character of a name as itself
    const ctx = new ServerContext(DEFAULT_POLICY, []);
    expect(scrub('Xcode 27A1 drives A1 and (x).', ctx, [], ['A1', '(x)'])).toBe(
      'Xcode 27A1 drives <name> and <name>.',
    );
  });

  it('is written with no device chosen, and refuses what it does not do', async () => {
    const { call, ctx } = await connect(new FakeDevice());
    expect(ctx.selected).toBeUndefined();
    const r = await call('record_session', { kind: 'bug', action: 'write' });
    expect(r.error).toBe(false);
    const text = readFileSync((r.data as { file: string }).file, 'utf8');
    expect(text).toContain('## Device\n- none chosen');
    expect(text).toContain('- none on this device');
    expect((r.data as { link: string }).link).toMatch(/title=A%20problem%20with%20appdyno%20/);
    expect((await call('record_session', { kind: 'bug', action: 'start' })).error).toBe(true);
  });
});
