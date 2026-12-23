import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import {
  isAlive,
  viewerBinary,
  ViewerProcess,
  type ViewerMessage,
} from '../packages/core/src/index.js';
import { Simctl, simulatorProvider } from '../packages/driver-apple/src/index.js';
import { DEFAULT_POLICY, ServerContext } from '../packages/ops/src/index.js';
import { runHub } from '../packages/hub/src/index.js';
import { liveMirror } from '../packages/ops/src/mirror-state.js';
import { untilWithin } from './until.js';

/**
 * `appdyno hub` on a simulator we hold and have shut down (APPDYNO_IOS_UDID; never a default): its real window, kept off
 * every screen, driven by its own buttons. A window it opens is a process of its own, from what is built, so build first.
 * APPDYNO_SHOTS names a folder for pictures of it.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const main = join(import.meta.dirname, '../packages/appdyno/dist/main.js');
const BOOT_MS = 180_000;
/** A simctl that hangs ends here, not with the sweep. */
const BOUNDED = { stdio: 'ignore', timeout: BOOT_MS } as const;
const WINDOW_MS = 120_000;
const MADE = 'appdyno-hub-made';
/** Only ours, unless a picture is to show the Mac's whole list: nothing else here is pressed. */
const WHOLE = process.env.APPDYNO_HUB_ALL === '1';

/**
 * A quick simctl answer, as a list: execFileSync's wait holds the event loop, and with it every timeout of vitest's and
 * each `until`'s, so one that never came held the sweep for good. Past this it is an error.
 */
const ASK_MS = 30_000;

const until = untilWithin(30_000);
const simctl = new Simctl();

const booted = () =>
  execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted'], {
    encoding: 'utf8',
    timeout: ASK_MS,
  }).includes(udid);

describe.runIf(udid)('the hub', () => {
  const told: ViewerMessage[] = [];
  const sent: Record<string, unknown>[] = [];
  let link: ViewerProcess;
  let done: Promise<number>;
  const press = (name: string) => link.send({ op: 'poke', id: udid, press: name });
  const listed = () => {
    const list = sent.findLast((m) => m.op === 'hub')?.devices;
    return (list as { id: string; state: string; mirrored: boolean }[] | undefined)?.find(
      (d) => d.id === udid,
    );
  };
  const picture = async (name: string) => {
    const shots = process.env.APPDYNO_SHOTS;
    if (!shots) return;
    link.send({ op: 'snapshot', file: join(shots, `hub-${name}.png`) });
    await new Promise((r) => setTimeout(r, 1_000));
  };

  /** Booted as the other suites of a sweep leave it: shut down here, and booted again at the end. */
  let wasBooted = false;

  beforeAll(async () => {
    wasBooted = booted();
    if (wasBooted) {
      await simctl.shutdown(udid);
      await until('a stopped simulator', () => !booted(), BOOT_MS);
    }
    const look = process.env.APPDYNO_HUB_LOOK ?? 'dark';
    link = new ViewerProcess(await viewerBinary(), ['--hub', '--behind', '--appearance', look]);
    link.onMessage((m) => told.push(m));
    const send = link.send.bind(link);
    link.send = (m) => {
      sent.push(m);
      send(m);
    };
    const policy = WHOLE ? DEFAULT_POLICY : { ...DEFAULT_POLICY, devices: new RegExp(`^${udid}$`) };
    const ctx = new ServerContext(policy, [simulatorProvider()], {
      mirrorCommand: [process.execPath, main, 'mirror'],
    });
    done = runHub(ctx, { focus: false, behind: true, log: () => undefined, viewer: () => link });
    // a press on a device the window does not list yet lands nowhere, and the boot it asked for is waited for in vain
    await until('the hub to list it', () => listed() !== undefined);
  }, BOOT_MS + 60_000);

  afterAll(
    async () => {
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- unset where beforeAll failed
      link?.kill();
      await done;
      // it outlives the hub by design: one a failed test left open mirrored the simulator under the suites after it
      const left = liveMirror(udid);
      if (left && left.pid !== process.pid) process.kill(left.pid);
      // as it was found: a sweep's later suites need it booted
      if (!wasBooted) {
        if (booted()) await simctl.shutdown(udid);
        return;
      }
      // booted again until it stays so: one booted here went off once more some seconds later, and the suite after
      // it then booted it in its own time, and measured in that boot's load
      const end = Date.now() + BOOT_MS;
      let said = '';
      // each ask ends with the time left, where a bootstatus that never returned held the sweep for good
      const ask = (args: string[]) =>
        simctl.exec(args, Math.max(end - Date.now(), 1_000)).catch((e: unknown) => {
          said = e instanceof Error ? e.message : String(e);
        });
      for (let stood = 0; stood < 20_000 && Date.now() < end;) {
        if (booted()) stood += 2_000;
        else {
          stood = 0;
          // one still shutting down refuses a boot: the next turn asks again
          await ask(['boot', udid]);
          await ask(['bootstatus', udid, '-b']);
        }
        await new Promise((r) => setTimeout(r, 2_000));
      }
      expect(
        booted(),
        `the simulator booted again as it was found; ${said || 'simctl refused nothing'}`,
      ).toBe(true);
      // no wait for the boot's load here: only suites that restart a device come after this one in a sweep, and each
      // that measures waits for a quiet Mac itself, as lifecycle's boot anew does next (scripts/device-suites.mjs)
    },
    2 * BOOT_MS + 5 * 60_000,
  );

  it(
    'starts a simulator, opens a window of its own on it, closes that and stops it',
    async () => {
      await picture('stopped');
      press('power');
      await until('a booted simulator', booted, BOOT_MS);
      await until('the list to say so', () => listed()?.state === 'running', WINDOW_MS);
      press('window');
      // the device stood in the hub's own window until then
      await until(
        'a window',
        () => {
          const own = liveMirror(udid);
          return own?.pid !== process.pid && own?.status.state === 'live';
        },
        WINDOW_MS,
      );
      const window = liveMirror(udid);
      assert(window);
      expect(window.pid).not.toBe(process.pid);
      await until('the list to say so', () => listed()?.mirrored === true, WINDOW_MS);
      await picture('open');
      // Open in New Window again only brings it forward: the room's Close That Window closes it
      press('power');
      await until('the window to close', () => !isAlive(window), WINDOW_MS);
      await until('the list to say so', () => listed()?.mirrored === false, WINDOW_MS);
      press('power');
      await until('a stopped simulator', () => !booted(), BOOT_MS);
    },
    2 * (BOOT_MS + WINDOW_MS),
  );

  // under an allow list, as a sweep runs the hub, the sheet refuses: the hub's unit tests and its self-test hold that
  it.runIf(WHOLE)(
    'makes a new simulator from what this Mac has, by its sheet',
    async () => {
      const named = () =>
        execFileSync('xcrun', ['simctl', 'list', 'devices', '-j'], {
          encoding: 'utf8',
          timeout: ASK_MS,
        }).includes(MADE);
      expect(named()).toBe(false);
      link.send({ op: 'poke', ask: 'simulator' });
      await new Promise((r) => setTimeout(r, 2_000));
      await picture('new');
      link.send({ op: 'poke', press: 'create', name: MADE });
      try {
        await until('the new simulator', named, WINDOW_MS);
      } finally {
        if (named()) execFileSync('xcrun', ['simctl', 'delete', MADE], BOUNDED);
      }
      expect(named()).toBe(false);
    },
    2 * WINDOW_MS,
  );
});
