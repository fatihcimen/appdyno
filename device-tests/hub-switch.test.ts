import { execFileSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { viewerBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { liveMirror } from '../packages/ops/src/mirror-state.js';
import { quietHost } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * The hub's room between two simulators we hold (APPDYNO_IOS_UDID and APPDYNO_IOS_UDID_2; never a default), as a person
 * goes from one to the other: each choice's picture within its time, and after a run of quick choices the device chosen
 * last stands, live, past the time a stream left before its picture took to send its quit. Its real window, kept off
 * every screen. Each booted here is shut down again.
 */
const ids = [process.env.APPDYNO_IOS_UDID ?? '', process.env.APPDYNO_IOS_UDID_2 ?? ''];
const BOOT_MS = 180_000;
/** Both booted and listed, a quiet Mac (quietHost waits up to 5 min), then the window's own choice and its picture. */
const READY_MS = 2 * BOOT_MS + 390_000;
/** A choice's picture: the simulator's own surface, from CoreSimulator; 0.1 to 3.7 s in 1.5.1's sweep. */
const PICTURE_MS = 5_000;
/** Past the 5 s a stream left before its picture waits for its stage's goodbye. */
const STANDS_MS = 12_000;
const until = untilWithin(30_000);
const booted = (id: string) =>
  execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted'], { encoding: 'utf8' }).includes(id);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const load = () => `host load ${(loadavg()[0] ?? 0).toFixed(1)} on ${String(cpus().length)} cores`;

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
    /** The device the window chose by itself, the first running one it listed: one chosen again opens nothing anew. */
    const ownChoice = () => {
      for (const m of told) if (m.op === 'hub' && m.action === 'select') return m.serial ?? '';
      return undefined;
    };
    /** A choice's time, step by step: what the window told the hub, then what the hub told the window, then its picture. */
    const stepsOf = (id: string, from: number) => {
      const at = [
        told.find((m) => m.op === 'hub' && m.action === 'select' && m.serial === id && m.at >= from)?.at,
        sent.find((m) => m.op === 'status' && m.state === 'connecting' && m.stage === id && m.at >= from)?.at,
        sent.find((m) => m.op === 'attach' && m.stage === id && m.at >= from)?.at,
        pictureAfter(id, from)?.at,
      ];
      let before = from;
      const [select = '', connecting = '', attach = '', first = ''] = at.map((t) => {
        if (t === undefined) return '-';
        const gap = String(t - before);
        before = t;
        return gap;
      });
      return `${id.slice(0, 4)} select ${select} connecting ${connecting} attach ${attach} first ${first}`;
    };
    /** What went between the window and the hub from `begun` on, to see where a choice stood. */
    const timeline = (begun: number) => {
      const word = (v: unknown) => (typeof v === 'string' ? v : '');
      const line = (who: string, m: Record<string, unknown> & { at: number }) =>
        `${String(m.at - begun)} ${who} ${word(m.op)} ${(word(m.stage) || word(m.id) || word(m.serial)).slice(0, 4)} ${word(m.state)}`;
      return [
        ...sent.filter((m) => m.at >= begun && m.op !== 'hub').map((m) => line('hub→', m)),
        ...told
          .filter((m) => m.at >= begun && m.op !== 'stats')
          .map((m) => line('←win', m as unknown as Record<string, unknown> & { at: number })),
      ]
        .sort((a, b) => Number(a.split(' ')[0]) - Number(b.split(' ')[0]))
        .join('\n');
    };
    /** A choice's picture in its time, else what went between window and hub from `begun` on, and the load. */
    const pictureWithin = (id: string, from: number, begun: number) =>
      until(`${id}'s picture`, () => !!pictureAfter(id, from), PICTURE_MS).catch((e: unknown) => {
        console.log(`${timeline(begun)}\n${load()}`);
        throw e;
      });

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
      // a simulator booted here starts its services for a minute or more after bootstatus, and a choice timed in that
      // took over 5 s on a Mac at a load of 300
      await quietHost();
      // the window opens by itself on the first running device it lists, and stands still before anything is timed: by
      // now its picture has come, however long the quiet took
      await until("the window's own choice", () => ownChoice() !== undefined);
      const own = ownChoice() ?? '';
      if (ids.includes(own)) await until(`${own}'s picture`, () => !!pictureAfter(own, 0));
    }, READY_MS);

    afterAll(async () => {
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
      link?.kill();
      await done;
      for (const id of bootedHere) execFileSync('xcrun', ['simctl', 'shutdown', id]);
    }, BOOT_MS);

    it('shows each device chosen within its time, one after the other', async () => {
      const took: number[] = [];
      const steps: string[] = [];
      // each choice opens a device not standing already: a choice of the one the window chose by itself asks the hub
      // nothing, and its picture came before the clock started, once the quiet was waited for
      const order = ownChoice() === ids[0] ? [ids[1], ids[0]] : ids;
      for (let k = 0; k < 10; k++) {
        const id = order[k % 2] ?? '';
        const from = Date.now();
        choose(id);
        await pictureWithin(id, from, from - 500);
        took.push((pictureAfter(id, from)?.at ?? 0) - from);
        steps.push(stepsOf(id, from));
        await pause(1_000);
      }
      // where each choice's time went: the window's word to the hub, the session's Connecting, its stream's attach, the
      // first picture, each from the one before it
      console.log(`each choice, ms: ${steps.join('; ')}`);
      const sorted = [...took].sort((a, b) => a - b);
      console.log(
        `a choice to its picture, ms: ${took.join(' ')}; p50 ${String(sorted[5])}, most ${String(sorted.at(-1))}; ${load()}`,
      );
      // how long the window said Connecting for each: the word a person sees while they switch
      const said = sent.filter((m) => m.op === 'status');
      const connecting = said.flatMap((m, i) => {
        if (m.state !== 'connecting') return [];
        const next = said.slice(i + 1).find((x) => x.stage === m.stage);
        return next
          ? [`${String(next.at - m.at)}${next.state === 'live' ? '' : `→${String(next.state)}`}`]
          : [];
      });
      console.log(`Connecting shown, ms: ${connecting.join(' ')}`);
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
      // what went between the window and the hub from the quick choices on, where it does not come
      await pictureWithin(last, from, from - 3_500);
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
