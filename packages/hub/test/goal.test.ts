import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { goalPrompts, goalText } from '../src/goal.js';
import { pathState } from '../src/path-state.js';

const SERIAL = 'emulator-5554';
let state: string;

beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const contextOf = (device = new FakeDevice(SERIAL)) => {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: SERIAL, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  return new ServerContext(DEFAULT_POLICY, [provider]);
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
    expect(text).toContain('the flight recorder: verified on an emulator, 2026-11-17.');
    expect(text).toContain('4. Do it (person):');
    ctx.close();
  });

  it('goes on with the goal open, and leaves another one as it is', async () => {
    const ctx = contextOf();
    await goalText(ctx, 'make_regression_test', { flow: 'flows/checkout.flow' });
    expect(await goalText(ctx, 'make_regression_test', {})).toMatch(
      /Gone on with, since .*: 0 of 7 done/,
    );
    await expect(goalText(ctx, 'check_slowdown', { measure: 'launch' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: expect.stringMatching(
        /^nothing opened: make_regression_test is open on emulator-5554 since /,
      ) as unknown,
      hint: expect.stringContaining('new: yes') as unknown,
    });
    expect((await pathState(SERIAL))?.open.path).toBe('make_regression_test');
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
      hint: 'give measure: launch, scroll, or a .flow file to measure by',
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
    const { list } = goalPrompts(contextOf());
    expect(list.map((p) => [p.name, p.arguments.map((a) => a.name)])).toEqual([
      ['reproduce_bug', ['device', 'app', 'new']],
      ['check_slowdown', ['device', 'app', 'measure', 'new']],
      ['make_regression_test', ['device', 'app', 'flow', 'new']],
    ]);
    for (const p of list) expect(p.description.length).toBeGreaterThan(40);
  });
});
