import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { callSignal, cancelled, stoppable } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { windowSends } from '../src/window-sends.js';

/**
 * A pane's Stop reaches the call made under it, and no other: a window's call carries the signal of the stoppable it is
 * made in, and one made under none, as a message of the window is, runs to its end whatever else is stopped. The signal
 * it has all the same is the debugger's, which ends a call to an app that stops in it.
 */
describe("a window's call and a pane's Stop", () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  /** A device whose link and read each wait until let go, or until the signal they were called under ends them. */
  const waiting = () => {
    const waits: { what: string; signal: AbortSignal | undefined; go: () => void }[] = [];
    const wait = (what: string) =>
      new Promise<void>((go, no) => {
        const signal = callSignal();
        waits.push({ what, signal, go });
        signal?.addEventListener('abort', () => no(cancelled(what)), { once: true });
      });
    const device = Object.assign(new FakeDevice(), {
      openUrl: () => wait('link'),
      views: async () => {
        await wait('read');
        return { truncated: false, views: [] };
      },
    });
    const told: Record<string, unknown>[] = [];
    const sends = windowSends(new ServerContext(DEFAULT_POLICY, []), device, () => ({
      tell: (m) => void told.push(m),
    }));
    const read = () => sends.call('views', 'read_screen', { views: true, raw: true });
    return { sends, told, waits, read };
  };

  it('runs a call made under no Stop to its end', async () => {
    const { waits, read } = waiting();
    const reading = read();
    await expect.poll(() => waits.length).toBe(1);
    waits[0]?.go();
    expect((await reading).answer.ok).toBe(true);
    expect(waits[0]?.signal?.aborted).not.toBe(true);
  });

  it("ends a call made under a pane's Stop at that Stop, as a client's cancel ends it", async () => {
    const { waits, read } = waiting();
    const stop = new AbortController();
    const reading = stoppable(stop.signal, read);
    await expect.poll(() => waits.length).toBe(1);
    expect(waits[0]?.signal?.aborted).toBe(false);
    stop.abort();
    const { answer } = await reading;
    expect(answer.ok).toBe(false);
    expect(answer.text).toContain('cancelled');
  });

  it("leaves a window's message that comes while another pane's Stop is under way to its end", async () => {
    const { sends, told, waits, read } = waiting();
    const stop = new AbortController();
    const swept = stoppable(stop.signal, read);
    await expect.poll(() => waits.length).toBe(1);
    expect(sends.onWindow({ op: 'control', name: 'openLink', url: 'app://screen/form' })).toBe(
      true,
    );
    await expect.poll(() => waits.map((w) => w.what)).toEqual(['read', 'link']);
    stop.abort();
    expect((await swept).answer.ok).toBe(false);
    expect(waits[1]?.signal?.aborted).not.toBe(true);
    waits[1]?.go();
    await expect
      .poll(() => told.find((m) => m.name === 'openLink' && 'ok' in m))
      .toMatchObject({ ok: true, text: 'Opened app://screen/form' });
  });
});
