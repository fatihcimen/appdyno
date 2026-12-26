import { mkdtempSync, readFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { opsOn, SIM_FIXTURE, ok } from './helpers.js';
import {
  launchdFiles,
  leanListOf,
  must,
  Simctl,
  simulatorProvider,
  type LeanAsk,
} from './workspace.js';

/**
 * A simulator appdyno makes is lean before its first boot, and drives as any other. Two are made here of the newest
 * runtime installed that runs the model and has a lean list, named appdyno-leanlane-*: a full one, booted to its first
 * screenshot and deleted, then a lean one, whose jobs are read off in launchd's store before it boots and by its
 * launchctl after, then shot, tapped, typed into, pushed to with the banner tapped, and its log read, over the tools,
 * then booted again, still lean, and once more with one feature turned on; then it is deleted too, store and all. The two times from create to first screenshot
 * are printed side by side. Runs with APPDYNO_IOS_UDID set, for a Mac with simulators; no other simulator is touched. A
 * Mac with no runtime that has a list, as one whose Xcode brought only a newer iOS, skips it and says why.
 */
const RUN = process.env.APPDYNO_IOS_UDID ?? '';
const MODEL = 'iPhone 17 Pro';
const APP = 'dev.appdyno.fixture';
const LONG_MS = 600_000;

/** An iOS runtime as simctl lists it. */
type Runtime = {
  identifier: string;
  version: string;
  platform?: string;
  isAvailable?: boolean;
  supportedDeviceTypes?: { name: string }[];
};

/** The newest iOS runtime installed here that runs the model and has a lean list, or why there is none. */
async function newestLean(): Promise<{ runtime?: string; why: string }> {
  const { runtimes } = JSON.parse(await new Simctl().exec(['list', 'runtimes', '-j'])) as {
    runtimes: Runtime[];
  };
  const ios = runtimes.filter(
    (r) =>
      r.platform === 'iOS' &&
      r.isAvailable !== false &&
      r.supportedDeviceTypes?.some((t) => t.name === MODEL),
  );
  const order = (r: Runtime) =>
    r.version
      .split('.')
      .map((n) => n.padStart(4, '0'))
      .join('.');
  const [newest] = ios
    .filter((r) => leanListOf(r.identifier))
    .sort((a, b) => order(b).localeCompare(order(a)));
  const versions = ios.map((r) => r.version).join(', ') || 'none';
  return {
    ...(newest && { runtime: newest.identifier }),
    why: `no iOS runtime here that runs the ${MODEL} has a lean list: ${versions}`,
  };
}

const LEAN = RUN ? await newestLean() : { why: 'APPDYNO_IOS_UDID is not set' };
// said in the run's output too: a reporter lists no reason for a skip in a file that passed
if (RUN && !LEAN.runtime) console.log(`lean.simulator skips: ${LEAN.why}`);

describe.skipIf(!LEAN.runtime)('a lean simulator', () => {
  const simctl = new Simctl();
  const simulators = must(simulatorProvider().virtual, "the simulators' maker");
  const shots = mkdtempSync(join(tmpdir(), 'appdyno-lean-'));
  const made: string[] = [];
  const times: string[] = [];
  let lean = '';

  const gone = async (id: string) => {
    await simulators.shutdown(id).catch(() => undefined);
    await must(simulators.remove?.(id), 'remove');
  };
  const storeOf = (id: string) =>
    readFileSync(
      join(launchdFiles.folder, `com.apple.CoreSimulator.SimDevice.${id}`, 'disabled.plist'),
      'utf8',
    );
  /** The jobs off, as its own launchctl says. */
  const disabledOn = (id: string) =>
    simctl.exec(['spawn', id, 'launchctl', 'print-disabled', 'system']);
  const off = (job: string) => new RegExp(`"${job.replaceAll('.', '\\.')}" => disabled`);
  const LISTED = [
    'com.apple.chronod',
    'com.apple.PosterBoard',
    'com.apple.healthd',
    'com.apple.email.maild',
  ];
  afterAll(async () => {
    for (const id of made) await gone(id);
    process.stderr.write(
      `--- create to first screenshot, ${MODEL}, load ${loadavg()[0]?.toFixed(1) ?? '?'}\n${times.join('\n')}\n`,
    );
  }, 240_000);

  /** Made, booted and shot once, each step timed from the create. */
  const toFirstShot = async (kind: 'lean' | 'full') => {
    const start = Date.now();
    const id = await must(
      simulators.create?.({
        name: `appdyno-leanlane-${kind}-${String(process.pid)}`,
        model: MODEL,
        system: LEAN.runtime ?? '',
        full: kind === 'full',
      }),
      'create',
    );
    made.push(id);
    const created = Date.now();
    // written before it ever booted
    if (kind === 'lean') expect(storeOf(id)).toContain('<key>com.apple.chronod</key>\n\t<true/>');
    await simulators.boot(id);
    const booted = Date.now();
    await simctl.exec(['io', id, 'screenshot', join(shots, `${kind}.png`)]);
    const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
    times.push(
      `${kind}: ${s(Date.now() - start)} (create ${s(created - start)}, boot ${s(booted - created)}, screenshot ${s(Date.now() - booted)})`,
    );
    return id;
  };

  it(
    'a full one, made beside it, boots to its first screenshot with nothing off',
    async () => {
      const id = await toFirstShot('full');
      expect(await disabledOn(id)).not.toMatch(off('com.apple.chronod'));
      await gone(id);
      made.splice(made.indexOf(id), 1);
    },
    LONG_MS,
  );

  it(
    "is made with the list off in launchd's store, which launchd honours at its first boot",
    async () => {
      lean = await toFirstShot('lean');
      const disabled = await disabledOn(lean);
      for (const job of LISTED) expect(disabled).toMatch(off(job));
      // kept on, as the simulator needs them
      for (const job of ['suggestd', 'gamed', 'assistantd', 'ScreenTimeAgent'])
        expect(disabled).not.toMatch(off(`com.apple.${job}`));
      const running = await simctl.exec(['spawn', lean, 'launchctl', 'list']);
      expect(running).not.toMatch(/\tcom\.apple\.chronod$/m);
      const listed = await simulatorProvider().list();
      expect(listed.find((d) => d.serial === lean)?.model).toMatch(/^lean iOS simulator /);
    },
    LONG_MS,
  );

  it(
    'is shot, tapped, typed into, pushed to with its banner tapped, and its log read',
    async () => {
      expect(lean).not.toBe('');
      await simctl.install(lean, SIM_FIXTURE);
      const { call, ctx } = opsOn(simulatorProvider(), lean, APP);
      try {
        ok(await call('launch_app'));
        ok(await call('take_screenshot', { file: join(shots, 'tools.png') }));
        ok(await call('open_link', { url: 'appdyno-fixture://open/form' }));
        ok(await call('tap_screen', { selector: { id: 'name_input' } }));
        ok(await call('type_text', { text: 'Ada', selector: { id: 'name_input' } }));
        ok(
          await call('check_element', {
            selector: { id: 'name_input' },
            check: 'text',
            equals: 'Ada',
            timeoutMs: 5_000,
          }),
        );
        // a banner shows only once the app may show notifications
        ok(await call('open_link', { url: 'appdyno-fixture://open/push' }));
        ok(await call('tap_screen', { selector: { id: 'ask_notifications' } }));
        // asked once per install, some time after the tap, more than 5 s at a load of 200: waited for by its own words,
        // a minute at most, in looks of 15 s, the longest one takes
        const ask = {
          selector: { text: 'Would Like to Send You Notifications' },
          timeoutMs: 15_000,
        };
        const asking = Date.now() + 60_000;
        let asked = await call('check_element', ask);
        while (asked.error && Date.now() < asking) asked = await call('check_element', ask);
        ok(asked);
        ok(await call('answer_alert', { answer: 'allow' }));
        ok(await call('press_key', { key: 'home' }));
        ok(await call('send_push', { type: 'alert', title: 'Order 42', data: { order: '42' } }));
        // iOS puts a notification in Spotlight's index before it shows it: half a minute after a boot the first took 2 s
        // there, more than a tap waits for its element, and 0.2 s once the simulator was up for longer
        const banner = { selector: { text: 'Order 42' } };
        ok(await call('check_element', { ...banner, timeoutMs: 15_000 }));
        ok(await call('tap_screen', banner));
        ok(await call('check_element', { selector: { id: 'push_last' }, timeoutMs: 10_000 }));
        const mark = `appdyno-lean-${String(process.pid)}`;
        ok(await call('open_link', { url: `appdyno-fixture://log/${mark}` }));
        expect(ok(await call('read_logs', { limit: 50 })).text).toContain(mark);
      } finally {
        await ctx.end().catch(() => []);
        ctx.close();
      }
    },
    LONG_MS,
  );

  it(
    'is lean still once booted again, as launchd kept its store',
    async () => {
      expect(lean).not.toBe('');
      await simulators.shutdown(lean);
      await simulators.boot(lean);
      const disabled = await disabledOn(lean);
      for (const job of LISTED) expect(disabled).toMatch(off(job));
      expect(await simctl.exec(['spawn', lean, 'launchctl', 'list'])).not.toMatch(
        /\tcom\.apple\.chronod$/m,
      );
    },
    LONG_MS,
  );

  it(
    'has one feature on again from its next boot, as asked while it runs, and the others off still',
    async () => {
      expect(lean).not.toBe('');
      const standing = async (asked?: LeanAsk) => {
        const { features } = asked
          ? await must(simulators.setFeatures?.(lean, asked), 'setFeatures')
          : await must(simulators.features?.(lean), 'features');
        return Object.fromEntries(
          features.map((f) => [f.id, `${f.state}${f.waits ? ', waits' : ''}`]),
        );
      };
      const were = await standing();
      expect(new Set(Object.values(were))).toEqual(new Set(['off']));
      // read of its launchd, which writes its store only later
      expect(await standing({ on: ['widgets'] })).toEqual({ ...were, widgets: 'on, waits' });
      await simulators.shutdown(lean);
      await simulators.boot(lean);
      expect(await standing()).toEqual({ ...were, widgets: 'on' });
      const loaded = await simctl.exec(['spawn', lean, 'launchctl', 'list']);
      expect(loaded).toMatch(/\tcom\.apple\.chronod$/m);
      expect(loaded).not.toMatch(/\tcom\.apple\.healthd$/m);
    },
    LONG_MS,
  );
});
