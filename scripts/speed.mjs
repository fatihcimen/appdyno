#!/usr/bin/env node
// How fast this tool answers an MCP client: the table in docs/reference/perf.md, on the fixture app, on any device.
//   pnpm build && node scripts/speed.mjs <device id> [runs] [--json <file>]
//
// Each run starts the server as a client does, then makes the common calls on the fixture, each proved by its
// answer: a tap that landed nowhere, or anything refused, stops the run. The device is always named, and it needs
// the fixture (dev.appdyno.fixture) installed. The fixture is stopped before each launch, so each is a cold one.
// A run before the measured ones starts what the device needs, and only its first read is kept, apart.
// --json <file> also writes what the table is made of: every run's calls with their times, one by one, and the device,
// its OS, the host, the version and the commit. A run that stopped writes it too, with why. .github/workflows/speed.yml
// keeps that file with each of its runs.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { arch, cpus, loadavg, release, tmpdir, type } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { endWhatOutlives, server } from './mcp-stdio.mjs';

const APP = 'dev.appdyno.fixture';
const args = process.argv.slice(2);
const flag = args.indexOf('--json');
/** Where the raw times go, where they are asked for. */
const raw = flag < 0 ? undefined : args.splice(flag, 2)[1];
const [serial = '', runs = '5'] = args;
if (!serial || (flag >= 0 && !raw)) {
  console.error('usage: speed.mjs <device id> [runs] [--json <file>]');
  process.exit(2);
}
/** A simulator's or an iPhone's id, against an Android serial. */
const IOS = /^[0-9A-F]{8}-[0-9A-F]{4,}/i.test(serial);

/** @typedef {import('./mcp-stdio.mjs').Result} Result */

/** Each call's times: the client's round trip, the server's own, and the settle an action's answer says. */
/** @type {Map<string, { ms: number[]; served: number[]; settle: number[] }>} */
const times = new Map();
/**
 * @param {string} what
 * @param {number} ms
 * @param {number} [served]
 * @param {number} [settle]
 */
const timed = (what, ms, served, settle) => {
  each.at(-1)?.calls.push({ call: what, ms, served, settle });
  const t = times.get(what) ?? { ms: [], served: [], settle: [] };
  t.ms.push(ms);
  if (served !== undefined) t.served.push(served);
  if (settle !== undefined) t.settle.push(settle);
  times.set(what, t);
};
/** @type {number[]} */
const loads = [];
/**
 * Each run's calls in the order they were made, the warm-up's one read among them: what --json writes.
 * @type {{ run: number; warmUp: boolean; calls: { call: string; ms: number; served?: number; settle?: number }[] }[]}
 */
const each = [];
/** The device's own line of `list_devices`: its state, its model and its kind. */
let listed = '';

/**
 * One run: a new server, `initialize`, `tools/list`, then each call, proved by what it answers.
 * @param {import('./mcp-stdio.mjs').Server} s
 * @param {boolean} warmUp
 */
async function run(s, warmUp) {
  const init = await s.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'speed', version: '1' },
  });
  s.write({ method: 'notifications/initialized' });
  const list = await s.request('tools/list', {});
  if (!list.message.result?.tools?.length) throw new Error('tools/list listed no tool');

  /**
   * One tool call; `proof` must be in its answer, in any case (Android's buttons say FORM). A refusal ends the run.
   * An untitled call is not kept.
   * @param {string} what
   * @param {string} name
   * @param {object} args
   * @param {string | ((r: Result) => boolean)} [proof]
   */
  const call = async (what, name, args, proof) => {
    const { ms, message } = await s.request('tools/call', { name, arguments: args });
    const served = await s.servedLast();
    const result = must(message.result, `the answer of ${name}`);
    const text = result.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n');
    if (result.isError) throw new Error(`${name} refused: ${text.slice(0, 300)}`);
    /** @param {string} word */
    const has = (word) => text.toLowerCase().includes(word.toLowerCase());
    const missing = proof && !(typeof proof === 'string' ? has(proof) : proof(result));
    if (missing) throw new Error(`${what || name}: no proof in its answer: ${text.slice(0, 300)}`);
    if (what && !warmUp) timed(what, ms, served, result.structuredContent?.settleMs);
    return { text, result };
  };

  const devices = await call('`list_devices`', 'list_devices', {}, serial);
  listed = devices.text.split('\n').find((l) => l.startsWith(serial)) ?? '';
  if (listed.includes('held by pid'))
    throw new Error(`another process holds ${serial}: ${devices.text}`);
  const first = await s.request('tools/call', { name: 'read_screen', arguments: {} });
  const read = must(first.message.result, 'the answer of the first read');
  if (read.isError) throw new Error(`the first read was refused: ${String(read.content[0]?.text)}`);
  timed(
    warmUp
      ? '`read_screen`, first of all: starts what the device needs'
      : '`read_screen`, first of a server',
    first.ms,
    await s.servedLast(),
  );
  if (warmUp) return;
  timed('`initialize`', init.ms);
  timed('`tools/list`', list.ms);

  await call('', 'manage_app', { action: 'stop' });
  /** @param {Result} r */
  const inFront = (r) => r.structuredContent?.foreground === APP;
  await call('`launch_app` of the fixture, cold', 'launch_app', { app: APP }, inFront);
  await call('`read_screen`', 'read_screen', {}, 'Form');
  // iOS has no back key: its back is the screen's own control
  /**
   * @param {string} what
   * @param {string} proof
   */
  const back = (what, proof) =>
    IOS
      ? call(what, 'tap_screen', { selector: { text: 'Back', role: 'button' } }, proof)
      : call(what, 'press_key', { key: 'back' }, proof);
  // the first touch of a server and of an app's process pays for itself: the untimed one, before the two taps compared
  const rows = await call('', 'tap_screen', { selector: { text: 'List' } }, 'Product 1');
  // the touch alone answers once it has gone and proves nothing by itself: the untimed wait after it is its proof
  const none = { read: 'none' };
  // a wait names its time
  const WAIT_MS = 5_000;
  // a row is `@ref "label"` under its header, or `@ref role "label"`; on iOS its cell says the row's words
  // the first row the answer lists: on Android 15 and up the fixture's list is drawn under the status bar, and its
  // first row's words are not on the screen
  const row1 = /(@\S+) (?:\w+ )?"Product \d+\b/.exec(rows.text)?.[1];
  await call('`swipe_screen`, the touch alone (`read: none`)', 'swipe_screen', {
    direction: 'up',
    ...none,
  });
  await call('', 'check_element', { ref: row1, check: 'absent', timeoutMs: WAIT_MS }, 'gone');
  /** @param {Result} r */
  const changed = (r) => r.structuredContent?.changed === true;
  await call(
    '`swipe_screen`, with the settled screen',
    'swipe_screen',
    { direction: 'up' },
    changed,
  );
  await back('', 'Form');
  const found = await call(
    '`read_screen` with a selector',
    'read_screen',
    { selector: { text: 'Form' } },
    (r) => r.structuredContent?.matches?.length === 1,
  );
  const at = must(found.result.structuredContent?.matches?.[0], 'the match');
  await call(
    '`tap_screen` by coordinate, with the settled screen',
    'tap_screen',
    { x: at.x, y: at.y },
    'Send',
  );
  // the home screen's title: a phone in Turkish says LİST
  await back('back', 'appdyno fixture');
  await call(
    '`tap_screen` by selector, with the settled screen',
    'tap_screen',
    { selector: { text: 'Form' } },
    'Send',
  );
  await call(
    '`type_text` into a field by selector',
    'type_text',
    { selector: { id: 'name_input' }, text: 'speed' },
    'speed',
  );
  await call(
    '`check_element`, a wait for an element on the screen',
    'check_element',
    { selector: { text: 'Send' }, timeoutMs: WAIT_MS },
    'found',
  );
  await call('`take_screenshot`', 'take_screenshot', {}, (r) =>
    r.content.some((c) => c.type === 'image'),
  );
  // one line, or none, is a log read too
  /** @param {Result} r */
  const lines = (r) => typeof r.structuredContent?.lines === 'number';
  await call('`read_logs`, 20 lines', 'read_logs', { limit: 20 }, lines);
  // last: a touch on a screen still sliding in is lost, and nothing waits out a slide a touch alone started
  // Android's back closes the keyboard first
  if (!IOS) await call('', 'press_key', { key: 'hide_keyboard' }, 'closed');
  await back('', 'appdyno fixture');
  await call('`tap_screen` by coordinate, the touch alone (`read: none`)', 'tap_screen', {
    x: at.x,
    y: at.y,
    ...none,
  });
  await call('', 'check_element', { selector: { text: 'Send' }, timeoutMs: WAIT_MS }, 'found');
}

/** @param {number[]} values */
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const at = (/** @type {number} */ i) => must(sorted[i], 'a value');
  return sorted.length % 2 ? at(middle) : (at(middle - 1) + at(middle)) / 2;
};

const state = mkdtempSync(join(tmpdir(), 'appdyno-speed-'));

/**
 * A server ended with what it changed on the device still to put back hands it to a process of its own, which holds the
 * device until it is done: a new session waits that out, and so does a run here, so as not to time it. On a Xiaomi a
 * server's end left one each time, and the next server found the device held.
 */
const putBack = async () => {
  for (let t = Date.now(); Date.now() - t < 60_000;) {
    if (spawnSync('pgrep', ['-f', 'appdyno.*put-back']).status !== 0) return;
    await new Promise((r) => setTimeout(r, 500));
  }
};
/** @type {string | undefined} */
let failed;
try {
  for (let i = 0; i <= Number(runs); i++) {
    loads.push(must(loadavg()[0], "the host's load"));
    each.push({ run: i, warmUp: i === 0, calls: [] });
    const s = server({ serial, app: APP, state });
    try {
      await run(s, i === 0);
    } finally {
      await s.stop();
    }
    await putBack();
  }
} catch (e) {
  failed = e instanceof Error ? e.message : String(e);
}
loads.push(must(loadavg()[0], "the host's load"));
await endWhatOutlives(state);
rmSync(state, { recursive: true, force: true });

/**
 * A command's answer, or nothing where it failed or is not there.
 * @param {string} command
 * @param {...string} of
 */
const said = (command, ...of) => {
  const r = spawnSync(command, of, { encoding: 'utf8', timeout: 20_000 });
  return r.status === 0 ? r.stdout.trim() : undefined;
};
/**
 * @param {string} text
 * @returns {unknown}
 */
const parsed = (text) => JSON.parse(text);
/** The device's OS as the platform's own tool says it: a simulator's runtime, an Android's release and API level. */
const osOf = () => {
  if (!IOS) {
    const home = process.env.ANDROID_HOME;
    const adb = home ? join(home, 'platform-tools/adb') : 'adb';
    /** @param {string} name */
    const prop = (name) => said(adb, '-s', serial, 'shell', 'getprop', name);
    const [version, api] = [prop('ro.build.version.release'), prop('ro.build.version.sdk')];
    return version && `Android ${version} (API ${String(api)})`;
  }
  const list = said('xcrun', 'simctl', 'list', 'devices', '-j');
  const { devices = {} } = /** @type {{ devices?: Record<string, { udid: string }[]> }} */ (
    parsed(list ?? '{}')
  );
  const runtime = Object.keys(devices).find((r) => devices[r]?.some((d) => d.udid === serial));
  // com.apple.CoreSimulator.SimRuntime.iOS-27-2; a phone is in no runtime's list
  return runtime
    ?.replace(/^.*SimRuntime\./, '')
    .replace(/-/g, '.')
    .replace('.', ' ');
};
if (raw) {
  const root = join(import.meta.dirname, '..');
  const { version } = /** @type {{ version: string }} */ (
    parsed(readFileSync(join(root, 'packages/appdyno/package.json'), 'utf8'))
  );
  const env = process.env;
  writeFileSync(
    raw,
    `${JSON.stringify(
      {
        appdyno: version,
        commit: env.GITHUB_SHA ?? said('git', '-C', root, 'rev-parse', 'HEAD'),
        date: new Date().toISOString(),
        device: { id: serial, listed, os: osOf(), simDirect: env.APPDYNO_SIM_DIRECT },
        host: {
          os: `${type()} ${release()}`,
          arch: arch(),
          cpu: cpus()[0]?.model,
          cores: cpus().length,
          node: process.version,
          load: loads,
          // a hosted runner says its image; a person's machine has none of these
          runner: env.GITHUB_ACTIONS && {
            name: env.RUNNER_NAME,
            os: env.RUNNER_OS,
            arch: env.RUNNER_ARCH,
            image: env.ImageOS,
            imageVersion: env.ImageVersion,
            run: env.GITHUB_RUN_ID,
            attempt: env.GITHUB_RUN_ATTEMPT,
          },
        },
        unit: 'ms',
        asked: Number(runs),
        ...(failed !== undefined && { stopped: failed }),
        // ms is the client's round trip, served the server's own time, settle what an action's answer says it waited
        runs: each,
      },
      null,
      2,
    )}\n`,
  );
}
if (failed !== undefined) {
  console.error(`stopped: ${failed}`);
  process.exit(1);
}

/** @param {number[]} values */
const ms = (values) => (values.length ? median(values).toFixed(0) : '');
console.log('| call | median, ms | worst, ms | in the server, median | settle, median |');
console.log('| ---- | ---------- | --------- | --------------------- | -------------- |');
for (const [what, t] of times)
  console.log(
    `| ${what} | ${ms(t.ms)} | ${Math.max(...t.ms).toFixed(0)} | ${ms(t.served)} | ${ms(t.settle)} |`,
  );
console.log(
  `\n${runs} runs on ${serial}, each with a new server, every call proved by its answer. Host load ${Math.min(...loads).toFixed(1)}-${Math.max(...loads).toFixed(1)}.`,
);
process.exit(0);
