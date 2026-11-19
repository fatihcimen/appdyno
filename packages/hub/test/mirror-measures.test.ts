import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, startOf } from '@appdyno/core';
import { latestRuns, NO_BASELINE, runKeys, type Outcome } from '@appdyno/perf';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { gateWords, NOT_AGAIN, UNDECIDED, windowMeasures } from '../src/measures.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, holder, ServerContext } from '@appdyno/ops';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

const opened = vi.hoisted(() => vi.fn());
// the page goes to the host's opener, which a test never reaches
vi.mock('@appdyno/core', async (real) => ({
  ...(await real<typeof import('@appdyno/core')>()),
  openPath: opened,
}));

describe('what a window measures', () => {
  let state: string;
  let measurements: string;

  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    measurements = join(state, 'runs');
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  const measuresOn = (device: FakeDevice) =>
    windowMeasures(
      new ServerContext(DEFAULT_POLICY, [], {
        storage: { measurements, perf: join(state, 'perf') },
      }),
      device,
    );

  it('finds what it just measured among what was measured before', async () => {
    const device = new FakeDevice();
    const measures = measuresOn(device);
    await measures.launch('dev.app', () => undefined);
    expect((await measures.history('dev.app')).map((line) => line.title)).toEqual(['Cold launch']);
  });

  it('measures a device the allow list let in by another of its names, as its window was', async () => {
    const device = new FakeDevice();
    const ctx = new ServerContext({ ...DEFAULT_POLICY, devices: /^Pixel_8$/ }, [], {
      storage: { measurements, perf: join(state, 'perf') },
    });
    ctx.allowAs(device.serial);
    const words = await windowMeasures(ctx, device).launch('dev.app', () => undefined);
    expect(words.title).toBe('Cold launch');
  });

  it("runs the tool an agent calls, on the window's own device, and keeps its run", async () => {
    const device = new FakeDevice();
    const open = vi.spyOn(device, 'open');
    const said: string[] = [];
    const words = await measuresOn(device).launch('dev.app', (line) => said.push(line));
    expect(open).toHaveBeenCalled();
    expect(words.title).toBe('Cold launch');
    expect(words.value).toMatch(/\d+ ms|not measured/);
    expect(words.why).toContain('dev.app');
    expect(words.why).toContain('compare only with its kind');
    const [key] = await runKeys(measurements, { app: 'dev.app' });
    assert(key);
    expect(await latestRuns(measurements, key, 1)).toHaveLength(1);
  });

  it('passes on what the tool found: that a measure ran is no verdict', async () => {
    const device = new FakeDevice();
    const framesDuring = device.measure.framesDuring.bind(device.measure);
    vi.spyOn(device, 'measure', 'get').mockReturnValue(
      Object.assign(Object.create(device.measure) as typeof device.measure, {
        framesDuring: async (...a: Parameters<typeof framesDuring>) => {
          const m = await framesDuring(...a);
          return { ...m, value: { ...m.value, jankyPercent: 72.31, totalFrames: 500 } };
        },
      }),
    );
    const words = await measuresOn(device).scroll('dev.app', () => undefined);
    expect(words.value).toContain('72% jank');
    expect(words.flagged).toBe(true);
  });

  it(
    'says of a list that stopped moving how many of the rounds asked for it ran',
    fakeTimed(async () => {
      /** A list that a swipe back does not bring back: past its first round, nothing moves it. */
      class Stuck extends FakeDevice {
        override act(...[a, o]: Parameters<FakeDevice['act']>) {
          const back = a.kind === 'swipe' && a.to.y > a.from.y;
          return super.act(back ? { kind: 'tap', x: 5, y: 2390 } : a, o);
        }
      }
      const device = new Stuck();
      device.listEnd = 1;
      const said: string[] = [];
      const words = await measuresOn(device).scroll('dev.app', (line) => said.push(line));
      expect(said).toContain('scroll round 2 of 3');
      expect(words.detail).toMatch(/^1 of 3 rounds/);
      const full = await measuresOn(new FakeDevice()).scroll('dev.app', () => undefined);
      expect(full.detail).toMatch(/^3 rounds/);
    }),
  );

  it(
    'says a journey that never settled as at least its deadlines, for a person to look at',
    fakeTimed(async () => {
      const device = new FakeDevice();
      device.settles = false;
      const file = join(state, 'moving.flow');
      writeFileSync(file, 'launch\ntap text="Form"\n');
      const { ran, said } = await measuresOn(device).journey(file, 'dev.app', () => undefined);
      expect(ran.steps.some((x) => x.unsettled)).toBe(true);
      expect(said).toMatchObject({
        value: expect.stringMatching(/^at least \d+ ms$/) as unknown,
        flagged: true,
      });
    }),
  );

  it('holds the device only while it runs, and leaves the window its device', async () => {
    const device = new FakeDevice();
    const close = vi.spyOn(device, 'close');
    let during: unknown;
    const open = device.open.bind(device);
    device.open = async () => {
      during = holder(device.serial);
      return open();
    };
    await measuresOn(device).launch('dev.app', () => undefined);
    expect(during).toMatchObject({ tool: 'appdyno window' });
    expect(holder(device.serial)).toBeUndefined();
    expect(close).not.toHaveBeenCalled();
  });

  it('is refused by name while something else holds the device', async () => {
    const device = new FakeDevice();
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
    const pid = must(other.pid, "the other's pid");
    try {
      const claims = join(state, 'claims');
      mkdirSync(claims, { recursive: true });
      writeFileSync(
        join(claims, `${device.serial}.json`),
        JSON.stringify({
          pid,
          started: startOf(pid),
          tool: 'appdyno mcp',
          since: '2026-11-03T00:00:00Z',
        }),
      );
      await expect(measuresOn(device).scroll('dev.app', () => undefined)).rejects.toThrow(
        `held by pid ${pid} (appdyno mcp)`,
      );
    } finally {
      other.kill();
    }
  });

  it('opens the page of every kept run', async () => {
    await measuresOn(new FakeDevice()).dashboard();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(String(opened.mock.calls[0]?.[0])).toContain('index.html');
  });

  it(
    'says what the gate made of a journey, and measures none again where no go would decide it',
    fakeTimed(async () => {
      const file = join(state, 'form.flow');
      writeFileSync(file, 'launch\ntap text="Form"\n');
      const measures = measuresOn(new FakeDevice());
      const { ran, said } = await measures.journey(file, 'dev.app', () => undefined);
      // no baseline: nothing judged it, and more samples would not either
      expect(said).toMatchObject({ verdict: 'inconclusive', again: false });
      expect(said.detail).toMatch(/^Could not judge: no baseline yet, median of 5/);
      const kept = { file, app: 'dev.app', scenario: ran.scenario };
      expect(await measures.again(kept, () => undefined)).toEqual({
        title: 'Not measured again',
        detail: NOT_AGAIN.cure,
      });
    }),
  );
});

describe("a journey's gate in a person's words", () => {
  it('says no regression, one, or what it could not decide by its first reason', () => {
    const judged = (outcome: Outcome, reason = '') => gateWords({ outcome, reasons: [reason] });
    expect(judged('pass')).toBe('No regression');
    expect(judged('regression', 'regression journey.x.ms in a s: +9 ms')).toBe('Regression found');
    expect(judged('inconclusive', 'noisy journey.x.ms in a s: +9 ms')).toBe(UNDECIDED.noisy);
    // the window's own stream marks what it measures: said as the mirror, not a load
    expect(
      judged('inconclusive', 'noisy journey.x.ms in a s: measured with mirrored: measure again'),
    ).toBe(UNDECIDED.mirrored);
    expect(
      judged(
        'inconclusive',
        'noisy journey.x.ms in a s: past the floor, but the samples overlap too much to call it (p 0.03, under 0.01 needed): measure again, with more repeats',
      ),
    ).toBe(UNDECIDED.overlap);
    expect(judged('inconclusive', "steps-changed in a s: the flow's steps changed")).toBe(
      UNDECIDED['steps-changed'],
    );
    expect(judged('inconclusive', `a s: ${NO_BASELINE}`)).toBe(UNDECIDED['no-baseline']);
    expect(judged('inconclusive', 'what no later version says')).toBe('Could not judge');
  });
});
