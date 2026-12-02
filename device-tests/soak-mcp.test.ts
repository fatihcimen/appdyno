import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { server, type Result } from '../scripts/mcp-stdio.mjs';
import { Adb, AndroidDevice, IosRunnerLauncher, stateDir } from './workspace.js';
import { leftBehind, leftNow, sample } from './soak-measure.js';
import {
  markdown,
  noRecoveries,
  summarize,
  type SoakRun,
  type SoakSummary,
} from './soak-report.js';

/**
 * A long session of one MCP server over stdio, as an agent holds one: the fixture's form and list round after round,
 * read, tapped, typed into, pictured and swiped, with no fault put in, so that one server and one device agent live
 * the whole run and what either keeps shows. Only when APPDYNO_SOAK_DEVICE names a simulator or an Android device with
 * the fixture installed and APPDYNO_SOAK_MCP_MINUTES is not 0: it runs that long (20), on what `pnpm build` built.
 * soak-mcp.json and soak-mcp.md go to APPDYNO_SOAK_OUT, else a temporary folder. It fails as the soak does: under
 * APPDYNO_SOAK_MIN_RATE (99) % of calls, on the server's or the agent's memory or a tool's times past soak-report.ts's
 * BUDGETS, and on a process, port, forward or agent left once the server ended.
 */
const DEVICE = process.env.APPDYNO_SOAK_DEVICE ?? '';
const MINUTES = Number(process.env.APPDYNO_SOAK_MCP_MINUTES ?? 20);
const APP = 'dev.appdyno.fixture';
const IOS = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(DEVICE);

type Proof = string | ((r: Result) => boolean);

it.skipIf(!DEVICE || !(MINUTES > 0))(
  'holds one MCP server for a long run: its memory, the agent’s and each tool’s times stay where they began',
  async () => {
    const out = process.env.APPDYNO_SOAK_OUT ?? mkdtempSync(join(tmpdir(), 'appdyno-soak-'));
    const say = (line: string) => process.stderr.write(`soak-mcp: ${line}\n`);
    say(`${MINUTES} min on ${DEVICE}, the report in ${out}`);
    const before = await leftNow(DEVICE, process.pid);
    const started = Date.now();
    // the state folder this process has, so that the agent the server started is this run's to stop
    const s = server({ serial: DEVICE, app: APP, state: stateDir() });
    const pid = s.pid ?? 0;
    const memory = async () => ({ rssMb: (await sample(DEVICE, pid)).rssMb ?? 0, heapMb: 0 });
    const run: SoakRun = {
      device: DEVICE,
      platform: IOS ? 'ios' : 'android',
      seed: 0,
      minutes: MINUTES,
      threshold: Number(process.env.APPDYNO_SOAK_MIN_RATE ?? 99),
      startedAt: new Date(started).toISOString(),
      endedAt: '',
      memory: { start: await memory(), end: { rssMb: 0, heapMb: 0 }, maxRssMb: 0 },
      calls: [],
      cycles: [],
      recoveries: noRecoveries(),
      through: 'mcp',
    };
    let cycle = 0;

    /** One tool call, proved by its answer as the speed table's are: whether it was. */
    const call = async (name: string, args: object, proof?: Proof) => {
      const { ms, message } = await s.request('tools/call', { name, arguments: args });
      const result = message.result;
      const text = (result?.content ?? []).map((c) => c.text ?? '').join('\n');
      const proved =
        !!result &&
        !result.isError &&
        (proof === undefined ||
          (typeof proof === 'string'
            ? text.toLowerCase().includes(proof.toLowerCase())
            : proof(result)));
      run.calls.push({
        cycle,
        scenario: 'round',
        tool: name,
        injected: false,
        ok: proved,
        ms: Math.round(ms),
        atMs: Date.now() - started,
        ...(!proved && {
          code: result?.isError ? 'REFUSED' : 'UNEXPECTED',
          note: text.slice(0, 300),
        }),
      });
      return proved;
    };
    // iOS has no back key: its back is the screen's own control. Android's back closes a keyboard first
    const back = (proof: string) =>
      IOS
        ? call('tap_screen', { selector: { text: 'Back', role: 'button' } }, proof)
        : call('press_key', { key: 'back' }, proof);
    const round = async () =>
      (await call('read_screen', {}, 'Form')) &&
      (await call('tap_screen', { selector: { text: 'Form' } }, 'Send')) &&
      (await call(
        'type_text',
        { selector: { id: 'name_input' }, text: `mcp ${cycle}`, replace: true },
        `mcp ${cycle}`,
      )) &&
      (await call('take_screenshot', {}, (r) => r.content.some((c) => c.type === 'image'))) &&
      (IOS || (await call('press_key', { key: 'hide_keyboard' }))) &&
      (await back('appdyno fixture')) &&
      (await call('tap_screen', { selector: { text: 'List' } }, 'Product 1')) &&
      (await call(
        'swipe_screen',
        { direction: 'up' },
        (r) => r.structuredContent?.changed === true,
      )) &&
      (await back('Form'));

    let summary: SoakSummary | undefined;
    const md = join(out, 'soak-mcp.md');
    try {
      await s.request('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'soak', version: '1' },
      });
      s.write({ method: 'notifications/initialized' });
      for (const end = started + MINUTES * 60_000; cycle === 0 || Date.now() < end; cycle++) {
        const from = { at: Date.now(), calls: run.calls.length };
        // cycle 0, the warm-up, and after a round that stopped: the app from its first screen
        if (cycle === 0 || !run.calls.at(-1)?.ok)
          await call(
            'launch_app',
            { restart: true },
            (r) => r.structuredContent?.foreground === APP,
          );
        await round();
        const failed = run.calls.slice(from.calls).filter((c) => !c.ok).length;
        const { rssMb = 0, ...beside } = await sample(DEVICE, pid);
        run.memory.maxRssMb = Math.max(run.memory.maxRssMb, rssMb);
        // the start is the server once it has served its first round: a process just spawned has loaded nothing
        if (cycle === 0) run.memory.start = { rssMb, heapMb: 0 };
        run.cycles.push({
          n: cycle,
          ms: Date.now() - from.at,
          order: ['round'],
          failed,
          rssMb,
          ...beside,
        });
        if (cycle % 20 === 0)
          say(`round ${cycle}: server ${rssMb} MB, agent ${beside.agentMb ?? '-'} MB`);
      }
    } finally {
      run.memory.end = await memory();
      await s.stop();
      // the agent this run's server started does not stay on the device after it
      await (
        IOS
          ? new IosRunnerLauncher(DEVICE).stop()
          : new AndroidDevice(DEVICE, new Adb()).stopAgent()
      ).catch(() => undefined);
      run.endedAt = new Date().toISOString();
      for (let i = 0; i < 75; i++) {
        run.leftBehind = leftBehind(before, await leftNow(DEVICE, process.pid));
        if (run.leftBehind.length === 0) break;
        await new Promise((done) => setTimeout(done, 200));
      }
      // cycle 0 is the warm-up, as the soak's
      run.cycles = run.cycles.filter((c) => c.n > 0);
      summary = summarize(run);
      mkdirSync(out, { recursive: true });
      writeFileSync(
        join(out, 'soak-mcp.json'),
        `${JSON.stringify({ ...run, summary }, null, 2)}\n`,
      );
      writeFileSync(md, markdown(run, summary));
      say(`${summary.passed ? 'passed' : 'failed'}: ${summary.ratePct} %, ${md}`);
    }
    expect(summary.calls, `calls made: ${md}`).toBeGreaterThan(0);
    expect(
      summary.budgets.filter((b) => b.passed === false).map((b) => `${b.what}: +${b.pct ?? ''} %`),
      `what grew over the run, or was left after it: ${md}`,
    ).toEqual([]);
    if (MINUTES >= 20)
      expect(
        summary.budgets.filter((b) => b.passed === undefined && !/, p(50|95)$/.test(b.what)),
        `a run this long has enough rounds to judge its memory: ${md}`,
      ).toEqual([]);
    expect(summary.ratePct, `calls that succeeded, in %: ${md}`).toBeGreaterThanOrEqual(
      run.threshold,
    );
  },
  ((MINUTES || 0) + 10) * 60_000,
);
