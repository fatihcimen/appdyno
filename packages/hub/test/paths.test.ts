import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFlow } from '@appdyno/flows';
import { argumentsFor, DEFAULT_POLICY, opsFor, ServerContext } from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import {
  checksAtEnd,
  looksSecret,
  PATH_IDS,
  scenarioOf,
  twice,
  type PathContext,
  type PathState,
} from '../src/path-checks.js';
import { paths } from '../src/paths.js';

const ops = opsFor(new ServerContext(DEFAULT_POLICY, []));
const steps = paths.flatMap((p) => p.steps.map((st) => ({ path: p.id, ...st })));

/** What a path is filled with, each way a person or an agent may choose. */
const CONTEXTS: PathContext[] = [
  { dir: '/p/appdyno-repro/1' },
  { dir: '/p/appdyno-perf/1', app: 'com.example', measure: 'launch' },
  { dir: '/p/appdyno-perf/1', measure: 'scroll' },
  { dir: '/p/appdyno-perf/1', app: 'com.example', measure: 'flows/checkout.flow' },
  { dir: '/p/appdyno-test/1', flow: 'flows/checkout.flow' },
];

describe('the paths', () => {
  it('are the three, each step by an id of its own', () => {
    expect(paths.map((p) => p.id)).toEqual([...PATH_IDS]);
    for (const p of paths) expect(new Set(p.steps.map((st) => st.id)).size).toBe(p.steps.length);
  });

  it("give every step a way to do it: a call, a pane, the hub's button, a command, or a person", () => {
    expect(
      steps.filter((st) => !st.calls && !st.pane && !st.act && !st.command && !st.person),
    ).toEqual([]);
  });

  it("call only tools there are, with what each tool's own schema takes", () => {
    const calls = steps.flatMap((st) => CONTEXTS.flatMap((c) => st.calls?.(c) ?? []));
    expect(calls.length).toBeGreaterThan(20);
    for (const { tool, args } of calls) {
      const op = ops[tool];
      expect(op, tool).toBeDefined();
      if (op) expect(() => argumentsFor(op, args), `${tool} ${JSON.stringify(args)}`).not.toThrow();
    }
  });

  it("open only panes the Mac app's Inspector has", () => {
    const header = readFileSync(
      join(import.meta.dirname, '../../../mac/Viewer/Inspector.h'),
      'utf8',
    );
    for (const { pane } of steps)
      if (pane) expect(header).toContain(`MVPane${pane.charAt(0).toUpperCase()}${pane.slice(1)},`);
  });

  it('fill a call with the app and the folder they were given, and leave the app out when none was', () => {
    const [start] = steps;
    expect(start?.calls?.({ dir: '/d', app: 'com.example' })).toEqual([
      { tool: 'launch_app', args: { app: 'com.example', restart: true } },
    ]);
    expect(start?.calls?.({ dir: '/d' })).toEqual([
      { tool: 'launch_app', args: { restart: true } },
    ]);
  });
});

describe('what the steps check', () => {
  const flow = (text: string) => parseFlow(text);

  it('reads a check after the last action as one, and a check before it as none', () => {
    expect(checksAtEnd(flow('app com.example\ntap text=Pay\nassert text=Paid\n'))).toBe(true);
    expect(checksAtEnd(flow('app com.example\nassert text=Cart\ntap text=Pay\n'))).toBe(false);
    expect(checksAtEnd(flow('app com.example\ntap text=Pay\nvisual paid\nscreenshot end\n'))).toBe(
      true,
    );
  });

  it('lists a literal typed into a password field, and a long one, but not a secret by its name', () => {
    const typed = flow(
      [
        'app com.example',
        'secret PASSWORD',
        'type "hunter2" id=password',
        'type "${PASSWORD}" id=password',
        'type "Ada" id=name',
        `type "${'x'.repeat(30)}" id=note`,
      ].join('\n'),
    );
    expect(looksSecret(typed)).toEqual(['step 1', 'step 4']);
  });

  it('keeps a slowdown under its measure, or under the name of its flow', () => {
    expect(scenarioOf({ dir: '/d' })).toBe('launch');
    expect(scenarioOf({ dir: '/d', measure: 'scroll' })).toBe('scroll');
    expect(scenarioOf({ dir: '/d', measure: 'flows/checkout.flow' })).toBe('checkout');
  });

  it('reads two passes since the last change as stable, a pass and a fail as flaky', () => {
    const state = (runs: PathState['runs']): PathState => ({
      open: { path: 'make_regression_test', dir: '/d', began: 0, steps: {} },
      calls: [],
      flying: false,
      files: {},
      flow: { at: 100, inRepository: true },
      runs,
    });
    expect(twice(state([{ began: 101, passed: true }]))).toBeUndefined();
    expect(
      twice(
        state([
          { began: 50, passed: false },
          { began: 101, passed: true },
          { began: 102, passed: true },
        ]),
      ),
    ).toBe('stable');
    expect(
      twice(
        state([
          { began: 101, passed: true },
          { began: 102, passed: false, failed: 'step 3' },
        ]),
      ),
    ).toBe('flaky');
    expect(
      twice(
        state([
          { began: 90, passed: true },
          { began: 101, passed: true },
        ]),
      ),
    ).toBeUndefined();
  });
});
