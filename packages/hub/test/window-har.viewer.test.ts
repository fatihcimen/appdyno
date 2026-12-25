import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostCan, viewerBinary, ViewerProcess, type ViewerMessage } from '@appdyno/core';
import { DEFAULT_POLICY, openHar, ServerContext } from '@appdyno/ops';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runHub } from '../src/hub.js';

/**
 * A HAR opened with no device in the app's real window, kept behind: the hub, the viewer and the messages between them,
 * with no simulator, emulator or phone. A request of the file reads the same there as an agent reads it.
 */
const WAIT = { timeout: 60_000, interval: 100 };
const dir = mkdtempSync(join(tmpdir(), 'appdyno-har-viewer-'));
const before = process.env.APPDYNO_STATE_DIR;

const requests = Array.from({ length: 12 }, (_, i) => ({
  startedDateTime: new Date(Date.UTC(2026, 10, 20, 10, 0, i)).toISOString(),
  time: 20 + i,
  request: { method: 'GET', url: `https://shop.test/orders/${i}`, headers: [] },
  response: { status: i === 9 ? 500 : 200, headers: [], content: { size: 0 } },
}));

describe.runIf(hostCan('window'))('a HAR with no device, in the real window', () => {
  let link: ViewerProcess;
  let done: Promise<number>;
  const said: ViewerMessage[] = [];

  /** Every word the file's own window shows now, and none where it has none. */
  const words = async () => {
    const from = said.length;
    link.send({ op: 'snapshot', window: 'appdynoNetwork:har', file: '' });
    await vi.waitFor(
      () => expect(said.slice(from).some((m) => m.op === 'snapped')).toBe(true),
      WAIT,
    );
    return JSON.stringify(said.slice(from).find((m) => m.op === 'snapped'));
  };

  beforeAll(async () => {
    process.env.APPDYNO_STATE_DIR = dir;
    const binary = await viewerBinary();
    done = runHub(new ServerContext(DEFAULT_POLICY, []), {
      focus: false,
      behind: true,
      log: () => undefined,
      viewer: () => {
        link = new ViewerProcess(binary, ['--hub', '--behind', '--not-key']);
        link.onMessage((m) => said.push(m));
        return link;
      },
    });
    await vi.waitFor(() => expect(said.some((m) => m.op === 'ready')).toBe(true), WAIT);
  }, 300_000);

  afterAll(async () => {
    link.send({ op: 'quit' });
    await done;
    if (before === undefined) delete process.env.APPDYNO_STATE_DIR;
    else process.env.APPDYNO_STATE_DIR = before;
    rmSync(dir, { recursive: true, force: true });
  }, 60_000);

  it('lists what an agent reads of the same file, and says that the file is cut short', async () => {
    const file = join(dir, 'ci run.har');
    const whole = JSON.stringify({ log: { version: '1.2', entries: requests } });
    writeFileSync(file, whole.slice(0, -60));
    const { entries, lacks } = await openHar(file);
    expect(lacks).toBeDefined();
    expect(entries).toHaveLength(11);
    link.send({ op: 'poke', openHar: file });
    // its name is on the window a moment before the table has drawn its rows
    await vi.waitFor(async () => expect(await words()).toContain('#0'), WAIT);
    const shown = await words();
    expect(shown).toContain('ci run.har');
    for (const { id = -1 } of entries) expect(shown).toContain(`#${id}`);
    expect(shown).not.toContain('#11');
    expect(shown).toContain('The file is incomplete. Some requests may be missing.');
  }, 120_000);
});
