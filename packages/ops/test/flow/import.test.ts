import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, ServerContext } from '../../src/index.js';
import { callerOf, flowHelpers, SECRET } from './harness.js';

const LOGIN = `appId: dev.app
---
- launchApp
- runFlow: parts/sign-in.yaml
- tapOn:
    point: "50%,50%"
`;
const SIGN_IN = 'appId: dev.app\n---\n- tapOn: Sign in\n- waitForAnimationToEnd\n';

describe('run_flow import', () => {
  let dir: string;
  let device: FakeDevice;
  const { context, refusal } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-import-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  const call = (args: Record<string, unknown>, secrets: string[] = []) =>
    callerOf(
      new ServerContext({ ...DEFAULT_POLICY, secrets, writeDirs: [join(dir, 'flows')] }, []),
    )('run_flow', { action: 'import', ...args });
  /** Maestro's files, in a folder a tool reads. */
  const maestro = (files: Record<string, string>) => {
    const at = join(dir, 'flows', '.maestro');
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(at, name)), { recursive: true });
      writeFileSync(join(at, name), text);
    }
    return at;
  };

  it('shows what a file would be, with no device, and writes nothing', async () => {
    const at = maestro({ 'login.yaml': LOGIN, 'parts/sign-in.yaml': SIGN_IN });
    const { text, data } = await call({ file: join(at, 'login.yaml') });
    expect(text.split('\n')[0]).toBe(
      '2 flows, 5 steps, shown and not written: to, a folder, writes them',
    );
    expect(text).toContain('run "parts/_sign-in.flow"');
    expect(text).toContain('commands: 3 the same, 1 nearly, 1 with no step');
    expect(text).toMatch(
      /\n {2}tapOn: a flow has no point in percents\. Instead: .*\n {4}login\.yaml:5\n/,
    );
    expect(text).toMatch(/\n {2}waitForAnimationToEnd: no step: .*\n {4}parts\/sign-in\.yaml:4\n/);
    expect(data).toMatchObject({
      flows: [join(at, 'login.flow'), join(at, 'parts', '_sign-in.flow')],
      commands: { same: 3, differs: 1, none: 1 },
      exitCode: 0,
    });
    expect(readdirSync(at)).toEqual(['login.yaml', 'parts']);
  });

  it('writes a folder as it stands into the one named, or beside its files', async () => {
    const at = maestro({
      'config.yaml': 'flows: ["**"]\n',
      'login.yaml': LOGIN,
      'parts/sign-in.yaml': SIGN_IN,
      'compose.yml': 'services: {}\n',
    });
    const to = join(dir, 'flows', 'made');
    const { text, data } = await call({ file: at, to });
    expect(text).toContain(`2 flows, 5 steps, written to ${to}`);
    expect(text).toContain('no Maestro flow: compose.yml');
    expect(data.flows).toEqual([join(to, 'login.flow'), join(to, 'parts', 'sign-in.flow')]);
    expect(readFileSync(join(to, 'login.flow'), 'utf8')).toContain('run "parts/sign-in.flow"');
    await call({ file: at, to: at });
    expect(existsSync(join(at, 'parts', 'sign-in.flow'))).toBe(true);
  });

  it('replaces no file unless told, and then writes none of them', async () => {
    const at = maestro({ 'a.yaml': SIGN_IN, 'b.yaml': SIGN_IN, 'b.flow': 'launch\n' });
    const e = await refusal(call({ file: at, to: at }));
    expect(e.message).toContain(`${join(at, 'b.flow')} exists`);
    expect(existsSync(join(at, 'a.flow'))).toBe(false);
    await call({ file: at, to: at, overwrite: true });
    expect(readFileSync(join(at, 'b.flow'), 'utf8')).toContain('tap text="Sign in"');
  });

  it('leaves the folder as it was where one of them cannot be written', async () => {
    const at = maestro({ 'a.yaml': LOGIN, 'parts/sign-in.yaml': SIGN_IN, 'b.yaml': SIGN_IN });
    const to = join(dir, 'flows', 'made');
    mkdirSync(to);
    // where a folder is to be
    writeFileSync(join(to, 'parts'), 'mine\n');
    writeFileSync(join(to, 'b.flow'), 'launch\n');
    const e = await refusal(call({ file: at, to, overwrite: true }));
    expect(e.message).toContain('_sign-in.flow');
    expect(readdirSync(to)).toEqual(['b.flow', 'parts']);
    expect(readFileSync(join(to, 'b.flow'), 'utf8')).toBe('launch\n');
  });

  it('gives two files whose names differ by their case two flows, as a Mac holds one name of them', async () => {
    const at = maestro({
      'Pay.yaml': 'appId: dev.app\n---\n- tapOn: One\n',
      'pay.yml': 'appId: dev.app\n---\n- tapOn: Two\n',
    });
    const to = join(dir, 'flows', 'made');
    const { data } = await call({ file: at, to });
    const texts = (data.flows ?? []).map((f) => readFileSync(f, 'utf8'));
    expect(texts.join('')).toMatch(/One[^]*Two|Two[^]*One/);
  });

  it('reads no device or pipe a file names, which would never end', async () => {
    const at = maestro({ 'a.yaml': 'appId: dev.app\n---\n- runFlow: pipe.yaml\n- back\n' });
    execFileSync('mkfifo', [join(at, 'pipe.yaml')]);
    const { text } = await call({ file: join(at, 'a.yaml') });
    expect(text).toContain('pipe.yaml cannot be read: it is no file');
  });

  it('refuses a file that is no Maestro flow, one it cannot read, and a folder with none', async () => {
    const at = maestro({ 'a.yaml': 'services: {}\n', 'b.yaml': 'appId: x\n---\n- tapOn: "a\n' });
    const none = await refusal(call({ file: join(at, 'a.yaml') }));
    expect([none.code, none.message]).toEqual([
      'INVALID_ARGUMENT',
      `${join(at, 'a.yaml')}: not a Maestro flow`,
    ]);
    expect(none.hint).toContain('appId:');
    expect((await refusal(call({ file: join(at, 'b.yaml') }))).message).toContain('b.yaml: line 4');
    const empty = maestro({ 'empty/notes.txt': '' });
    expect((await refusal(call({ file: join(empty, 'empty') }))).code).toBe('NOT_FOUND');
    expect((await refusal(call({ file: join(empty, 'empty', 'notes.txt') }))).message).toContain(
      '.yaml',
    );
    expect((await refusal(call({}))).message).toContain('import needs file');
    expect((await refusal(call({ file: at, params: ['A=1'] }))).message).toContain('no params');
  });

  it('goes on past a file of a folder it cannot read, and does not call that done', async () => {
    const at = maestro({ 'a.yaml': SIGN_IN, 'b.yaml': 'appId: x\n---\n- tapOn: "a\n' });
    const { text, data } = await call({ file: at });
    expect(text).toMatch(/\nnot read: b\.yaml: line 4: not YAML/);
    expect(data).toMatchObject({ exitCode: 1, flows: [join(at, 'a.flow')] });
  });

  it('reads and writes only where a tool does, a file another runs too', async () => {
    writeFileSync(join(dir, 'out.yaml'), SIGN_IN);
    const at = maestro({ 'a.yaml': 'appId: dev.app\n---\n- runFlow: ../../out.yaml\n- back\n' });
    symlinkSync(join(dir, 'out.yaml'), join(at, 'link.yaml'));
    expect((await refusal(call({ file: join(dir, 'out.yaml') }))).code).toBe('POLICY_DENIED');
    expect((await refusal(call({ file: join(at, 'link.yaml') }))).code).toBe('POLICY_DENIED');
    expect((await refusal(call({ file: at, to: dir }))).code).toBe('POLICY_DENIED');
    const { text } = await call({ file: join(at, 'a.yaml') });
    expect(text).toContain('out.yaml cannot be read: it is outside the folders a tool reads in');
    expect(text).not.toContain('Sign in');
  });

  it('hands out no listed secret, in a flow or in what it says', async () => {
    const at = maestro({
      'a.yaml': `appId: dev.app\n---\n- inputText: ${SECRET}\n`,
      'b.yaml': `appId: dev.app\n---\n- tapOn: ["${SECRET}"]\n- ${SECRET}: 1\n- back\n`,
      'c.yaml': `appId: dev.app\nenv: { WORD: ${SECRET} }\n---\n- inputText: \${WORD}\n`,
    });
    const to = join(dir, 'flows', 'made');
    for (const file of ['a.yaml', 'b.yaml', 'c.yaml']) {
      const e = await refusal(call({ file: join(at, file), to }, [SECRET]));
      expect(e.message, file).toMatch(/holds a listed secret, SECRET_1/);
      expect(`${e.message}${String(e.hint)}`).not.toContain(SECRET);
    }
    expect(existsSync(to)).toBe(false);
  });

  it('writes flows that run', async () => {
    const at = maestro({ 'a.yaml': 'appId: dev.app\n---\n- tapOn:\n    id: nowhere\n' });
    await call({ file: at, to: at });
    const ran = await refusal(
      callerOf(context())('run_flow', { action: 'run', file: join(at, 'a.flow') }),
    );
    expect(ran.message).toContain('tap id=nowhere');
  });
});
