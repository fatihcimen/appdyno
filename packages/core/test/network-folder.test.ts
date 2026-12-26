import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { folderDetail } from '../src/network-folder.js';
import { probeEntries } from '../src/network-log.js';

const lines = (...l: object[]) => l.map((x) => JSON.stringify(x)).join('\n');

describe("a capture's log with messages in it", () => {
  const log = lines(
    { loaded: 'dev.app', pid: 7, t: 1_000 },
    { begin: 1, at: 1_000, method: 'GET', url: 'ws://live.test/s', kind: 'ws' },
    { begin: 2, at: 1_100, method: 'GET', url: 'https://live.test/events' },
    { msg: 1, at: 1_200, dir: 'out', type: 'text', said: '7-1' },
    { msg: 1, at: 1_300, dir: 'in', type: 'binary', said: '7-1' },
    { msg: 2, at: 1_400, dir: 'in', type: 'event' },
    { msg: 1, at: 1_500, dir: 'in', type: 'text', said: '7-1' },
    {
      at: 2_000,
      method: 'GET',
      url: 'https://live.test/events',
      status: 200,
      ms: 900,
      bytes: 40,
      n: 2,
    },
    // one for a request that has ended, or that never began, counts for none
    { msg: 2, at: 2_100, dir: 'in', type: 'event' },
    { msg: 9, at: 2_100, dir: 'in', type: 'event' },
  );

  it('counts each message on its socket or stream, by its kind, and lists no message as a request', () => {
    expect(probeEntries(log, 5_000)).toEqual([
      {
        id: 0,
        at: new Date(1_000).toISOString(),
        method: 'GET',
        url: 'ws://live.test/s',
        kind: 'ws',
        ms: 4_000,
        inFlight: true,
        messages: { in: 2, out: 1, lastAt: new Date(1_500).toISOString() },
        said: '7-1',
      },
      {
        id: 1,
        at: new Date(2_000).toISOString(),
        method: 'GET',
        url: 'https://live.test/events',
        status: 200,
        ms: 900,
        bytes: 40,
        kind: 'sse',
        messages: { in: 1, out: 0, lastAt: new Date(1_400).toISOString() },
      },
    ]);
  });

  it("gives a socket's last messages from its file before it ends, and a request's own detail after", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-folder-'));
    mkdirSync(join(dir, 'bodies'));
    const h = { dir, log: join(dir, 'log.jsonl') };
    writeFileSync(h.log, log);
    const said = Array.from({ length: 205 }, (_, i) =>
      JSON.stringify({ at: 1_000 + i, dir: 'in', type: 'text', bytes: 1, text: String(i) }),
    );
    // the last half written is left out
    writeFileSync(join(dir, 'bodies', '7-1.messages.jsonl'), `${said.join('\n')}\n{"at":`);
    const open = await folderDetail(h, 0);
    expect(open?.requestHeaders).toEqual({});
    expect(open?.messages).toHaveLength(200);
    expect(open?.messages?.[0]).toEqual({
      at: new Date(1_005).toISOString(),
      dir: 'in',
      type: 'text',
      bytes: 1,
      text: '5',
    });
    expect(await folderDetail(h, 1)).toBeUndefined();
    // a name that would leave the folder is no name
    writeFileSync(
      h.log,
      lines({ begin: 1, at: 1, url: 'ws://a' }, { msg: 1, at: 2, said: '../x' }),
    );
    expect(await folderDetail(h, 0)).toBeUndefined();
  });
});

describe('a capture folder that cannot be read', () => {
  /** A folder whose log ends request 0 with its detail kept in `7-1.json`, and opens socket 1 with its messages kept. */
  const folder = () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-folder-'));
    mkdirSync(join(dir, 'bodies'));
    const h = { dir, log: join(dir, 'log.jsonl') };
    const log = lines(
      { begin: 1, at: 1_000, method: 'POST', url: 'https://api.test/pay' },
      { at: 1_100, method: 'POST', url: 'https://api.test/pay', status: 200, n: 1, detail: '7-1' },
      { begin: 2, at: 1_200, method: 'GET', url: 'ws://api.test/s', kind: 'ws' },
      { msg: 2, at: 1_300, dir: 'in', type: 'text', said: '7-2' },
    );
    return { h, log };
  };
  // a folder where a file should be is a file that cannot be read, as root too
  const unreadable = (file: string) => mkdirSync(file);

  it('refuses a log it cannot read, rather than taking it for no request', async () => {
    const { h } = folder();
    unreadable(h.log);
    await expect(folderDetail(h, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it("refuses a request's kept detail or a socket's messages it cannot read, rather than taking them for none", async () => {
    const { h, log } = folder();
    writeFileSync(h.log, log);
    unreadable(join(h.dir, 'bodies', '7-1.json'));
    unreadable(join(h.dir, 'bodies', '7-2.messages.jsonl'));
    await expect(folderDetail(h, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(folderDetail(h, 1)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses a folder gone, as a stop takes it, rather than taking it for no request', async () => {
    const { h, log } = folder();
    writeFileSync(h.log, log);
    rmSync(h.dir, { recursive: true });
    await expect(folderDetail(h, 0)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: expect.stringContaining('folder is gone') as unknown,
    });
  });

  it('takes only a file that is not there for nothing kept', async () => {
    const { h, log } = folder();
    expect(await folderDetail(h, 0)).toBeUndefined();
    writeFileSync(h.log, log);
    expect(await folderDetail(h, 0)).toBeUndefined();
    expect(await folderDetail(h, 1)).toBeUndefined();
  });
});
