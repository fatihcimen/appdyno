import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { safeName, type ActOptions, type NetworkEntry, type NetworkRule } from '@appdyno/core';
import { mockRule, type FaultCase } from '@appdyno/flows';
import type { ActParams, Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree, type Node } from '@appdyno/testing/fake-screens.js';
import { flowFiles } from '../../src/index.js';
import { ruleLine, ruleStep } from '../../src/network-rules.js';
import { checkFaults, endpointsOf, faultRule, type Endpoint } from '../../src/flow/test-faults.js';
import { probeSetup } from './fake-probe.js';
import { ANYWHERE, callerOf, flowsFor } from './harness.js';

/** A request the server answered, `ms` long, ended at `at` seconds. */
const asked = (url: string, at: number, o: Partial<NetworkEntry> = {}): NetworkEntry => ({
  at: new Date(Date.UTC(2026, 0, 1, 0, 0, at)).toISOString(),
  method: 'GET',
  url,
  status: 200,
  ms: 100,
  ...o,
});
const T0 = Date.UTC(2026, 0, 1);

/**
 * An app whose Load shows the items, or that they could not load where the probe holds a rule for them, each under the
 * last, kept until the app stops, as a screen's state is kept: a go that found it running would find the go before's.
 */
class KeepingApp extends FakeDevice {
  shown: string[] = [];
  /** What it says where the items could not load: nothing, where this is none. */
  failure: string | undefined = "Couldn't load the items";
  /** The lines it shows whatever became of them. */
  always: string[] = [];
  rules: () => NetworkRule[] = () => [];
  override current(): Tree {
    const load: Node = { c: 'android.widget.Button', t: 'Load', b: [0, 100, 1080, 200], f: 19 };
    const lines = [...this.always, ...this.shown].map((t, i): Node => ({
      t,
      b: [0, 300 + i * 100, 1080, 400 + i * 100],
    }));
    return tree([load, ...lines], 'dev.app', this.shown.join('|'));
  }
  override act(action: ActParams, opts?: ActOptions) {
    if (action.kind === 'tap') {
      const failed = this.rules().some((r) => r.path?.includes('items'));
      this.shown.push(...(failed ? [this.failure ?? []].flat() : ['Items: a, b']));
    }
    return super.act(action, opts);
  }
  override terminate(pkg: string) {
    this.running = false;
    this.shown = [];
    return super.terminate(pkg);
  }
  override launch(pkg: string) {
    this.running = true;
    return super.launch(pkg);
  }
}

describe('the endpoints a clean go called', () => {
  it('are a server’s own answers, in the order first called, a part that names one thing any', () => {
    const entries = [
      asked('https://api.test/v1/items?page=2', 3),
      asked('https://api.test/v1/me', 1),
      asked('https://api.test/v1/items/42', 5),
      asked('https://api.test/v1/items/43', 6),
      asked('https://api.test/v1/items?page=3', 7),
      asked('https://img.test/a.png', 2),
      asked('https://api.test/v1/promo', 4, { how: 'mocked' }),
      asked('https://api.test/v1/down', 4, { status: 0, error: 'offline' }),
      asked('https://api.test/v1/items', 8, { method: 'POST', status: 201 }),
    ].map((e, id) => ({ ...e, id }));
    // the items page and the item were begun under the second step's tap, the rest before any
    const spans = [
      { n: 1, began: T0 + 500, at: T0 + 1_500 },
      { n: 2, began: T0 + 2_500, at: T0 + 4_000 },
      { n: 3, began: T0 + 4_500, at: T0 + 8_000 },
    ];
    const began = new Map([
      [0, T0 + 2_600],
      [2, T0 + 4_600],
    ]);
    const found = endpointsOf(entries, began, spans);
    expect(found.map((e) => [e.method, e.request, e.key, e.step, e.status])).toEqual([
      ['GET', 'api.test/v1/me', 'GET api.test/v1/me', 1, 200],
      ['GET', 'api.test/v1/items', 'GET api.test/v1/items?page', 2, 200],
      ['GET', 'api.test/v1/items/*', 'GET api.test/v1/items/{id}', 3, 200],
      ['POST', 'api.test/v1/items', 'POST api.test/v1/items', 1, 201],
    ]);
    expect(found.map((e) => e.id)).toEqual([1, 0, 2, 8]);
  });
});

describe("a fault's rule", () => {
  const items: Endpoint = {
    key: 'GET api.test/v1/items/{id}',
    method: 'GET',
    request: 'api.test/v1/items/*',
    step: 2,
    status: 200,
    type: 'application/json; charset=utf-8',
  };
  it('is a 500, no network, a short timeout, and the clean answer with its JSON cut', () => {
    expect(faultRule(items, '500')).toBe('"api.test/v1/items/*" method=GET status=500');
    expect(faultRule(items, 'offline')).toBe('"api.test/v1/items/*" method=GET fail=offline');
    expect(faultRule(items, 'timeout')).toBe(
      '"api.test/v1/items/*" method=GET fail=timeout delayMs=2000',
    );
    expect(faultRule(items, 'cut-json')).toBe(
      '"api.test/v1/items/*" method=GET status=200 body="{\\"appdyno\\":" type="application/json; charset=utf-8"',
    );
    // the clean answer's own type, and JSON where it had none
    const { type: _, ...typeless } = items;
    expect(faultRule({ ...typeless, status: 201 }, 'cut-json')).toContain(
      'status=201 body="{\\"appdyno\\":" type=application/json',
    );
  });

  it('is a rule as a scenario’s file reads one, written as it would be', () => {
    for (const kind of ['500', 'offline', 'timeout', 'cut-json'] as const) {
      const line = faultRule(items, kind);
      expect(ruleLine(line)).toBe(line);
      const rule = mockRule(ruleStep(line));
      expect(rule.method).toBe('GET');
    }
    const cut = mockRule(ruleStep(faultRule(items, 'cut-json')));
    expect(cut.headers).toEqual({ 'Content-Type': 'application/json; charset=utf-8' });
    expect(cut.body).toBe('{"appdyno":');
  });
});

describe('a fault sweep', () => {
  const at = probeSetup();
  const { context } = at.helpers;
  /** The app asks again, in each go, for what has one of these in its path: the go's rule answers it. */
  const asksAgain = (...paths: string[]) => {
    at.probe.read = () =>
      Promise.resolve({
        entries: [
          ...at.probe.entries,
          ...at.probe.controls.flatMap((c) =>
            c.rules
              .filter((r) => paths.some((p) => r.path?.includes(p)))
              .map((r) =>
                asked(`https://api.test${r.path ?? ''}`, 9, { rule: r.id, how: 'mocked' }),
              ),
          ),
        ].map((e, id) => ({ ...e, id })),
      });
  };
  const sweep = async (budget: number) => {
    at.flowFile('mock api.test/v1/own status=204');
    asksAgain('items');
    at.probe.entries = [
      asked('https://api.test/v1/items', 1),
      asked('https://api.test/v1/items/7', 2),
      asked('https://api.test/v1/me', 3),
      asked('https://api.test/v1/own', 3, { status: 204, how: 'mocked' }),
      asked('https://api.test/v1/logo.png', 4),
    ];
    at.probe.details = {
      0: { requestHeaders: {}, responseHeaders: { 'content-type': 'application/vnd.api+json' } },
    };
    const ctx = context();
    const lines: string[] = [];
    const artifacts = join(at.dir, 'artifacts');
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      faults: budget,
      log: (l) => lines.push(l),
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    return { r, lines, artifacts };
  };

  it('runs the file clean, says its plan, then a go per fault of each endpoint, a case each', async () => {
    const { r, lines, artifacts } = await sweep(2);
    expect(r.passed).toBe(true);
    // the clean go is under the probe, bodies kept, for the answers' types
    expect(at.probe.started[0]).toEqual({ app: 'dev.app', bodies: true });
    expect(lines.find((l) => l.startsWith('sweeping'))).toMatch(
      /^sweeping 1 file: 2 endpoints × 4 faults, 8 more goes, at least \d+s at the clean go's pace; 1 more past the budget of 2 a file, which --fault-budget raises$/,
    );
    // which it takes and which it leaves, with why, before the first go
    const plan = lines.findIndex((l) => l.startsWith('sweeping'));
    expect(lines.slice(plan + 1, plan + 5)).toEqual([
      '  a.flow: GET api.test/v1/items, GET api.test/v1/items/{id}',
      '  a.flow: not swept, past the budget: GET api.test/v1/me',
      '  a.flow: not swept, a rule answered it: GET api.test/v1/own',
      '  a.flow: not swept, a picture: GET api.test/v1/logo.png',
    ]);
    // what the rest may take, once the first is done, and what they all took
    const said = lines.filter((l) => /^ {2}about |^swept /.test(l));
    expect(said).toEqual([
      expect.stringMatching(/^ {2}about \d+s more for the 7 goes left, at the first go's pace$/),
      expect.stringMatching(
        /^swept 8 goes in \d+s; past the budget, and not swept: GET api\.test\/v1\/me$/,
      ),
    ]);
    expect(lines.indexOf(said[0] ?? '')).toBe(lines.findIndex((l) => l.includes('a.flow@500')) + 1);
    const labels = r.record.cases.map((c) => c.label);
    expect(labels).toEqual([
      'a.flow',
      ...['GET api.test/v1/items', 'GET api.test/v1/items/{id}'].flatMap((e) =>
        ['500', 'offline', 'timeout', 'cut-json'].map((k) => `a.flow@${k} ${e}`),
      ),
    ]);
    // each go: its fault's rule, the file's own after it
    const told = at.probe.controls
      .filter((c) => c.rules.length === 2)
      .map((c) => c.rules.map((x) => x.status ?? x.fail));
    expect(told).toEqual([
      [204, 500],
      [204, 'offline'],
      [204, 'timeout'],
      [204, 200],
      [204, 500],
      [204, 'offline'],
      [204, 'timeout'],
      [204, 200],
    ]);
    // the cut body kept the clean answer's type, and the evidence says what was sent
    const cut = r.record.cases[4];
    expect(cut?.fault).toEqual({
      endpoint: 'GET api.test/v1/items',
      kind: 'cut-json',
      rule: '"api.test/v1/items" method=GET status=200 body="{\\"appdyno\\":" type=application/vnd.api+json',
      outcome: 'held',
    } satisfies FaultCase);
    const rules = readFileSync(
      join(artifacts, safeName(cut?.device ?? ''), safeName(cut?.label ?? ''), 'fault.rules'),
      'utf8',
    );
    expect(rules).toContain(
      '# cut-json on GET api.test/v1/items: answered 200, Content-Type: application/vnd.api+json, with a cut JSON body',
    );
    expect(cut?.rerun).toContain('--scenarios');
    expect(cut?.out?.split('\n').slice(0, 2)).toEqual([
      'cut-json on GET api.test/v1/items: held',
      `rule: ${cut?.fault?.rule ?? ''}`,
    ]);
    // one JUnit case each, and the table at the end
    const junit = readFileSync(join(artifacts, 'j.xml'), 'utf8');
    expect(junit.match(/<testcase /g)).toHaveLength(9);
    expect(junit).toContain('name="a.flow@timeout GET api.test/v1/items/{id}"');
    expect(lines).toContain('faults: 8 goes on 1 file, 0 broken');
    expect(at.probe.told?.rules).toEqual([]);
  });

  it('starts each go on the app as fresh as its clean go, so that no order of the goes changes an outcome', async () => {
    const outcomes = async (first: string, then: string) => {
      const app = new KeepingApp();
      app.rules = () => at.probe.told?.rules ?? [];
      Object.assign(app, { network: at.probe });
      at.device = app;
      // the probe's start starts the app with it, as a simulator's and an Android one's do
      const start = at.probe.start;
      at.probe.start = (via, pkg, bodies) => {
        app.running = true;
        return start(via, pkg, bodies);
      };
      at.flowFile('tap text=Load\nassert text="Items: a, b" timeoutMs=200');
      at.probe.entries = [asked(first, 1), asked(then, 2)];
      asksAgain('items', 'me');
      const ctx = context();
      const r = await flowsFor(ctx).test({
        files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
        devices: [],
        artifacts: join(at.dir, `artifacts-${first.length}`),
        faults: 2,
        log: () => undefined,
      });
      await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
      const called = app.calls.map((c) => c.name);
      return {
        outcomes: Object.fromEntries(
          r.record.cases.flatMap((c) =>
            c.fault ? [[`${c.fault.endpoint} ${c.fault.kind}`, c.fault.outcome]] : [],
          ),
        ),
        stops: called.filter((n) => n === 'terminate').length,
        launches: called.filter((n) => n === 'launch').length,
      };
    };
    const items = 'https://api.test/v1/items';
    const me = 'https://api.test/v1/me';
    const alone = Object.fromEntries(
      ['500', 'offline', 'timeout', 'cut-json'].flatMap((k) => [
        [`GET api.test/v1/items ${k}`, 'handled'],
        [`GET api.test/v1/me ${k}`, 'held'],
      ]),
    );
    for (const [first, then] of [
      [items, me],
      [me, items],
    ] as const) {
      const went = await outcomes(first, then);
      expect(went.outcomes, `${first} first`).toEqual(alone);
      // each go stopped the app before its rule was set, and each fault's started it after: the probe started the clean's
      expect([went.stops, went.launches]).toEqual([9, 8]);
    }
  });

  it('says a fault did not run where the app never asked for its endpoint in that go', async () => {
    at.flowFile('mock api.test/v1/own status=204');
    at.probe.entries = [
      asked('https://api.test/v1/items', 1),
      // kept on the phone for a day, as a feature list is: no later go asks for it
      asked('https://api.test/v1/config', 2),
    ];
    asksAgain('items');
    const { r, lines } = await ran();
    const of = (endpoint: string) =>
      r.record.cases.flatMap((c) => (c.fault?.endpoint === endpoint ? [c.fault.outcome] : []));
    expect(of('GET api.test/v1/items')).toEqual(['held', 'held', 'held', 'held']);
    expect(of('GET api.test/v1/config')).toEqual(['not run', 'not run', 'not run', 'not run']);
    expect(lines).toContain(
      '  NOT RUN a.flow@500 GET api.test/v1/config: not run: the app did not ask for it in this go',
    );
    expect(r.passed).toBe(true);
    expect(lines).toContain('faults: 8 goes on 1 file, 0 broken, 4 not run');
  });

  it('sweeps nothing of a file whose clean go failed', async () => {
    at.flowFile('assert text="Nowhere" timeoutMs=200');
    at.probe.entries = [asked('https://api.test/v1/items', 1)];
    const ctx = context();
    const lines: string[] = [];
    const artifacts = join(at.dir, 'artifacts');
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      faults: 3,
      log: (l) => lines.push(l),
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    expect(r.record.cases).toHaveLength(1);
    expect(lines).toContain('  a.flow: not swept, as its clean go failed');
    expect(lines.some((l) => l.startsWith('sweeping'))).toBe(false);
  });

  const ran = async (faults = 3) => {
    const ctx = context();
    const lines: string[] = [];
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts: join(at.dir, 'artifacts'),
      faults,
      log: (l) => lines.push(l),
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    return { r, lines };
  };

  it('fails a file whose requests it could not read, as that is no file with nothing to sweep', async () => {
    at.device = new KeepingApp();
    Object.assign(at.device, { network: at.probe });
    at.flowFile('assert text=Load');
    at.probe.read = () => Promise.reject(new Error('the probe did not answer'));
    const { r, lines } = await ran();
    expect(r.passed).toBe(false);
    expect(lines).toContain(
      '  FAIL a.flow: its clean go passed, and the requests it made could not be read, so no fault was tried: the probe did not answer',
    );
  });

  it('says what a file called where none of it can be swept, which fails nothing', async () => {
    at.flowFile('mock api.test/v1/own status=204');
    at.probe.entries = [
      asked('https://api.test/v1/own', 1, { status: 204, how: 'mocked' }),
      asked('https://api.test/v1/feed', 2, { inFlight: true }),
      { ...asked('https://api.test/v1/me', 3), error: 'connection reset' },
    ];
    const { r, lines } = await ran();
    expect(r.passed).toBe(true);
    expect(lines).toContain(
      "  a.flow: not swept, as its clean go called no server's own endpoint that ended",
    );
    expect(lines).toContain('  a.flow: not swept, still open: GET api.test/v1/feed');
    expect(lines).toContain('  a.flow: not swept, failed in the clean go: GET api.test/v1/me');
  });

  it('tells what a fault shows from what its screen always held, in the words of the app', async () => {
    const app = new KeepingApp();
    app.rules = () => at.probe.told?.rules ?? [];
    Object.assign(app, { network: at.probe });
    at.device = app;
    const start = at.probe.start;
    at.probe.start = (via, pkg, bodies) => {
      app.running = true;
      return start(via, pkg, bodies);
    };
    at.flowFile('tap text=Load\nassert text="Items: a, b" timeoutMs=200');
    at.probe.entries = [asked('https://api.test/v1/items', 1)];
    const outcomes = async () =>
      [...new Set((await ran()).r.record.cases.flatMap((c) => c.fault ?? []))].map(
        ({ outcome, shows }) => ({ outcome, shows }),
      );
    app.failure = 'Ürünler yüklenemedi';
    expect((await outcomes())[0]).toEqual({ outcome: 'handled', shows: 'Ürünler yüklenemedi' });
    // the same words, there before the fault as after it, show nothing of it
    app.always = ['Çevrimdışı mod'];
    app.failure = undefined;
    expect((await outcomes())[0]).toEqual({ outcome: 'unchanged', shows: undefined });
  });

  it('is refused with another network, a measure, more than one device, or a budget out of range', () => {
    const one = { devices: [], faults: 3 };
    expect(() => checkFaults(one)).not.toThrow();
    expect(() => checkFaults({ ...one, scenarios: ['down'] })).toThrow(
      '--faults runs each file on a rule of its own a go: it goes without --scenarios',
    );
    expect(() => checkFaults({ ...one, network: 'replay' })).toThrow('without --replay-network');
    expect(() => checkFaults({ ...one, iterations: 3 })).toThrow('without --measure');
    for (const o of [
      { devices: ['a', 'b'] },
      { devices: ['pool:ios:2'] },
      { devices: [], eachDevice: true },
      { devices: [], parallel: {} },
    ])
      expect(() => checkFaults({ ...o, faults: 3 })).toThrow('--faults sweeps on one device');
    for (const faults of [0, 51, 1.5])
      expect(() => checkFaults({ devices: [], faults })).toThrow(
        '--fault-budget is a whole number of endpoints from 1 to 50',
      );
  });
});
