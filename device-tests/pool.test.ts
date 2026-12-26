import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { RunRecord } from '@appdyno/flows';
import type { PoolStatus } from '@appdyno/ops';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { avdNames } from '../packages/driver-android/src/emulators.js';
import { Adb, isAlive, Owner, pause, readState } from './workspace.js';
import { untilWithin } from './until.js';

/**
 * The pool on devices it makes itself, by the built command line and by MCP servers as a client starts them, in a state
 * folder of its own. With APPDYNO_POOL=1: two clones of the simulator APPDYNO_POOL_BASE names, and two read-only
 * instances of the AVD APPDYNO_POOL_AVD names, each base shut down with the fixture installed; each half runs where its
 * base is named, so the two can run one after the other. A lease under --pool-max makes the second device while the
 * first is held, a third that asks while both are held is told its place and then gets one, the fixture's flows run in
 * two lanes, a parallel run's measured file starts after its lanes have ended, and `pool down` and `pool remove` leave
 * this Mac's simulators and AVDs as they were. It boots one device at a time, each once the load is under 20, and never
 * more than two. Emulators need APPDYNO_EMULATOR_ARGS with -no-window where no window may open.
 */
const POOL = process.env.APPDYNO_POOL === '1';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const APP = 'dev.appdyno.fixture';
const RUN_MS = 600_000;
/** The load under which a device is booted: a Mac shared with other work. */
const BOOT_LOAD = 20;

const halves = [
  { platform: 'ios', from: process.env.APPDYNO_POOL_BASE ?? '' },
  { platform: 'android', from: process.env.APPDYNO_POOL_AVD ?? '' },
] as const;

const STEPS = {
  list: ['open_link "appdyno-fixture://open/list"', 'wait_for id=add_button'],
  form: [
    'open_link "appdyno-fixture://open/form"',
    'type "Grace" id=name_input replace',
    'type "pw-123456" id=password_input',
    'tap id=submit',
    'assert id=result check=text equals="Sent: Grace"',
  ],
};
/** Six files for the lanes to share, and one the measure tag marks. */
const FILES = ['a-list', 'b-form', 'c-list', 'd-form', 'e-list', 'f-form'].map((f) => `${f}.flow`);
const MEASURED = 'p-launch.flow';

/** What `pool.json` says of a device, as far as taking it away goes. */
type Made = { devices: { serial: string }[] };
type Call = { isError?: boolean; content: { text?: string }[]; structuredContent?: unknown };
const textOf = (r: Call) => r.content.map((c) => c.text ?? '').join('\n');

/** What this Mac has of a platform's devices: its simulators by id, or its AVDs and the emulators running. */
async function devicesHere(platform: string) {
  if (platform === 'ios') {
    const listed = JSON.parse(
      execFileSync('xcrun', ['simctl', 'list', 'devices', '-j'], { encoding: 'utf8' }),
    ) as { devices: Record<string, { udid: string }[]> };
    return Object.values(listed.devices)
      .flat()
      .map((d) => d.udid)
      .sort();
  }
  const running = (await new Adb().devices()).map((d) => d.serial);
  return [...(await avdNames()), ...running.filter((s) => s.startsWith('emulator-'))].sort();
}

for (const { platform, from } of halves)
  describe.runIf(POOL && from)(`the pool of ${platform} devices`, () => {
    const root = mkdtempSync(join(tmpdir(), `appdyno-pool-${platform}-`));
    const state = join(root, 'state');
    const flows = join(root, 'flows');
    const env = { ...process.env, APPDYNO_STATE_DIR: state } as Record<string, string>;
    const name = `pool:${platform}`;
    const clients: Client[] = [];
    let before: string[] = [];

    const appdyno = (...args: string[]) =>
      new Promise<{ code: number; out: string }>((resolve) => {
        execFile(
          process.execPath,
          [CLI, ...args],
          { env, timeout: RUN_MS, maxBuffer: 1 << 24 },
          (e, out, err) =>
            resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: `${out}${err}` }),
        );
      });
    const status = async () =>
      JSON.parse((await appdyno('pool', 'status', '--json')).out) as PoolStatus;
    const said = async () => {
      const s = await status();
      return `pool: ${JSON.stringify(s.devices.map((d) => [d.name, d.state, d.heldBy?.pid]))}, waiting ${JSON.stringify(s.waiting)}, host ${JSON.stringify(s.host)}`;
    };
    const until = untilWithin(120_000, said);
    /** One device boots at a time, on a Mac whose load lets it. */
    const quiet = () =>
      until(`a load under ${String(BOOT_LOAD)}`, () => (loadavg()[0] ?? 0) < BOOT_LOAD, RUN_MS);
    const log = (what: string, text: string) =>
      process.stderr.write(`--- ${platform} ${what}\n${text}\n---\n`);

    /** An MCP server as a client starts it, on this run's state folder; its pid is the holder its claims name. */
    const server = async (...flags: string[]) => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [CLI, 'mcp', ...flags],
        env,
        stderr: 'pipe',
      });
      const client = new Client({ name: 'pool-test', version: '0' });
      await client.connect(transport);
      clients.push(client);
      return { client, pid: transport.pid };
    };
    const lease = (client: Client, progress: string[] = []) =>
      client.callTool(
        { name: 'use_device', arguments: { device: name } },
        { timeout: RUN_MS, onprogress: (p) => progress.push(p.message ?? '') },
      ) as Promise<Call>;
    const serialOf = (r: Call) => {
      expect(r.isError, textOf(r)).toBeFalsy();
      return (r.structuredContent as { serial: string; queuedMs?: number }).serial;
    };

    const write = (file: string, ...lines: string[]) =>
      writeFileSync(join(flows, file), `${[`app ${APP}`, ...lines].join('\n')}\n`);

    beforeAll(async () => {
      before = await devicesHere(platform);
      mkdirSync(flows, { recursive: true });
      for (const file of FILES)
        write(file, 'stop', 'launch', ...STEPS[file.includes('list') ? 'list' : 'form']);
      write(MEASURED, 'tag perf', 'stop', 'launch', ...STEPS.list);
    });

    afterAll(async () => {
      for (const c of clients) await c.close().catch(() => undefined);
      log('pool remove at the end', (await appdyno('pool', 'remove', '--yes')).out);
      // what a failure left of the devices this run's pool made, and only those
      const left = existsSync(join(state, 'pool/pool.json'))
        ? (JSON.parse(readFileSync(join(state, 'pool/pool.json'), 'utf8')) as Made).devices
        : [];
      for (const { serial } of left)
        if (platform === 'ios')
          for (const step of ['shutdown', 'delete'])
            // one already shut down fails its shutdown, and is deleted all the same
            spawnSync('xcrun', ['simctl', step, serial], { stdio: 'ignore', timeout: 60_000 });
        else await new Adb().run(['-s', serial, 'emu', 'kill'], 30_000).catch(() => undefined);
      rmSync(root, { recursive: true, force: true });
    }, RUN_MS);

    let serials: string[] = [];

    it(
      'makes one with pool up, and a lease under --pool-max makes the second while the first is held',
      async () => {
        await quiet();
        const up = await appdyno('pool', 'up', `--${platform}`, '1', '--from', from);
        log('pool up', up.out);
        expect(up.code).toBe(0);
        expect(up.out).toMatch(new RegExp(`^${platform}: 1 up$`, 'm'));
        const one = await status();
        expect(one.devices).toMatchObject([{ name: 'appdyno-pool-1', from, state: 'running' }]);
        const a = await server();
        const first = serialOf(await lease(a.client));
        expect(first).toBe(one.devices[0]?.serial);
        // with the only device held, a server allowed one more makes it, like the first
        await quiet();
        const b = await server('--pool-max', '2');
        const second = serialOf(await lease(b.client));
        const two = await status();
        log('two up', await said());
        expect(two.devices.map((d) => [d.name, d.state, d.heldBy?.pid])).toEqual([
          ['appdyno-pool-1', 'running', a.pid],
          ['appdyno-pool-2', 'running', b.pid],
        ]);
        expect(two.devices[1]).toMatchObject({ serial: second, from });
        serials = [first, second];

        // a third, while both are held, waits in line and is told its place and who holds each
        const c = await server();
        const progress: string[] = [];
        const third = lease(c.client, progress);
        const place = new RegExp(
          `^queued: 1st of 1 for ${name}; held: appdyno-pool-1 by pid ${String(a.pid)} \\(appdyno mcp\\) since .+, appdyno-pool-2 by pid ${String(b.pid)} \\(appdyno mcp\\) since `,
        );
        await until('a place in line', () => progress.some((p) => place.test(p)));
        expect((await status()).waiting).toMatchObject([{ for: name, pid: c.pid }]);
        log('waiting', progress.join('\n'));
        await a.client.close();
        const got = await third;
        log('the third', textOf(got));
        expect(serialOf(got)).toBe(first);
        expect((got.structuredContent as { queuedMs?: number }).queuedMs).toBeGreaterThan(0);
        expect(textOf(got)).toMatch(/waited \d+ s in line/);
        await b.client.close();
        await c.client.close();
        await until('both free', async () =>
          (await status()).devices.every((d) => d.heldBy === undefined),
        );
        expect((await status()).waiting).toEqual([]);
      },
      RUN_MS * 2,
    );

    it(
      "runs the fixture's flows in two lanes on pool:<platform>:2, each file once, and lets both devices go",
      async () => {
        const artifacts = join(root, 'lanes');
        const began = Date.now();
        const lanes = { ended: false };
        const running = appdyno(
          ...['test', flows, '--device', `${name}:2`, '--parallel', '--artifacts', artifacts],
          ...['--exclude-tag', 'perf'],
        ).finally(() => (lanes.ended = true));
        // who holds each device while the lanes run, as a waiter's line would name them
        const holders = new Set<string>();
        while (!lanes.ended) {
          for (const s of serials) {
            const h = readState(join(state, 'claims', `${s}.json`), Owner);
            if (h && isAlive(h)) holders.add(h.tool);
          }
          await pause(500);
        }
        const r = await running;
        log(`two lanes, ${String(Math.round((Date.now() - began) / 1000))} s`, r.out);
        expect(r.code, r.out).toBe(0);
        // a server's put-back may still hold one as the lanes start, never a server itself
        expect(holders).toContain('appdyno test');
        expect(holders).not.toContain('appdyno mcp');
        const run = JSON.parse(readFileSync(join(artifacts, 'run.json'), 'utf8')) as RunRecord;
        expect(run.cases.map((c) => [c.label, c.outcome]).sort()).toEqual(
          FILES.map((f) => [f, 'passed']),
        );
        // each lane leases whichever device is free first
        expect(run.devices.map((d) => [d.lane, d.pool]).sort()).toEqual([
          [1, true],
          [2, true],
        ]);
        expect(run.devices.map((d) => d.serial).sort()).toEqual(serials.toSorted());
        for (const k of [1, 2])
          expect(existsSync(join(artifacts, `lane-${k}`, 'run.json'))).toBe(true);
        for (const s of serials) expect(r.out).toMatch(new RegExp(`^\\[${s}\\] {3}starting `, 'm'));
        expect(r.out).toMatch(/^lane 1: \S+, \d+ files/m);
        expect(r.out).toMatch(/^lane 2: \S+, \d+ files/m);
        expect(r.out).toMatch(/free memory \d+\.\d GB at the lowest$/m);
        expect((await status()).devices.map((d) => [d.state, d.heldBy])).toEqual([
          ['running', undefined],
          ['running', undefined],
        ]);
      },
      RUN_MS,
    );

    it(
      'measures the file tagged perf only after both lanes have ended',
      async () => {
        const artifacts = join(root, 'measured');
        const r = await appdyno(
          ...['test', flows, '--device', `${name}:2`, '--parallel', '--artifacts', artifacts],
          ...['--measure', '--iterations', '2', '--remeasure', '0'],
        );
        log(`lanes, then the measured file, exit ${String(r.code)}`, r.out);
        // no baseline yet: the gate may not decide it, which is 3, and the lanes passed
        expect([0, 3], r.out).toContain(r.code);
        const read = (...under: string[]) =>
          JSON.parse(readFileSync(join(artifacts, ...under, 'run.json'), 'utf8')) as RunRecord;
        const lanes = [1, 2].map((k) => read(`lane-${k}`));
        const measured = read('measured');
        expect(lanes.flatMap((l) => l.cases.map((c) => c.label)).sort()).toEqual(FILES);
        expect(measured.cases.map((c) => c.label)).toEqual([MEASURED]);
        const lanesEnded = Math.max(...lanes.map((l) => Date.parse(l.ended)));
        expect(Date.parse(measured.began)).toBeGreaterThanOrEqual(lanesEnded);
        const run = read();
        expect(run.verdict).toBe('PASS');
        expect(run.cases.find((c) => c.label === MEASURED)?.measured).toBeDefined();
        log(
          'phases',
          `lanes ${lanes.map((l) => `${l.began}..${l.ended}`).join(', ')}; measured ${measured.began}..${measured.ended}`,
        );
      },
      RUN_MS,
    );

    it(
      "pool down and pool remove leave this Mac's devices as they were",
      async () => {
        const down = await appdyno('pool', 'down');
        log('pool down', down.out);
        expect(down.code).toBe(0);
        expect(down.out).toContain('shut down appdyno-pool-1, appdyno-pool-2');
        // a simulator's clone is kept to boot again, a read-only instance is gone with what it held
        expect((await status()).devices.map((d) => d.state)).toEqual(
          platform === 'ios' ? ['stopped', 'stopped'] : [],
        );
        const removed = await appdyno('pool', 'remove', '--yes');
        log('pool remove', removed.out);
        expect(removed.code).toBe(0);
        expect((await status()).devices).toEqual([]);
        expect(await devicesHere(platform)).toEqual(before);
      },
      RUN_MS,
    );
  });
