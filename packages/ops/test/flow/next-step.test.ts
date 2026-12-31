import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callerOf, flowHelpers, SECRET } from './harness.js';

/** What to do next, at the end of a flow's answer: a call an agent can make with no shell, a command at a terminal. */
describe('what to do next with a flow', () => {
  let dir: string;
  let device: FakeDevice;
  const { context, refusal, recorded } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const written = (body: string) => {
    const file = join(dir, 'flows', 'a.flow');
    mkdirSync(join(dir, 'flows'), { recursive: true });
    writeFileSync(file, body);
    return file;
  };
  const byAgent = <T>(fn: () => Promise<T>) => inCall({ callsTools: true }, fn);

  it('goes on from the step that failed, with the names it is to be given again and none of their values', async () => {
    const file = written(
      'app dev.app\nsecret CODE\nlaunch\nassert text="${CODE}" timeoutMs=1\nlaunch\n',
    );
    const run = () =>
      refusal(callerOf(context())('run_flow', { action: 'run', file, params: [`CODE=${SECRET}`] }));
    const agent = await byAgent(run);
    expect(agent.message).toMatch(/^to go on from here: .*$/m);
    expect(agent.message.split('\n').at(-1)).toBe(
      `to go on from here: run_flow run with file: "${file}", from: 2, params: ["CODE=…"]`,
    );
    expect(agent.message).not.toContain(SECRET);
    expect((await run()).message.split('\n').at(-1)).toBe(
      `to go on from here: appdyno run-flow run ${file} --from 2 --param CODE=…`,
    );
  });

  it('names every value a run lacks, and how whoever asked gives it', async () => {
    const file = written(
      'app dev.app\nparam WHO\nsecret CODE\ntype "${WHO}" id=name\ntype "${CODE}" id=name\n',
    );
    const run = () => refusal(callerOf(context())('run_flow', { action: 'run', file }));
    expect((await byAgent(run)).message).toBe(
      `${file}: no value for WHO, CODE: call again with params: ["WHO=…", "CODE=…"], or envFile`,
    );
    expect((await run()).message).toBe(
      `${file}: no value for WHO, CODE: run it again with --param WHO=… --param CODE=… or --env-file, or set it in the environment`,
    );
  });

  it('ends a saved flow with the call that runs it', async () => {
    const call = callerOf(context());
    const save = () =>
      recorded(call, async () => {
        await call('launch_app');
        await call('tap_screen', { selector: { text: 'Form' } });
        await call('type_text', { text: 'Ada', selector: { id: 'name' } });
      });
    const { file } = await save();
    const last = (r: { text: string }) => r.text.split('\n').at(-1);
    const again = (more: object = {}) =>
      call('run_flow', { action: 'save', file, overwrite: true, ...more });
    expect(last(await byAgent(again))).toBe(`to run it: run_flow run with file: "${file}"`);
    expect(last(await again())).toBe(`to run it: appdyno run-flow run ${file}`);
    expect(last(await byAgent(() => again({ params: ['WHO=Ada'] })))).toBe(
      `to run it: run_flow run with file: "${file}", params: ["WHO=…"]`,
    );
  });

  it('says where the page of a test is, which gives a person the command that goes on from what failed', async () => {
    const file = written('app dev.app\nlaunch\nassert text="Nowhere" timeoutMs=1\n');
    const to = join(dir, 'state', 'exports', 'report');
    const r = await byAgent(() => callerOf(context())('run_flow', { action: 'test', file, to }));
    expect(r.text.split('\n').at(-1)).toBe(`report: ${join(to, 'index.html')}`);
    expect(r.text).toContain(` | rerun: run_flow test with file: "${file}"\n`);
    expect(r.text).not.toContain('appdyno ');
    expect(readFileSync(join(to, 'index.html'), 'utf8')).toContain(
      `to go on from here: appdyno run-flow run ${file} --from 2`,
    );
  });

  it('saves a baseline a visual step lacks by a call, or by the flag of the command', async () => {
    const file = written('app dev.app\nlaunch\nvisual home\n');
    const png = join(dir, 'flows', 'baselines', 'home.png');
    const run = () => refusal(callerOf(context())('run_flow', { action: 'run', file }));
    expect((await byAgent(run)).message).toBe(
      `${file}:3: no baseline ${png}: check_screen visual_baseline with name: "home", dir: "${join(dir, 'flows', 'baselines')}" saves it`,
    );
    expect((await run()).message).toBe(
      `${file}:3: no baseline ${png}: this command with --update-baselines saves it`,
    );
  });
});
