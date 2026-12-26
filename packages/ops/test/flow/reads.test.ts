import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFlow, ToolError } from '../../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { ANYWHERE, callerOf, flowHelpers, SECRET } from './harness.js';

/** What no answer may hold: the text of a file outside the folders a server reads. */
const SENTINEL = 'outside-sentinel-5f3a';

describe('what a flow reads, and what an export writes', () => {
  let dir: string;
  let device: FakeDevice;
  const { context, refusal } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-reads-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
  });
  afterEach(() => vi.unstubAllEnvs());

  const at = (file: string, text: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };
  /** In a folder the server reads in. */
  const kept = (name: string, text: string) => at(join(dir, 'flows', name), text);
  /** Beside it, in none. */
  const away = (name: string, text: string) => at(join(dir, 'away', name), text);
  /** A refusal whole, as a client may show any part of it. */
  const said = (e: ToolError) => `${e.message}\n${e.hint ?? ''}\n${JSON.stringify(e)}`;
  const exported = (file: string, to?: string) =>
    refusal(callerOf(context([SECRET]))('run_flow', { action: 'export', file, ...(to && { to }) }));

  it('refuses a flow outside the folders a server reads before a byte of it is read, there or not', async () => {
    const file = away('example.flow', `app dev.app\ntype "${SENTINEL}" id=name\n`);
    const e = await exported(file);
    expect(e.code).toBe('POLICY_DENIED');
    expect(e.message).toContain(`${file} is outside the folders this server reads and writes in`);
    expect(said(e)).not.toContain(SENTINEL);
    // one that is not there is refused the same, so that a refusal says nothing of what is there
    expect((await exported(join(dir, 'away', 'none.flow'))).code).toBe('POLICY_DENIED');
    expect((await exported(join(dir, 'flows', 'none.flow'))).code).toBe('NOT_FOUND');
  });

  it('refuses a link named .flow that leads out, to a file of any kind', async () => {
    const text = away('notes.txt', `${SENTINEL}\nno flow at all\n`);
    mkdirSync(join(dir, 'flows'));
    symlinkSync(text, join(dir, 'flows', 'link.flow'));
    const e = await exported(join(dir, 'flows', 'link.flow'));
    expect(e.code).toBe('POLICY_DENIED');
    expect(said(e)).not.toContain(SENTINEL);
  });

  it('refuses a flow that brings in one outside: a run, a setup, a folder above its own, or the project file', async () => {
    away('inner.flow', `type "${SENTINEL}" id=name\n`);
    const runs = kept('runs.flow', 'app dev.app\nlaunch\nrun ../away/inner.flow\n');
    const sets = kept('sets.flow', 'app dev.app\nsetup ../away/inner.flow\nlaunch\n');
    for (const file of [runs, sets]) {
      const e = await exported(file);
      expect(e.code).toBe('POLICY_DENIED');
      expect(e.message).toContain(join(dir, 'away', 'inner.flow'));
      expect(said(e)).not.toContain(SENTINEL);
    }
    // the project's root is above the folder the server reads: its shared setup and its file are outside
    mkdirSync(join(dir, '.git'));
    const plain = kept('plain.flow', 'app dev.app\nlaunch\n');
    const shared = at(join(dir, '_setup.flow'), `type "${SENTINEL}" id=name\n`);
    const setup = await exported(plain);
    expect(setup.message).toContain(shared);
    expect(said(setup)).not.toContain(SENTINEL);
    rmSync(shared);
    at(join(dir, '.appdyno', 'test.json'), `{"fresh": "${SENTINEL}`);
    const project = await exported(plain);
    expect(project.code).toBe('POLICY_DENIED');
    expect(project.message).toContain(join(dir, '.appdyno', 'test.json'));
    expect(said(project)).not.toContain(SENTINEL);
  });

  it('runs no test of a folder outside, nor of a folder with a link in it that leads out', async () => {
    away('a.flow', 'app dev.app\nlaunch\n');
    const call = callerOf(context());
    const outside = await refusal(call('run_flow', { action: 'test', file: join(dir, 'away') }));
    expect(outside.code).toBe('POLICY_DENIED');
    kept('b.flow', 'app dev.app\nlaunch\n');
    symlinkSync(join(dir, 'away'), join(dir, 'flows', 'more'));
    const linked = await refusal(call('run_flow', { action: 'test', file: join(dir, 'flows') }));
    expect(linked.code).toBe('POLICY_DENIED');
    expect(linked.message).toContain(join(dir, 'flows', 'more', 'a.flow'));
    expect(device.calls).toEqual([]);
  });

  it('reads a flow in the folders by its real path, whatever link above it names it', async () => {
    const file = realpathSync(kept('plain.flow', 'app dev.app\nlaunch\n'));
    const out = await callerOf(context())('run_flow', { action: 'export', file });
    expect(out.text).toContain('launchApp');
  });

  it('reads them all where a person names them, as their command line or program does', () => {
    away('inner.flow', 'tap id=go\n');
    const file = away('outer.flow', 'app dev.app\nlaunch\nrun inner.flow\n');
    expect(readFlow(file, ANYWHERE).steps.map((st) => st.action)).toEqual(['launch', 'tap']);
  });

  it('refuses to export a flow that holds a listed secret as it is, naming its step and SECRET_n, never its value', async () => {
    const to = join(dir, 'state', 'exports', 'out.yaml');
    const typed = kept('typed.flow', `app dev.app\nlaunch\ntype "${SECRET}" id=password\n`);
    const e = await exported(typed, to);
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(e.message).toBe(
      `${typed}:3 (type) holds a listed secret, SECRET_1, as it is: an export would write it in the clear`,
    );
    expect(e.hint).toContain('${SECRET_1}');
    expect(said(e)).not.toContain(SECRET);
    expect(existsSync(to)).toBe(false);
    // in another file's step, and in what a step looks for
    kept('inner.flow', `tap text="Hello ${SECRET}"\n`);
    const runs = kept('runs.flow', 'app dev.app\nlaunch\nrun inner.flow\n');
    const inner = await exported(runs, to);
    expect(inner.message).toContain(`${join(dir, 'flows', 'inner.flow')}:1 (tap)`);
    expect(said(inner)).not.toContain(SECRET);
    // named as the refusal says, it exports as a name Maestro fills
    const named = kept(
      'named.flow',
      'app dev.app\nsecret SECRET_1\nlaunch\ntype "${SECRET_1}" id=p\n',
    );
    const out = await callerOf(context([SECRET]))('run_flow', {
      action: 'export',
      file: named,
      to,
    });
    expect(out.text).toContain('${SECRET_1}');
    expect(`${out.text}${JSON.stringify(out.data)}`).not.toContain(SECRET);
  });
});
