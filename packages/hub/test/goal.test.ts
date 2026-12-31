import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext, TOOLSETS } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { goalPrompts, goalText, type GoalAsk } from '../src/goal.js';
import { windowContext } from '../src/measures.js';
import type { PathId } from '../src/path-checks.js';
import { closePath, pathState } from '../src/path-state.js';
import { paths } from '../src/paths.js';

const SERIAL = 'emulator-5554';
let state: string;

beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const contextOf = (
  device = new FakeDevice(SERIAL),
  options: ConstructorParameters<typeof ServerContext>[2] = {},
) => {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: SERIAL, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  return new ServerContext(DEFAULT_POLICY, [provider], options);
};

describe('a goal for an agent', () => {
  it('opens on the device in use, with each call filled in and what was run where', async () => {
    const ctx = contextOf();
    const text = await goalText(ctx, 'reproduce_bug', { app: 'com.example' });
    const open = (await pathState(SERIAL))?.open;
    expect(open).toMatchObject({ path: 'reproduce_bug', app: 'com.example' });
    expect(text).toContain(`reproduce_bug: Reproduce a bug, on ${SERIAL}, app com.example.`);
    expect(text).toContain(`Folder: ${String(open?.dir)}.`);
    expect(text).toContain(
      '1. Start from a known place: launch_app {"app":"com.example","restart":true}.',
    );
    expect(text).toContain(
      // a call names the folder from where the server runs, as it is under it
      `record_session {"kind":"flight","action":"start","dir":"${relative(process.cwd(), String(open?.dir))}"}`,
    );
    // when a step was last seen to work is a record of ours, and no part of what is asked of an agent
    expect(text).not.toMatch(/verified on|\b20\d\d-\d\d-\d\d\. /);
    expect(text).toContain('4. Make the bug happen (person):');
    ctx.close();
  });

  it('goes on with the goal open, and leaves another one as it is', async () => {
    const ctx = contextOf();
    const opened = await goalText(ctx, 'make_regression_test', { flow: 'flows/checkout.flow' });
    // an agent reads the tool a step with nothing to call is done by, which the window names to no person
    expect(opened).toContain(
      'End with a check: A flow with no check passes whatever the app shows. Find what proves that it worked with check_element,',
    );
    expect(await goalText(ctx, 'make_regression_test', {})).toMatch(
      /Gone on with, since .*: 0 of 7 done/,
    );
    await expect(goalText(ctx, 'check_slowdown', { measure: 'launch' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: expect.stringMatching(
        /^nothing opened: make_regression_test is open on emulator-5554 since /,
      ) as unknown,
      hint: 'go on with it as it is, or run it again with --new to close it and begin this one',
    });
    // a client that asked by a prompt gives the prompt's own argument
    await expect(
      goalPrompts(ctx, []).get('check_slowdown', { measure: 'launch' }),
    ).rejects.toMatchObject({
      hint: 'go on with it as it is, or ask again with new: yes to close it and begin this one',
    });
    expect((await pathState(SERIAL))?.open.path).toBe('make_regression_test');
    ctx.close();
  });

  it('reads no flow outside the folders a tool reads, and says nothing of whether it is there', async () => {
    const ctx = contextOf();
    const away = mkdtempSync(join(tmpdir(), 'appdyno-goal-away-'));
    writeFileSync(join(away, 'a.flow'), 'app dev.app\nlaunch\n');
    for (const flow of [join(away, 'a.flow'), join(away, 'none.flow')])
      await expect(goalText(ctx, 'make_regression_test', { flow })).rejects.toMatchObject({
        code: 'POLICY_DENIED',
      });
    expect(await pathState(SERIAL)).toBeUndefined();
    ctx.close();
  });

  it('opens nothing for the goal open on another file, and names the file it is on', async () => {
    const ctx = contextOf();
    await goalText(ctx, 'make_regression_test', { flow: 'flows/a.flow' });
    await expect(goalText(ctx, 'make_regression_test', { flow: 'flows/b.flow' })).rejects.toThrow(
      new RegExp(
        `^nothing opened: make_regression_test is open on ${SERIAL} with flow .*flows/a\\.flow since `,
      ),
    );
    expect((await pathState(SERIAL))?.open.flow).toMatch(/flows\/a\.flow$/);
    ctx.close();
  });

  it('closes what is open and begins again when asked anew, and says what it closed', async () => {
    const ctx = contextOf();
    await goalText(ctx, 'make_regression_test', { flow: 'flows/a.flow' });
    const again = await goalText(ctx, 'check_slowdown', { measure: 'scroll', new: true });
    expect(again).toMatch(/Closed make_regression_test, open since .*\nOpened now\./);
    expect((await pathState(SERIAL))?.open).toMatchObject({
      path: 'check_slowdown',
      measure: 'scroll',
    });
    ctx.close();
  });

  it("holds the hub's window to the baselines of the server that took the goal up, in its own folder", async () => {
    const device = new FakeDevice(SERIAL);
    const measurements = join(state, 'measurements');
    const perf = join(state, 'project/.appdyno/perf');
    const agent = contextOf(device, { storage: { measurements, perf } });
    await goalText(agent, 'check_slowdown', { app: 'com.example', measure: 'launch' });
    // the baseline that server kept for the goal's app and measure, on the one kind of device measured
    mkdirSync(join(measurements, 'runs/com.example/launch/C'), { recursive: true });
    mkdirSync(join(perf, 'baselines/com.example/launch'), { recursive: true });
    const run = { at: '2026-11-20T00:00:00.000Z', samples: [700], build: {}, noise: [] };
    const metric = { unit: 'ms', better: 'lower', runs: [run, run, run] };
    writeFileSync(
      join(perf, 'baselines/com.example/launch/C.json'),
      JSON.stringify({
        schema: 1,
        app: 'com.example',
        scenario: 'launch',
        deviceClass: 'C',
        metrics: { 'launch.ttid_ms': metric },
      }),
    );
    // the hub stands in a folder of its own, as the Mac app does
    const hub = contextOf(device, { storage: { measurements, perf: join(state, 'hub') } });
    const s = await pathState(SERIAL, { measurements, perfDir: hub.perfDir });
    expect(s?.open.perf).toBe(perf);
    expect(s?.perf?.baseline).toBe(true);
    expect(windowContext(hub, device).perfDir).toBe(perf);
    closePath(SERIAL);
    expect(windowContext(hub, device).perfDir).toBe(join(state, 'hub'));
    agent.close();
  });

  it('takes an app left blank, as a client sends it, for none', async () => {
    const ctx = contextOf();
    expect(await goalText(ctx, 'reproduce_bug', { app: '' })).toContain(
      'launch_app {"restart":true}',
    );
    ctx.close();
  });

  it('begins a test with its flow and a slowdown with its measure, and goes on with either without', async () => {
    const ctx = contextOf();
    await expect(goalText(ctx, 'check_slowdown', {})).rejects.toMatchObject({
      message: 'check_slowdown begins with measure',
      hint: 'give --measure: launch, scroll, or a .flow file to measure by',
    });
    await expect(goalText(ctx, 'make_regression_test', {})).rejects.toThrow(
      'make_regression_test begins with flow',
    );
    expect(await pathState(SERIAL)).toBeUndefined();
    await goalText(ctx, 'check_slowdown', { measure: 'launch' });
    expect(await goalText(ctx, 'check_slowdown', {})).toContain('1. [done] What to measure');
    ctx.close();
  });

  it('reads the build the path found from the list of apps, where a device tells no more', async () => {
    const device = new FakeDevice(SERIAL);
    device.apps = {
      listApps: () => Promise.resolve([{ id: 'com.example', version: '5.2.0' }]),
    } as unknown as FakeDevice['apps'];
    const ctx = contextOf(device);
    await goalText(ctx, 'check_slowdown', { app: 'com.example', measure: 'launch' });
    expect((await pathState(SERIAL))?.open.found?.build).toBe('5.2.0');
    ctx.close();
  });

  it('is refused by a name no goal has', async () => {
    await expect(goalText(contextOf(), 'reproduce', {})).rejects.toThrow(/no goal reproduce/);
  });

  it('is a prompt for each goal, with what each is asked', () => {
    const { list } = goalPrompts(contextOf(), Object.values(TOOLSETS).flat());
    expect(list.map((p) => [p.name, p.arguments.map((a) => a.name)])).toEqual([
      ['reproduce_bug', ['device', 'app', 'new']],
      ['check_slowdown', ['device', 'app', 'measure', 'new']],
      ['make_regression_test', ['device', 'app', 'flow', 'new']],
    ]);
    // what a goal does not begin without has a field a client asks a person to fill
    expect(
      list.flatMap((p) => p.arguments.flatMap((a) => (a.required ? [`${p.name} ${a.name}`] : []))),
    ).toEqual(['check_slowdown measure', 'make_regression_test flow']);
    for (const p of list) expect(p.description.length).toBeGreaterThan(40);
  });

  it('tells an agent to call every tool its prompt is offered by, and none besides, whatever it measures', async () => {
    const ctx = contextOf();
    const every: string[] = Object.values(TOOLSETS).flat();
    const asks: [PathId, GoalAsk][] = [
      ['reproduce_bug', {}],
      ['check_slowdown', { measure: 'launch' }],
      ['check_slowdown', { measure: 'scroll' }],
      ['check_slowdown', { measure: 'flows/journey.flow' }],
      ['make_regression_test', { flow: 'flows/checkout.flow' }],
    ];
    const named = new Map<string, Set<string>>();
    for (const [id, ask] of asks) {
      const text = await goalText(ctx, id, { ...ask, new: true });
      const tools = named.get(id) ?? new Set<string>();
      for (const t of every.filter((t) => new RegExp(`\\b${t}\\b`).test(text))) tools.add(t);
      named.set(id, tools);
    }
    for (const p of paths)
      expect([...(named.get(p.id) ?? [])].sort(), p.id).toEqual([...p.tools].sort());
    // one whose tool is left out is not offered
    const offered = every.filter((t) => t !== 'capture_network');
    expect(goalPrompts(ctx, offered).list.map((p) => p.name)).toEqual([
      'check_slowdown',
      'make_regression_test',
    ]);
    ctx.close();
  });
});
