import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  captureFolder,
  endFolder,
  folderDetail,
  folderDetails,
  inCall,
  must,
  readCaptured,
  type NetworkHandle,
  type NetworkSource,
} from '@appdyno/core';
import { captures, opsFor } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { opened } from './network-running.js';
import { setup } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-left-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(state, { recursive: true, force: true });
});

/** A probe that keeps its requests in a folder, as each does, on a device whose window shows them. */
function probed(o: { bodies?: boolean } = {}) {
  let n = 0;
  const begin = (bodies: boolean) => {
    const h: NetworkHandle = { via: 'probe', app: 'dev.app', ...captureFolder() };
    captures.write(t.device.serial, {
      via: 'probe',
      since: Date.now() + (n += 1),
      handle: h,
      ...(bodies && { bodies }),
      by: 'acme-agent',
    });
    let at = 0;
    /** A request the app makes, answered with its own number. */
    return (status = 200) => {
      const id = (at += 1);
      const kept = { requestHeaders: {}, responseHeaders: {}, responseBody: `{"n":${id}}` };
      writeFileSync(join(String(h.dir), 'bodies', `7-${id}.json`), JSON.stringify(kept));
      const line = { n: id, at: Date.now(), method: 'GET', url: `https://a.test/${id}`, status };
      appendFileSync(
        String(h.log),
        `${JSON.stringify({ ...line, ms: 9, ...(bodies && { detail: `7-${id}` }) })}\n`,
      );
    };
  };
  const source: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
    start: (via) => Promise.resolve<NetworkHandle>({ via, ...captureFolder() }),
    read: (h) => readCaptured(h),
    stop: async (h) => {
      const answer = await readCaptured(h);
      endFolder(h);
      return answer;
    },
    control: () => undefined,
    detail: folderDetail,
    detailMany: folderDetails,
  };
  const t = setup(new FakeDevice());
  Object.assign(t.device, { network: source });
  const asks = begin(o.bodies ?? true);
  asks();
  asks(500);
  const pane = opened(t, { named: (by) => (by === 'acme-agent' ? 'Acme Agent' : by) });
  const agent = (args: Record<string, unknown>) =>
    inCall({ client: 'acme-agent' }, () =>
      must(opsFor(t.ctx).capture_network, 'the op').handler(args),
    );
  const look = () => pane.after(() => pane.control({ name: 'networkRead' }), true);
  const folders = () =>
    readdirSync(join(state, 'network')).filter((f) => !f.endsWith('.json') && !f.endsWith('.lock'));
  return { t, source, asks, begin, agent, look, folders, ...pane };
}
type Pane = ReturnType<typeof probed>;

const detailOf = async (p: Pane, id: number) => {
  p.control({ name: 'networkDetail', id });
  const told = () => (p.last() as { detail?: { id: number; responseBody?: string } }).detail;
  await expect.poll(() => told()?.id).toBe(id);
  return told();
};

describe('a capture an agent ends while a window shows it', () => {
  it('keeps its requests, headers and bodies in the window, as one the window stopped does', async () => {
    const p = probed();
    await p.look();
    // one that came after the list was last read is in it too
    p.asks();
    await p.agent({ action: 'stop' });
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last().capturing).toBe(false);
    expect(p.last()).toMatchObject({
      was: 'probe',
      kept: true,
      bodies: true,
      endedBy: 'Acme Agent',
      total: 3,
      entries: [{ id: 0 }, { id: 1 }, { id: 2 }],
    });
    expect(await detailOf(p, 2)).toMatchObject({ kept: true, responseBody: '{"n":3}' });
    // saved as one stopped here, and nothing of the capture is left elsewhere
    const file = join(state, 'exports', 'mine.har');
    p.control({ name: 'networkSave', file });
    await expect.poll(() => existsSync(file)).toBe(true);
    expect(p.folders()).toEqual([]);
    await p.network.end();
  });

  it('is told once the window looks again, where its pane was hidden as the agent ended it', async () => {
    const p = probed();
    await p.look();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: false });
    await p.agent({ action: 'stop' });
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.last()).toMatchObject({ capturing: false, kept: true, total: 2 });
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: false });
    await p.network.end();
  });

  it('keeps only what came since a person cleared the list, and pins past it', async () => {
    const p = probed();
    await p.look();
    await p.after(() => p.control({ name: 'networkClear' }), true);
    p.asks();
    await p.agent({ action: 'stop' });
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last().capturing).toBe(false);
    expect(p.last()).toMatchObject({ total: 1, entries: [{ id: 2 }] });
    await p.network.end();
  });

  it('says who ended it where its bodies could not be kept', async () => {
    const p = probed();
    // a Flutter app's own profile keeps no folder on this Mac: its requests end with it
    const read = () =>
      Promise.resolve({
        entries: [{ id: 0, method: 'GET', url: 'https://a.test/1', status: 200 }],
      });
    Object.assign(p.source, { read, stop: read });
    captures.write(p.t.device.serial, {
      via: 'dart',
      since: 5,
      bodies: true,
      handle: { via: 'dart' },
    });
    await p.look();
    await p.agent({ action: 'stop' });
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last().capturing).toBe(false);
    expect(p.last()).toMatchObject({ was: 'dart', endedBy: 'Acme Agent' });
    expect(p.last()).not.toHaveProperty('kept');
    await p.network.end();
  });

  it('leaves nothing of it behind: not where the window closed, nor where the next capture runs', async () => {
    const p = probed();
    await p.look();
    await p.agent({ action: 'stop' });
    // begun before the window looked: the list is the new capture's
    p.begin(true)();
    await p.look();
    expect(p.last()).toMatchObject({ capturing: 'probe', total: 1 });
    expect(p.folders()).toHaveLength(1);
    await p.network.end();
    // the window closed, and the agent's capture runs on: its end is the agent's alone
    await p.agent({ action: 'stop' });
    expect(p.folders()).toEqual([]);

    const q = probed();
    await q.look();
    await q.agent({ action: 'stop' });
    expect(q.folders()).toHaveLength(1);
    await q.network.end();
    expect(q.folders()).toEqual([]);
  });

  it('is said to be ended by nobody else where this window stopped it', async () => {
    const p = probed();
    await p.look();
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.last().capturing).toBe(false);
    expect(p.last()).toMatchObject({ kept: true, total: 2 });
    expect(p.last()).not.toHaveProperty('endedBy');
    expect(p.folders()).toEqual([]);
    await p.network.end();
  });
});
