import { mkdtempSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, assert, describe, expect, it } from 'vitest';
import type { Comparison } from '@appdyno/perf';
import { Adb, androidProvider, simulatorProvider } from './workspace.js';
import { opsOn } from './helpers.js';

/**
 * A measured flow whose steps are named keeps a step's history when a step is put in before it: the gate compares it as
 * before, the step put in is new, and nothing is refused. A step put in with no name moves the unnamed ones, and the gate
 * says so once, `steps-changed`, exit 3. APPDYNO_IOS_UDID (a simulator with the fixture) or APPDYNO_ANDROID_SERIAL.
 */
const APP = 'dev.appdyno.fixture';
const dir = mkdtempSync(join(tmpdir(), 'appdyno-journey-names-'));

type Target = {
  name: string;
  serial: string;
  provider: () => ReturnType<typeof androidProvider>;
  /** The flow's head, the named step whose history is watched, its target, and the rest after it. */
  head: string;
  step: string;
  target: string;
  rest: string;
};

const targets: Target[] = [
  {
    name: 'ios simulator',
    serial: process.env.APPDYNO_IOS_UDID ?? '',
    provider: () => simulatorProvider(),
    head: `app ${APP}\nstop\nlaunch as=start\n`,
    step: 'delayed.open',
    target: 'id=open_delayed',
    rest: 'assert id=loaded as=delayed.shown\n',
  },
  {
    name: 'android',
    serial: process.env.APPDYNO_ANDROID_SERIAL ?? '',
    provider: () => androidProvider(new Adb(), {}),
    head: `app ${APP}\nstop\nlaunch as=start\ntap text="Delayed" as=delayed.screen\n`,
    step: 'delayed.load',
    target: 'id=load',
    rest: 'assert text="Result 1" as=delayed.shown\n',
  },
];

for (const t of targets)
  describe.skipIf(!t.serial)(`a named step on ${t.name}`, () => {
    const ops = opsOn(t.provider(), t.serial, APP);
    const file = join(dir, `${t.name.replace(/\W+/g, '-')}.flow`);
    const scenario = `journey-${t.name.replace(/\W+/g, '-')}`;
    afterAll(() => ops.ctx.close());

    const flow = (before = '') => `${t.head}${before}tap ${t.target} as=${t.step}\n${t.rest}`;
    const measure = async (text: string) => {
      writeFileSync(file, text);
      const m = await ops.call('run_flow', { action: 'run', file, iterations: 5, scenario });
      expect(m.error, m.text).toBe(false);
    };
    const compare = async () => {
      const r = await ops.call('compare_performance', { action: 'compare', scenario });
      const [load] = loadavg();
      console.log(`${r.text}\nhost load ${(load ?? 0).toFixed(1)} on ${cpus().length} cores`);
      const [report] = r.data.reports as { comparisons: Comparison[]; stepsChanged?: string }[];
      assert(report);
      const of = (key: string) => report.comparisons.find((c) => c.kind === `journey.${key}.ms`);
      return { r, report, of };
    };

    it('keeps its history when a step is put in before it, and says once when unnamed ones move', async () => {
      // three runs kept: one measured on a busy Mac is not added, and is measured again
      for (let tries = 0; tries < 8; tries++) {
        await measure(flow());
        const b = await ops.call('compare_performance', { action: 'baseline', scenario });
        console.log(b.text);
        if (b.data.exitCode === 0) break;
      }
      await measure(flow());
      const before = (await compare()).of(t.step);
      assert(before);

      await measure(flow(`wait_for ${t.target} as=${t.step}.ready\n`));
      const named = await compare();
      const after = named.of(t.step);
      assert(after);
      // the same step against the same history: what it came to before the step was put in, it comes to now
      expect(after.verdict).toBe(before.verdict);
      expect(after.n.baseline).toBe(15);
      expect(named.of(`${t.step}.ready`)?.verdict).toBe('new');
      expect(named.report.stepsChanged).toBeUndefined();
      expect(named.report.comparisons.filter((c) => c.verdict === 'refused')).toEqual([]);

      await measure(flow(`wait_for ${t.target}\n`));
      const unnamed = await compare();
      expect(unnamed.report.stepsChanged).toMatch(
        /^the flow's steps changed since its baseline \(step \d+ wait for id/,
      );
      expect(unnamed.of(t.step)?.n.baseline).toBe(15);
      if (!unnamed.report.comparisons.some((c) => c.verdict === 'regression'))
        expect(unnamed.r.data.exitCode).toBe(3);
    }, 1_800_000);
  });
