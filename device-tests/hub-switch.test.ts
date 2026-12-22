import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { viewerBinary, ViewerProcess, type ViewerMessage } from '../packages/core/src/index.js';
import { Simctl, simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { liveMirror } from '../packages/ops/src/mirror-state.js';
import { quietHost } from './helpers.js';
import { untilWithin } from './until.js';

/**
 * The hub's room between two simulators we hold (APPDYNO_IOS_UDID and APPDYNO_IOS_UDID_2; never a default), as a person
 * goes from one to the other: a device's first choice shows its picture within its time; one chosen again stands at
 * once, live, as its screen is now, and nothing is opened anew; after a run of quick choices the device chosen last
 * stands, live, and no stage is told to quit. Its real window, kept off every screen. Each booted here is shut down
 * again, and each screen put back as it was.
 */
const ids = [process.env.APPDYNO_IOS_UDID ?? '', process.env.APPDYNO_IOS_UDID_2 ?? ''];
const BOOT_MS = 180_000;
/** Both booted and listed, a quiet Mac (quietHost waits up to 5 min), then the window's own choice and its picture. */
const READY_MS = 2 * BOOT_MS + 390_000;
/** A choice's picture: the simulator's own surface, from CoreSimulator; 0.1 to 3.7 s in 1.5.1's sweep. */
const PICTURE_MS = 5_000;
/** A device chosen again: from the window's word of the choice to its word that the device stands, in one pass. */
const AGAIN_MS = 100;
/** The same from the test's poke, which waits for the window's main thread as a click would not: a sanity bound. */
const POKE_MS = 1_000;
/** Past the 5 s a stream left before its picture waits for its stage's goodbye. */
const STANDS_MS = 12_000;
/**
 * A quick simctl answer, as a list or a look: execFileSync's wait holds the event loop, and with it every timeout of
 * vitest's and each `until`'s, so one that never came held the sweep for good. Past this it is an error.
 */
const ASK_MS = 30_000;
const until = untilWithin(30_000);
const sims = new Simctl();
const booted = (id: string) =>
  execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted'], {
    encoding: 'utf8',
    timeout: ASK_MS,
  }).includes(id);
/** Booted and done booting within BOOT_MS, as READY_MS counts it, else failed by the simulator's name. */
const boot = async (id: string) => {
  const end = Date.now() + BOOT_MS;
  try {
    await sims.exec(['boot', id], BOOT_MS);
    await sims.exec(['bootstatus', id, '-b'], Math.max(end - Date.now(), 1_000));
  } catch (e) {
    throw new Error(`${id} not booted: ${e instanceof Error ? e.message : String(e)}`, {
      cause: e,
    });
  }
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const load = () => `host load ${(loadavg()[0] ?? 0).toFixed(1)} on ${String(cpus().length)} cores`;
const simctl = (...args: string[]) =>
  execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', timeout: ASK_MS }).trim();
/** How bright a picture is, 0 to 255: sips makes it 8 by 8 pixels of BMP, which holds its bytes as they are. */
const brightness = (png: string) => {
  const bmp = `${png}.bmp`;
  execFileSync('sips', ['-s', 'format', 'bmp', '-z', '8', '8', png, '--out', bmp], {
    stdio: 'ignore',
  });
  const b = readFileSync(bmp);
  rmSync(bmp, { force: true });
  const step = b.readUInt16LE(28) / 8;
  let sum = 0;
  let n = 0;
  for (let i = b.readUInt32LE(10); i + 2 < b.length; i += step, n++)
    sum += (b.readUInt8(i) + b.readUInt8(i + 1) + b.readUInt8(i + 2)) / 3;
  return sum / Math.max(n, 1);
};
const sorted = (ms: number[]) => {
  const all = [...ms].sort((a, b) => a - b);
  return `${ms.join(' ')}; p50 ${String(all[Math.floor(all.length / 2)])}, most ${String(all.at(-1))}`;
};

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
        told.find((m) => m.op === 'hub' && m.action === 'select' && m.serial === id && m.at >= from)
          ?.at,
        sent.find(
          (m) => m.op === 'status' && m.state === 'connecting' && m.stage === id && m.at >= from,
        )?.at,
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
          await boot(id);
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
      // Simctl's own, each step of it bounded in time
      for (const id of bootedHere) await sims.shutdown(id);
    }, BOOT_MS);

    it("shows a device's first choice within its time", async () => {
      // the one the window did not choose by itself: its stream opens now; the other's picture came before the clock
      const id = (ownChoice() === ids[0] ? ids[1] : ids[0]) ?? '';
      const from = Date.now();
      choose(id);
      await pictureWithin(id, from, from - 500);
      // where its time went: the window's word to the hub, the session's Connecting, its stream's attach, the first
      // picture, each from the one before it
      console.log(`a first choice, ms: ${stepsOf(id, from)}; ${load()}`);
    }, 60_000);

    it('stands a device chosen again at once, live, and opens nothing anew', async () => {
      await pause(1_000);
      const begun = Date.now();
      const again: number[] = [];
      const poked: number[] = [];
      // the first choice's device stands: each choice is of the one left at the choice before, kept ready since
      const order = ownChoice() === ids[0] ? ids : [ids[1], ids[0]];
      for (let k = 0; k < 10; k++) {
        const id = order[k % 2] ?? '';
        const from = Date.now();
        choose(id);
        await pictureWithin(id, from, from - 500);
        const select = told.find(
          (m) => m.op === 'hub' && m.action === 'select' && m.serial === id && m.at >= from,
        );
        const stood = pictureAfter(id, from)?.at ?? 0;
        again.push(stood - (select?.at ?? from));
        poked.push(stood - from);
        await pause(1_000);
      }
      console.log(
        `a choice again, select to standing, ms: ${sorted(again)}; poke to standing, ms: ${sorted(poked)}; ${load()}`,
      );
      // a choice again asks the hub for nothing: no stream opened, no Connecting, no goodbye
      const asked = sent.filter(
        (m) => m.at >= begun && ['attach', 'quit', 'detach'].includes(String(m.op)),
      );
      const connecting = sent.filter(
        (m) => m.at >= begun && m.op === 'status' && m.state !== 'live',
      );
      expect({ asked, connecting }).toEqual({ asked: [], connecting: [] });
      expect(Math.max(...again)).toBeLessThanOrEqual(AGAIN_MS);
      expect(Math.max(...poked)).toBeLessThanOrEqual(POKE_MS);
      for (const id of ids) expect(liveMirror(id)?.status.state).toBe('live');
    }, 120_000);

    it('stands a device chosen again with its screen as it is now, changed while it was kept', async () => {
      // Settings is white in light and black in dark; the device left takes the other look while it is out of sight
      const [shown, kept] = ids as [string, string];
      for (const id of ids) simctl('launch', id, 'com.apple.Preferences');
      const was = simctl('ui', kept, 'appearance');
      const now = was === 'dark' ? 'light' : 'dark';
      const looks = (look: string, b: number) => (look === 'dark' ? b < 100 : b > 150);
      let n = 0;
      const file = () => join(tmpdir(), `appdyno-switch-${String(process.pid)}-${String(++n)}.png`);
      /** The device's own screen, as simctl reads it. */
      const ownScreen = () => {
        const f = file();
        simctl('io', kept, 'screenshot', f);
        const b = brightness(f);
        rmSync(f, { force: true });
        return b;
      };
      /** The kept device chosen again, and its screen as the window shows it `at` ms after it stands, each read once. */
      const chosenAgain = async (at: number[]) => {
        const from = Date.now();
        choose(kept);
        await pictureWithin(kept, from, from - 500);
        const stood = Date.now();
        const asked: string[] = [];
        for (const ms of at) {
          await pause(Math.max(0, stood + ms - Date.now()));
          const ask = { op: 'snapshot' as const, stage: kept, file: file(), screen: true };
          link.send(ask);
          asked.push(ask.file);
        }
        const seen: number[] = [];
        for (const f of asked) {
          await until('its screen written', () =>
            told.some((m) => m.op === 'snapped' && m.file === f && m.ok),
          );
          seen.push(Math.round(brightness(f)));
          rmSync(f, { force: true });
        }
        return seen;
      };
      try {
        choose(shown);
        await pause(2_000);
        simctl('ui', kept, 'appearance', now);
        // a simulator can take seconds to draw a new look: the choice waits until the device's own screen has it
        await until(`${kept} drawn ${now}`, () => looks(now, ownScreen()), 20_000);
        const [seen = -1] = await chosenAgain([0]);
        console.log(`a device chosen again, ${now}: brightness ${seen.toFixed(0)}`);
        expect(now === 'dark' ? seen < 100 : seen > 150).toBe(true);
        // chosen before the device draws its look back, the window shows each picture it draws: never one older
        choose(shown);
        await pause(2_000);
        simctl('ui', kept, 'appearance', was);
        await pause(2_000);
        const reads = await chosenAgain([0, 30, 100, 500, 2_000]);
        const back = reads.filter(
          (b, i) =>
            i > 0 && (was === 'dark' ? b - (reads[i - 1] ?? b) : (reads[i - 1] ?? b) - b) > 5,
        );
        console.log(
          `a device chosen again as it draws ${was}, brightness at +0, 30, 100, 500, 2000 ms: ${reads.join(' ')}`,
        );
        expect({ reads, back }).toEqual({ reads, back: [] });
      } finally {
        simctl('ui', kept, 'appearance', was);
        for (const id of ids) simctl('terminate', id, 'com.apple.Preferences');
      }
    }, 90_000);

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
