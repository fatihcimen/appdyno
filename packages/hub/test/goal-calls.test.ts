import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall, must, type DeviceProvider } from '@appdyno/core';
import { argumentsFor, DEFAULT_POLICY, opsFor, ServerContext, ToolError } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { goalText, type GoalAsk } from '../src/goal.js';
import { pathState } from '../src/path-state.js';
import { pathOf } from '../src/paths.js';

const SERIAL = 'emulator-5554';
let state: string;
let project: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
  project = mkdtempSync(join(tmpdir(), 'appdyno-project-'));
  process.env.APPDYNO_STATE_DIR = state;
  // a goal's folder, and its flow, are in the project the server runs in, apart from its state: here, this test's own
  vi.spyOn(process, 'cwd').mockReturnValue(project);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(state, { recursive: true, force: true });
  rmSync(project, { recursive: true, force: true });
});

const ASKS: [string, GoalAsk][] = [
  ['reproduce_bug', { app: 'com.example', new: true }],
  ['check_slowdown', { app: 'com.example', measure: 'launch', new: true }],
  ['check_slowdown', { app: 'com.example', measure: 'scroll', new: true }],
  ['check_slowdown', { app: 'com.example', measure: 'flows/a.flow', new: true }],
  ['make_regression_test', { flow: 'flows/a.flow', new: true }],
];

/** A server's context on a fake device of its own. */
function contextOn() {
  const device = new FakeDevice(SERIAL);
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: SERIAL, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  return new ServerContext(DEFAULT_POLICY, [provider]);
}

it("reads an agent's own call as the device's activity keeps it", async () => {
  const ctx = contextOn();
  await goalText(ctx, 'reproduce_bug', { app: 'com.example' });
  const op = must(opsFor(ctx).run_flow, 'run_flow');
  await inCall({}, () => op.handler(argumentsFor(op, { action: 'record' })));
  const s = must(await pathState(SERIAL), 'the goal');
  expect(s.calls.find((c) => c.tool === 'run_flow')).toMatchObject({
    ok: true,
    args: { action: 'record' },
  });
  ctx.close();
});

it('prints only calls their tools take as written', { timeout: 60_000 }, async () => {
  const refused: string[] = [];
  for (const [id, ask] of ASKS) {
    const ctx = contextOn();
    await goalText(ctx, id, ask);
    const s = must(await pathState(SERIAL), 'the goal just opened');
    const ops = opsFor(ctx);
    for (const st of pathOf(s.open.path).steps)
      // ask_person waits for a person: its words are all it takes, as the schema test holds
      for (const call of (st.calls?.(s.open, s) ?? []).filter((c) => c.tool !== 'ask_person')) {
        const op = must(ops[call.tool], call.tool);
        // a fake has no app and no file: what it lacks is refused otherwise, and a wait is cut short
        const e: unknown = await inCall({ signal: AbortSignal.timeout(1_000) }, () =>
          op.handler(argumentsFor(op, call.args)),
        ).then(
          () => undefined,
          (x: unknown) => x,
        );
        if (e instanceof ToolError && e.code === 'INVALID_ARGUMENT')
          refused.push(`${id} ${st.id}: ${call.tool} ${JSON.stringify(call.args)}: ${e.message}`);
      }
    ctx.close();
  }
  expect(refused).toEqual([]);
});
