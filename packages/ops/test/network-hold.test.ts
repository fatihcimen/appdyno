import { appendFileSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  captureFolder,
  folderDetail,
  holdFor,
  probeEntries,
  writeControl,
  type NetworkHandle,
  type NetworkHeld,
  type NetworkSource,
} from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { opsFor } from '../src/index.js';
import { flowHelpers } from './flow/harness.js';

/** A probe whose capture is a folder, as a simulator's: what the test's app writes there is what a read lists. */
class FolderProbe implements NetworkSource {
  handle: NetworkHandle = {};
  paths = () => Promise.resolve([{ via: 'probe' as const, sees: 'requests' }]);
  start = (_: string, app: string | undefined) => {
    const { dir, log } = captureFolder();
    writeControl(dir, { bodies: true, rules: [] });
    appendFileSync(log, '');
    this.handle = { via: 'probe', dir, log, app: app ?? '' };
    return Promise.resolve(this.handle);
  };
  read = (h: NetworkHandle) =>
    Promise.resolve({ entries: probeEntries(readFileSync(String(h.log), 'utf8')) });
  stop = async (h: NetworkHandle) => {
    const answer = await this.read(h);
    rmSync(String(h.dir), { recursive: true, force: true });
    return answer;
  };
  control = (h: NetworkHandle, c: Parameters<typeof writeControl>[1]) =>
    writeControl(String(h.dir), c);
  detail = folderDetail;
}

const SECRET = 'Bearer real-token-7f3a9c';

/**
 * The app's side, as the probe holds a request: its first line, its hold, and once it goes on its last line, with how
 * it went. What it was let go with comes back.
 */
async function app(h: NetworkHandle, n: number, path: string) {
  const line = (o: object) => appendFileSync(String(h.log), `${JSON.stringify(o)}\n`);
  const url = `https://api.test${path}`;
  line({ begin: n, at: Date.now(), method: 'POST', url });
  const at = Date.now();
  const held: NetworkHeld = {
    key: `${process.pid}-${n}`,
    n,
    at,
    until: at + 10_000,
    phase: 'request',
    request: {
      method: 'POST',
      url,
      headers: { Authorization: SECRET, 'Content-Type': 'application/json' },
      body: '{"amount":5,"card":"4242"}',
      size: 26,
    },
  };
  line({ hold: n, at, phase: 'request', until: held.until, key: held.key });
  const { go, said } = await holdFor(String(h.dir), held, () => undefined);
  line({ hold: n, at: Date.now(), let: said });
  line({ at: Date.now(), n, method: 'POST', url, status: 200, ms: 5, bytes: 2, how: 'held' });
  return go;
}

describe('a request a rule holds, let go by its id', () => {
  const at = { dir: '', device: new FakeDevice(), probe: new FolderProbe() };
  const { context, refusal } = flowHelpers(
    () => at.device,
    () => at.dir,
  );
  beforeEach(() => {
    at.dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-hold-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(at.dir, 'state'));
    vi.spyOn(process, 'cwd').mockReturnValue(at.dir);
    at.device = new FakeDevice();
    at.probe = new FolderProbe();
    Object.assign(at.device, { network: at.probe });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(at.dir, { recursive: true, force: true });
  });

  it('is listed held, cleaned, and goes on as an edit says, its credentials as they were sent', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    const went = app(at.probe.handle, 1, '/v1/pay?retry=0');
    for (let i = 0; i < 100; i++) {
      if ((await call('capture_network', { action: 'read' })).text.includes('held: 1')) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    const read = await call('capture_network', { action: 'read' });
    expect(read.text).toMatch(
      /^held: 1 \(appdyno capture-network release with its id lets one go/m,
    );
    expect(read.text).toMatch(
      /^ {2}0 POST https:\/\/api\.test\/v1\/pay\?retry=0: its request held, \d+ s left$/m,
    );
    expect(read.data.held).toEqual([
      expect.objectContaining({ id: 0, at: 'request', method: 'POST' }),
    ]);
    const whole = await call('capture_network', { action: 'read', id: 0 });
    expect(whole.text).not.toContain('real-token');
    const done = await call('capture_network', {
      action: 'release',
      id: 0,
      edit: ['method=PUT', 'path=/v2/pay', 'amount=7', 'X-Try: 2'],
    });
    expect(done.text).toBe(
      'request 0, POST https://api.test/v1/pay?retry=0: let go with method, path, X-Try, body changed',
    );
    const go = await went;
    expect(go).toEqual({
      method: 'PUT',
      url: 'https://api.test/v2/pay',
      headers: { Authorization: SECRET, 'Content-Type': 'application/json', 'X-Try': '2' },
      body: '{"amount":7,"card":"4242"}',
      said: 'let go with method, path, X-Try, body changed',
    });
    const after = await call('capture_network', { action: 'read', method: 'POST' });
    expect(after.text).toContain('[held, let go with method, path, X-Try, body changed]');
    // gone on: a second release finds nothing held
    const again = await refusal(call('capture_network', { action: 'release', id: 0 }));
    expect(again.message).toBe(
      'request 0 is not held: let go with method, path, X-Try, body changed',
    );
  });

  it("is let go while another call, which waits on it, holds the device's turn", async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    const went = app(at.probe.handle, 1, '/v1/pay');
    const order: string[] = [];
    // a step that waits for the request to end: the whole of run_steps holds the turn meanwhile
    const steps = call('run_steps', {
      steps: [{ tool: 'capture_network', action: 'check', contains: '/v1/pay', timeoutMs: 10_000 }],
    }).then((r) => {
      order.push('steps');
      return r;
    });
    for (let i = 0; i < 100; i++) {
      if ((await call('capture_network', { action: 'read' })).data.held) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    await call('capture_network', { action: 'release', id: 0 });
    order.push('release');
    await went;
    expect((await steps).text).toContain(
      '1. found: 0 POST https://api.test/v1/pay 200 5 ms 2 B [held, let go as it was]',
    );
    expect(order).toEqual(['release', 'steps']);
    const { capture_network: network } = opsFor(context());
    expect(network?.readsOnly?.({ action: 'release' })).toBe(true);
  });

  it('refuses an edit it cannot make, naming the forms, and lets nothing go', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    const went = app(at.probe.handle, 1, '/v1/pay');
    for (let i = 0; i < 100; i++) {
      if ((await call('capture_network', { action: 'read' })).data.held) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    const refused = (edit: string[]) =>
      refusal(call('capture_network', { action: 'release', id: 0, edit }));
    expect((await refused(['status=503'])).message).toBe("status is an answer's, not this one's");
    expect((await refused(['path=//evil.test/x'])).message).toBe(
      'path starts with one /, on the same host: //evil.test/x',
    );
    const wrong = await refused(['what']);
    expect(wrong.message).toBe('not an edit: what');
    expect(wrong.hint).toMatch(/^an edit is method=PUT, path=/);
    expect((await refused(['Host: other.test'])).message).toBe(
      "Host is not edited: it follows the request's own host, body and connection",
    );
    expect((await refused(['missing.key=1'])).message).toBe(
      'its body has no missing.key: give it whole with body=',
    );
    await call('capture_network', { action: 'release', id: 0, edit: ['fail=reset'] });
    expect(await went).toMatchObject({ fail: 'reset', said: 'failed as it was let go: reset' });
    expect((await refusal(call('capture_network', { action: 'release', id: 9 }))).code).toBe(
      'NOT_FOUND',
    );
    expect(
      (await refusal(call('capture_network', { action: 'read', edit: ['method=GET'] }))).message,
    ).toBe('edit goes with release and send');
  });
});
