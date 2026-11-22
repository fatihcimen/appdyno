import { describe, expect, it } from 'vitest';
import { HelperProcess } from '../src/simhelper.js';

/** A helper that answers each request after `seconds`, by its id, as the read helper does. */
const slow = (seconds: number, firstMs?: number) =>
  new HelperProcess(
    'sh',
    [
      '-c',
      `while read -r line; do sleep ${String(seconds)}; id=$(echo "$line" | sed 's/.*"id":\\([0-9]*\\).*/\\1/'); echo "{\\"id\\":$id,\\"ok\\":true}"; done`,
    ],
    firstMs,
  );

describe('a helper process', () => {
  it('waits for the first answer of one just started as long as it is given, and for no later one past the request', async () => {
    const h = slow(0.6, 5_000);
    // the first `front` of a window, which a helper still starting answered past its 5 s
    expect(await h.call({ op: 'front' }, 200)).toMatchObject({ ok: true });
    expect(await h.call({ op: 'front' }, 200)).toEqual({ ok: false, refused: 'timeout' });
    expect(h.closed).toBe(true);
  });

  it('ends one that has given no first answer within the request, where it is given nothing more', async () => {
    const h = slow(0.6);
    expect(await h.call({ op: 'front' }, 200)).toEqual({ ok: false, refused: 'timeout' });
    expect(h.closed).toBe(true);
  });
});
