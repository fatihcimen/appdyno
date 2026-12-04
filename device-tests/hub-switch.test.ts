import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { viewerBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { liveMirror } from '../packages/ops/src/mirror-state.js';
import { untilWithin } from './until.js';

/**
 * The hub's room between two simulators we hold (APPDYNO_IOS_UDID and APPDYNO_IOS_UDID_2; never a default), as a person
 * goes from one to the other: each choice's picture within its time, and after a run of quick choices the device chosen
 * last stands, live, past the time a stream left before its picture took to send its quit. Its real window, kept off
 * every screen. Each booted here is shut down again.
 */
const ids = [process.env.APPDYNO_IOS_UDID ?? '', process.env.APPDYNO_IOS_UDID_2 ?? ''];
const BOOT_MS = 180_000;
/** A choice's picture: a simulator's stream is a helper's to start, under a second on this Mac. */
const PICTURE_MS = 5_000;
/** Past the 5 s a stream left before its picture waits for its stage's goodbye. */
const STANDS_MS = 12_000;
const until = untilWithin(30_000);
const booted = (id: string) =>
  execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted'], { encoding: 'utf8' }).includes(id);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.runIf(ids.every(Boolean) && ids[0] !== ids[1])(
  "the hub's room between two simulators",
  () => {
    const told: (ViewerMessage & { at: number })[] = [];
    const sent: (Record<string, unknown> & { at: number })[] = [];
    let link: ViewerProcess;
    let done: Promise<number>;
    const bootedHere: string[] = [];
    const choose = (id: string) => link.send({ op: 'poke', id });
    const pictureAfter = (id: string, from: number) =>
      told.find((m) => m.op === 'first' && m.stage === id && m.at >= from);

    beforeAll(async () => {
      for (const id of ids)
        if (!booted(id)) {
          bootedHere.push(id);
          execFileSync('xcrun', ['simctl', 'boot', id]);
          execFileSync('xcrun', ['simctl', 'bootstatus', id, '-b'], { stdio: 'ignore' });
        }
      link = new ViewerProcess(await viewerBinary(), ['--hub', '--behind', '--appearance', 'dark']);
      link.onMessage((m) => told.push({ ...m, at: Date.now() }));
      const send = link.send.bind(link);
      link.send = (m) => {
        sent.push({ ...m, at: Date.now() });
        send(m);
      };
      const policy = { ...DEFAULT_POLICY, devices: new RegExp(`^(${ids.join('|')})$`) };
      const ctx = new ServerContext(policy, [simulatorProvider()]);
      done = runHub(ctx, { focus: false, behind: true, log: () => undefined, viewer: () => link });
      await until('both in the list, running', () => {
        const list = sent.findLast((m) => m.op === 'hub' && m.devices)?.devices as
          { id: string; state: string }[] | undefined;
        return ids.every((id) => list?.find((d) => d.id === id)?.state === 'running');
      });
    }, 2 * BOOT_MS);

    afterAll(async () => {
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
      link?.kill();
      await done;
      for (const id of bootedHere) execFileSync('xcrun', ['simctl', 'shutdown', id]);
    }, BOOT_MS);

    it('shows each device chosen within its time, one after the other', async () => {
      const took: number[] = [];
      for (let k = 0; k < 10; k++) {
        const id = ids[k % 2] ?? '';
        const from = Date.now();
        choose(id);
        await until(`${id}'s picture`, () => pictureAfter(id, from) !== undefined, PICTURE_MS);
        took.push((pictureAfter(id, from)?.at ?? 0) - from);
        await pause(1_000);
      }
      const sorted = [...took].sort((a, b) => a - b);
      console.log(
        `a choice to its picture, ms: ${took.join(' ')}; p50 ${String(sorted[5])}, most ${String(sorted.at(-1))}`,
      );
    }, 120_000);

    it('keeps the device chosen last live after quick choices, with no quit of its stage', async () => {
      // a choice each 150 ms: each device is left before its picture, and chosen again inside 5 s
      for (let k = 0; k < 20; k++) {
        choose(ids[k % 2] ?? '');
        await pause(150);
      }
      const last = ids[0] ?? '';
      const from = Date.now();
      choose(last);
      await until(`${last}'s picture`, () => pictureAfter(last, from) !== undefined, PICTURE_MS);
      const shown = pictureAfter(last, from)?.at ?? 0;
      await pause(STANDS_MS);
      const quits = sent.filter((m) => m.op === 'quit' && m.stage === last && m.at > shown);
      // what its session told the window of it from then: connecting again, waiting or stopped
      const ends = sent.filter(
        (m) => m.op === 'status' && m.stage === last && m.at > shown && m.state !== 'live',
      );
      expect({ quits, ends }).toEqual({ quits: [], ends: [] });
      expect(liveMirror(last)?.status.state).toBe('live');
    }, 120_000);
  },
);
