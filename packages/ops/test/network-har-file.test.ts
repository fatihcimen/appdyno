import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  renameSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openHar } from '../src/network-har-file.js';

const write = (text: string) => {
  const path = join(mkdtempSync(join(tmpdir(), 'appdyno-har-file-')), 'a.har');
  writeFileSync(path, text);
  return path;
};
const entry = (n: number, text = `{"n":${n}}`) => ({
  _id: n,
  request: { method: 'GET', url: `https://a.test/${n}` },
  response: { status: 200, content: { text } },
});

describe('one request of an open HAR file', () => {
  it('is read from where it stands, whatever lies before it and where the file is cut into chunks', async () => {
    // letters of two and four bytes and braces in strings, over several of the chunks a file is read in
    const long = (n: number) => JSON.stringify({ n, said: 'şğ🐉{"}\\"['.repeat(1500 + n * 137) });
    const entries = [0, 1, 1, 2, 3, 4, 5, 6, 7].map((n) => entry(n, long(n)));
    const har = write(
      `{"log": {"comment": "entriesğ", "entries" : ${JSON.stringify(entries, null, 1)}, "pages": [{}]}}`,
    );
    const open = await openHar(har);
    expect(open.ids).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const id of [7, 0, 2, 5, 1, 3, 6, 4]) {
      const one = await open.whole(id);
      expect(one?.entry).toMatchObject({ id, url: `https://a.test/${id}` });
      expect(one?.detail.responseBody).toBe(long(id));
    }
    expect(await open.whole(8)).toBeUndefined();
  });

  it('costs nothing of what stands before it, so the last of many is read as fast as the first', async () => {
    const har = write(JSON.stringify({ log: { entries: [0, 1, 2].map((n) => entry(n)) } }));
    // written over at its own time, so that it reads as the file it was
    utimesSync(har, 1_000, 1_000);
    const open = await openHar(har);
    const bytes = readFileSync(har);
    const to = openSync(har, 'r+');
    writeSync(to, Buffer.alloc(bytes.indexOf('"_id":2') - 1, 0x20), 0, undefined, 0);
    closeSync(to);
    utimesSync(har, 1_000, 1_000);
    expect((await open.whole(2))?.detail.responseBody).toBe('{"n":2}');
    // and where the file holds it no more there is none, rather than another's
    expect(await open.whole(0)).toBeUndefined();
  });

  it('is refused once the file is another, as its place there is another request’s', async () => {
    const file = (status: number, on: string) =>
      JSON.stringify({
        log: { entries: [{ ...entry(1), response: { status, content: { text: on } } }] },
      });
    const said = /changed while it was read$/;
    // of one size, as a refused payment and the one taken after it: put in its place, and written over it
    const put = write(file(401, 'A'));
    const [one, over] = [await openHar(put), write(file(401, 'A'))];
    const other = `${put}.new`;
    writeFileSync(other, file(201, 'B'));
    renameSync(other, put);
    await expect(one.whole(0)).rejects.toThrow(said);
    expect(one.unchanged).toThrow(said);
    const two = await openHar(over);
    expect(two.unchanged).not.toThrow();
    writeFileSync(over, file(201, 'B'));
    await expect(two.whole(0)).rejects.toThrow(said);
    // opened again it is read as it stands
    expect((await (await openHar(over)).whole(0))?.entry.status).toBe(201);
  });
});
