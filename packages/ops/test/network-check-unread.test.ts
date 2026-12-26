import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import {
  Folder,
  folderDetail,
  readCaptured,
  type NetworkEntry,
  type NetworkHandle,
  type Side,
} from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { checkedIn } from '../src/network-check.js';
import type { ToolError } from '../src/tool.js';

const same = (text: string) => text;
const JSON_TYPE = 'application/json';

/** A capture's folder as the proxy writes one, and a check of it that waits for no more. */
function capture() {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-unread-'));
  mkdirSync(join(dir, 'bodies'));
  writeFileSync(join(dir, 'log.jsonl'), '');
  const h: NetworkHandle = { via: 'proxy', dir, log: join(dir, 'log.jsonl') };
  const folder = new Folder(dir);
  let n = 0;
  const took = (
    request: Partial<Side>,
    response: Partial<Side> & { encoding?: string },
    lines: (n: number) => void = () => undefined,
  ) => {
    n++;
    const url = `https://api.test/pay/${n}`;
    folder.line({ begin: n, at: 1_000, method: 'POST', url });
    lines(n);
    const side = (s: Partial<Side>) => ({ headers: {}, size: s.body?.length ?? 0, ...s });
    const detail = folder.keep(side(request), side(response));
    folder.line({ at: 1_100, method: 'POST', url, status: 200, bytes: 9, n, detail });
  };
  /** What the check answers, or why it is refused. */
  const check = (has: string, many: { absent?: boolean; count?: number }) =>
    checkedIn(
      { read: () => readCaptured(h), detail: (id) => folderDetail(h, id), source: 'proxy' },
      { has, timeoutMs: 1 },
      many,
      { clean: same, shownOf: (e: NetworkEntry) => e },
    ).then(
      (r) => r.data.done,
      (e: unknown) => `${(e as ToolError).code}: ${(e as ToolError).message}`,
    );
  return { folder, took, check };
}

/** A check that must find none passes on nothing it could not look in. */
describe('a check of absent', () => {
  const error = Buffer.from('{"error":"card_declined"}');
  const packed = (by: string, body: Buffer) => ({
    headers: { 'Content-Type': JSON_TYPE, 'Content-Encoding': by },
    type: JSON_TYPE,
    encoding: by,
    body,
  });

  it.each([
    ['zstd', zstdCompressSync(error)],
    ['gzip, gzip', gzipSync(gzipSync(error))],
  ])('cannot tell of an answer that came as %s', async (by, body) => {
    const { took, check } = capture();
    took({}, packed(by, body));
    expect(await check('response: error=card_declined', { absent: true })).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*was not kept, or is no text/,
    );
  });

  it('looks in one whose encoding names no packing, as its bytes are the text', async () => {
    const { took, check } = capture();
    took({}, packed('utf-8', error));
    expect(await check('response: error=card_declined', { count: 1 })).toMatch(/^found 1/);
    expect(await check('response: error=expired', { absent: true })).toMatch(/^none: /);
  });
});
