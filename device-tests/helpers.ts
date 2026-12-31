import { execFileSync, spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { cpus, homedir, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert, expect, type TestContext } from 'vitest';
import { Adb, iphoneProvider, Devicectl, IosPhoneDevice } from './workspace.js';
import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, type Policy, ServerContext, writeDirsOf } from '@appdyno/ops';
import { checkedOps, opCaller, type Answer } from '@appdyno/testing/calls.js';
import type { Client } from '@modelcontextprotocol/client';

export { opCaller, type Answer, type Call } from '@appdyno/testing/calls.js';

/** The answer, which must be no error: one that is fails the case with its words. */
export const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

/**
 * Skips a case that ran and could not judge what it measured, as on a busy Mac, and says so in its meta: vitest counts
 * it skipped as it does one its gate kept from running, and 1.6.0's evidence took a rerun so skipped for a pass.
 */
export function notJudged(ctx: TestContext, why: string): never {
  // vitest's report keeps a case's meta, skipped as it is: release-evidence-rules.mjs reads `notJudged` there
  Object.assign(ctx.task.meta, { notJudged: why });
  return ctx.skip(why);
}

/**
 * Lets the device keep the report of the next crash: Android keeps 6 of an app in 10 minutes, then 1 in 20 of one that
 * crashes often, and a suite after another's crashes found none of its own (API 37, 31 dropped). Older releases have no
 * such command, and say so.
 */
export const keepCrashReports = (serial: string) =>
  new Adb().exec(serial, 'cmd activity reset-dropbox-rate-limiter || true');

/**
 * Room for the next crash report of a simulator's fixture, or of the sample `app`: macOS saves none of a process that has
 * 25 in this Mac's folder of them, and each run of the suites leaves some. Its go to a temporary folder; no other is
 * touched.
 */
export function keepSimulatorCrashReports(app: 'Fixture' | 'Shop' = 'Fixture') {
  const reports = join(homedir(), 'Library/Logs/DiagnosticReports');
  const away = mkdtempSync(join(tmpdir(), 'appdyno-fixture-reports-'));
  for (const name of readdirSync(reports))
    if (name.startsWith(`${app}-`) && name.endsWith('.ips'))
      renameSync(join(reports, name), join(away, name));
}

/** A person named the device to the suite: what it loses there is the fixture's, asked of nobody. Its files go to temporary folders. */
export const SUITE_POLICY: Policy = {
  ...DEFAULT_POLICY,
  allowDataLoss: 'all',
  // and APPDYNO_ALLOW_WRITE's, as a server takes them: a build made outside the checkout
  writeDirs: writeDirsOf([tmpdir()]),
};

/**
 * The end of a suite's session as a server's: what it changed on its device goes back, as the keyboard's corrections that
 * the first typing on a simulator turns off, and then it closes. Closed alone it leaves them to the next.
 */
export async function endSession(ctx: ServerContext) {
  await ctx.end();
  ctx.close();
}

/** The operations on one device with stores of their own, as a client calls them. */
export function opsOn(
  provider: DeviceProvider,
  device: string,
  app: string,
  /** How the person is reached, where a suite watches that. */
  person?: NonNullable<ConstructorParameters<typeof ServerContext>[2]>['person'],
  policy = SUITE_POLICY,
) {
  const measurements = mkdtempSync(join(tmpdir(), 'appdyno-measures-'));
  const perf = mkdtempSync(join(tmpdir(), 'appdyno-perf-'));
  const ctx = new ServerContext(policy, [provider], {
    device,
    app,
    storage: { measurements, perf },
    ...(person && { person }),
  });
  return { ctx, measurements, call: opCaller(checkedOps(ctx)) };
}

/**
 * A measure on a loaded Mac is refused or noisy, and a run that learns it costs as long as one that counts: this waits for
 * the load to fall under 0.7 a core (the gate calls 0.8 high), up to `maxMs`.
 */
export async function quietHost(maxMs = 5 * 60_000) {
  const end = Date.now() + maxMs;
  while ((loadavg()[0] ?? 0) > cpus().length * 0.7 && Date.now() < end)
    await new Promise((r) => setTimeout(r, 15_000));
}

/**
 * The fixture's runtime permissions granted again, as the sweep's `adb install -g` left them: a suite that installs it
 * anew by manage_app, as a person's install is, leaves them asked of no one, and a later suite's fixture then posts no
 * notification, or on Android 17 cannot reach this Mac at all.
 */
export function grantAsInstalled(serial: string, app = 'dev.appdyno.fixture') {
  // each bounded: a sync wait holds the event loop, so one that never answered held a teardown for good
  const said = execFileSync('adb', ['-s', serial, 'shell', 'dumpsys', 'package', app], {
    encoding: 'utf8',
    timeout: 60_000,
  });
  // what the app asks for: right after a fresh install Android 17 lists none of its runtime permissions yet, as granted
  // or not, so each one not granted is granted, and one no grant takes (a permission of install time) is let be
  const asked = /requested permissions:\n((?:\s+[\w.]+\n)+)/.exec(said)?.[1] ?? '';
  for (const name of asked.split(/\s+/).filter(Boolean))
    if (!said.includes(`${name}: granted=true`))
      spawnSync('adb', ['-s', serial, 'shell', 'pm', 'grant', app, name], { timeout: 60_000 });
}

/** A fixture signed for the iPhone APPDYNO_IPHONE_UDID names. */
export const IPHONE_FIXTURE = process.env.APPDYNO_IPHONE_FIXTURE_APP ?? '';
export const IPHONE = IPHONE_FIXTURE && (process.env.APPDYNO_IPHONE_UDID ?? '');

/**
 * Why this run has no simulator helpers, where it has none: APPDYNO_SIM_NO_DIRECT says what scripts/sim-smoke.mjs found
 * of its host, and APPDYNO_SIM_DIRECT=off is a reason by itself. A test that proves the helpers' path skips there, as
 * what the runner does in their place proves nothing of them.
 */
export const NO_DIRECT =
  process.env.APPDYNO_SIM_NO_DIRECT ??
  (process.env.APPDYNO_SIM_DIRECT === 'off' ? 'APPDYNO_SIM_DIRECT=off' : '');
// said in the run's output too: a reporter lists no reason for a skip in a file that passed
if (NO_DIRECT) console.log(`what proves the simulator's helpers skips: ${NO_DIRECT}`);

/**
 * Every system alert left open on the device answered, its deny where it has one: the runner answers none by itself,
 * and an alert a suite leaves up, as a failed test does before it answers, would refuse every input of the suites after.
 * `denyOnly`: one with no deny stays, and is said, as on a phone, where its first button may be a person's, as Trust.
 */
export async function noAlertLeft(provider: DeviceProvider, device: string, denyOnly = false) {
  const t = opsOn(provider, device, 'dev.appdyno.fixture');
  try {
    for (let i = 0; i < 3; i++) {
      const open = await t.call('answer_alert', {});
      if (open.text.startsWith('no system alert')) return;
      const r = await t.call('answer_alert', { answer: 'deny', read: 'none' });
      if (r.error) {
        assert(!denyOnly, `an alert with no deny stays open: ${open.text}`);
        const button = /buttons: "([^"]+)"/.exec(open.text)?.[1];
        assert(button, open.text);
        await t.call('answer_alert', { answer: button, read: 'none' });
      }
    }
    const left = await t.call('answer_alert', {});
    assert(left.text.startsWith('no system alert'), `an alert stays open: ${left.text}`);
  } finally {
    t.ctx.close();
  }
}

/** The fixture docs/reference/development.md's simulator build makes, for a suite to install on its simulator. */
export const SIM_FIXTURE = join(
  import.meta.dirname,
  '../ios/.derived/Build/Products/Debug-iphonesimulator/Fixture.app',
);

/**
 * iPhones as the runner's suites drive them: by the runner, whatever this Mac signed before, where an iPhone on iOS 27
 * with none at hand would be driven with nothing installed.
 */
export const runnerPhones = (): DeviceProvider => ({
  ...iphoneProvider(),
  open: (serial) => new IosPhoneDevice(serial),
});

/** The operations on that iPhone, with the fixture on it. */
export async function onIphone(app: string, provider: DeviceProvider = runnerPhones()) {
  await new Devicectl(IPHONE).install(IPHONE_FIXTURE);
  return opsOn(provider, IPHONE, app);
}

/** Calls a tool over the client `get` gives, which connects after this is made. */
export const toolCaller =
  (get: () => Client) =>
  async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await get().callTool({ name, arguments: args })) as {
      isError?: boolean;
      content: { type: string; text?: string }[];
      structuredContent?: Record<string, unknown>;
    };
    return {
      error: r.isError === true,
      text: r.content.map((c) => c.text ?? '').join('\n'),
      content: r.content,
      data: r.structuredContent ?? {},
    };
  };

/** The ref a screen's text gives the element with this label. */
export const refIn = (text: string, label: string) =>
  new RegExp(`(@[a-z0-9-]+) (?:\\w+ )?"${label}"`).exec(text)?.[1];

/** The ref of the element with this label, which the screen must show: one it does not fails here, by its label. */
export const shownRef = (text: string, label: string) => {
  const ref = refIn(text, label);
  assert(ref, `no element "${label}" on the screen:\n${text}`);
  return ref;
};

/**
 * A push service's credentials made up here, in a state folder of the suite's own, so that this Mac's own is never read:
 * no team or project owns them, and the fixtures print no token, so each push is refused before anything leaves, but one
 * by a token a person typed, which a suite sends to itself.
 */
export function madeUp(service: 'apns' | 'fcm') {
  const state = mkdtempSync(join(tmpdir(), 'appdyno-push-suite-'));
  mkdirSync(join(state, 'push'), { mode: 0o700 });
  const pem = (type: 'ec' | 'rsa') =>
    (type === 'ec'
      ? generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
      : generateKeyPairSync('rsa', { modulusLength: 2048 })
    ).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const made =
    service === 'apns'
      ? { key: pem('ec'), keyId: 'AAAAAAAAAA', teamId: 'BBBBBBBBBB', production: false }
      : {
          projectId: 'made-up-project',
          clientEmail: 'push@made-up-project.iam.gserviceaccount.com',
          keyId: 'k1',
          key: pem('rsa'),
        };
  writeFileSync(join(state, 'push', `${service}.json`), JSON.stringify(made), { mode: 0o600 });
  return { APPDYNO_STATE_DIR: state };
}

/**
 * The Push pane's types for an app, as it shows them: the app in front's where it named none, else those it asked for.
 * Its Send waits for them, as a person does: types told for the app before are another's.
 */
export const pushTypesOf = (app: string) => (m: Record<string, unknown>) =>
  'types' in m && (m.asked || m.app) === app;
