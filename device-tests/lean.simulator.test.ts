import { mkdtempSync, readFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { opsOn, SIM_FIXTURE, type Answer } from './helpers.js';
import { launchdFiles, must, Simctl, simulatorProvider } from './workspace.js';

/**
 * A simulator appdyno makes is lean before its first boot, and drives as any other. Two are made here of the newest
 * runtime that runs the model, named appdyno-leanlane-*: a full one, booted to its first screenshot and deleted, then a
 * lean one, whose jobs are read off in launchd's store before it boots and by its launchctl after, then shot, tapped,
 * typed into, pushed to with the banner tapped, and its log read, over the tools, then booted again, still lean; then it
 * is deleted too, store and all. The two times from create to first screenshot are printed side by side. Runs with APPDYNO_IOS_UDID set, for a Mac with simulators;
 * no other simulator is touched.
 */
const RUN = process.env.APPDYNO_IOS_UDID ?? '';
const MODEL = 'iPhone 17 Pro';
const APP = 'dev.appdyno.fixture';
const LONG_MS = 600_000;

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

describe.skipIf(!RUN)('a lean simulator', () => {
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
  const LISTED = ['com.apple.assistantd', 'com.apple.healthd', 'com.apple.email.maild'];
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
        system: '',
        full: kind === 'full',
      }),
      'create',
    );
    made.push(id);
    const created = Date.now();
    // written before it ever booted
    if (kind === 'lean')
      expect(storeOf(id)).toContain('<key>com.apple.assistantd</key>\n\t<true/>');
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
      expect(await disabledOn(id)).not.toMatch(off('com.apple.assistantd'));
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
      expect(disabled).not.toMatch(off('com.apple.suggestd'));
      const running = await simctl.exec(['spawn', lean, 'launchctl', 'list']);
      expect(running).not.toMatch(/\tcom\.apple\.assistantd$/m);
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
        const asked = await call('check_element', {
          selector: { text: 'Would Like to Send You Notifications' },
          timeoutMs: 5_000,
        });
        if (!asked.error) ok(await call('answer_alert', { answer: 'allow' }));
        ok(await call('press_key', { key: 'home' }));
        ok(await call('send_push', { type: 'alert', title: 'Order 42', data: { order: '42' } }));
        ok(await call('tap_screen', { selector: { text: 'Order 42' } }));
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
        /\tcom\.apple\.assistantd$/m,
      );
    },
    LONG_MS,
  );
});
