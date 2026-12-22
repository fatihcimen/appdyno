import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  folderDetail,
  probeEntries,
  readLog,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkHandle,
} from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { checkedIn, searched } from '../src/network-check.js';
import { ownProxy } from '../src/network-own.js';

/** Each file read, by its path, as a capture's log is read once for many requests. */
const reads = vi.hoisted(() => [] as string[]);
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  const readFile = ((path: string, ...rest: unknown[]) => {
    reads.push(path);
    return (fs.readFile as (...a: unknown[]) => Promise<unknown>)(path, ...rest);
  }) as typeof fs.readFile;
  return { ...fs, readFile };
});

const lines = (...l: object[]) => l.map((x) => JSON.stringify(x)).join('\n');

/** A capture's folder as the proxy keeps it: `n` POSTs ended, each with its detail kept in a file of its own. */
function folder(n: number) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-folder-'));
  mkdirSync(join(dir, 'bodies'));
  const h: NetworkHandle = { via: 'proxy', dir, log: join(dir, 'log.jsonl') };
  const log = Array.from({ length: n }, (_, i) =>
    lines(
      { begin: i + 1, at: 1_000 + i, method: 'POST', url: `https://api.test/pay/${i}` },
      {
        at: 1_100 + i,
        method: 'POST',
        url: `https://api.test/pay/${i}`,
        status: 200,
        n: i + 1,
        detail: `7-${i + 1}`,
      },
    ),
  );
  writeFileSync(String(h.log), log.join('\n'));
  for (let i = 0; i < n; i++)
    writeFileSync(
      join(dir, 'bodies', `7-${i + 1}.json`),
      JSON.stringify({ requestHeaders: {}, responseHeaders: {}, requestBody: `amount=${i}` }),
    );
  const read = async () => probeEntries(await readLog(h));
  return { h, dir, read };
}

const same = (text: string) => text;
const told = { clean: same, shownOf: (e: NetworkEntry) => e };

describe('a check of a capture kept in a folder', () => {
  it('fails where a body it looks in cannot be read, rather than passing on none found', async () => {
    const { h, dir, read } = folder(1);
    // a folder where the file should be: one that cannot be read, as root too
    const body = join(dir, 'bodies', '7-1.json');
    rmSync(body);
    mkdirSync(body);
    const detail = (id: number) => folderDetail(h, id);
    await expect(
      checkedIn(
        { read, detail, source: 'proxy' },
        { has: 'token=s3cr3t', timeoutMs: 1 },
        { absent: true },
        told,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('reads its log once for many requests, not once for each', async () => {
    const { h, read } = folder(5);
    const entries = await read();
    // as `capture_network` reads appdyno's proxy's capture: many at once where the way reads many so
    const detail = Object.assign((id: number) => ownProxy.detail(h, id), {
      many: (ids: number[]) => ownProxy.detailMany(h, ids),
    });
    reads.length = 0;
    const { asked } = await searched({ entries }, detail, {}, 'amount=3');
    expect([...asked.among]).toEqual([3]);
    expect(reads.filter((p) => p === h.log)).toHaveLength(1);
  });
});

describe('a check that waits', () => {
  it('reads a request that has ended once, not again at each look', async () => {
    const entries: NetworkEntry[] = [0, 1].map((id) => ({
      id,
      method: 'POST',
      url: `https://api.test/pay/${id}`,
      status: 200,
      ms: 10,
    }));
    const asked: number[] = [];
    const detail = (id: number) => {
      asked.push(id);
      return Promise.resolve<NetworkDetail>({
        requestHeaders: {},
        responseHeaders: {},
        requestBody: 'amount=1',
      });
    };
    await checkedIn(
      { read: () => Promise.resolve(entries), detail, source: 'probe' },
      { has: 'token=s3cr3t', timeoutMs: 600 },
      { absent: true },
      told,
    );
    expect(asked).toEqual([0, 1]);
  });
});
