import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { callBy, callClient, must, nextStep, type DeviceProvider } from '@appdyno/core';
import { createServer } from '@appdyno/mcp';
import { DEFAULT_POLICY, opsFor, ServerContext } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps } from '@appdyno/testing/calls.js';
import {
  askOnTerminal,
  cliSessionFile,
  commandsFor,
  deviceFlag,
  flowWords,
  listOf,
  takeFlag,
} from '../src/index.js';
import { madeFiles } from '@appdyno/testing/served-folder.js';

describe('commands from the operations', () => {
  let device: FakeDevice;
  let ops: ReturnType<typeof opsFor>;
  const run = async (name: string, ...argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await must(commandsFor(ops)[name], name).run(argv, {
      out: (s) => out.push(s),
      err: (s) => err.push(s),
    });
    return { code, out, err };
  };

  const oneDevice = (): DeviceProvider => ({
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  });

  beforeEach(() => {
    device = new FakeDevice();
    ops = checkedOps(
      new ServerContext({ ...DEFAULT_POLICY, writeDirs: [tmpdir()] }, [oneDevice()], {
        app: 'dev.app',
      }),
    );
  });

  it('takes the first bare words of an op as its action, and what else it must be told from a list', async () => {
    const r = await run('record-session', 'report', 'stop');
    expect(r.code).toBe(1);
    expect(r.err.join('')).toMatch(/no report is open/);
    expect((await run('record-session', 'report', 'nothing')).err.join('')).toMatch(
      /--action: Invalid option: expected one of "start"\|/,
    );
    expect((await run('record-session', 'report', 'stop', 'stop')).err.join('')).toMatch(
      /unexpected word: stop/,
    );
    // what a caller reaches for there says where it is
    expect((await run('manage-app', 'launch')).err.join('')).toMatch(
      /--action: manage_app has no launch: appdyno launch-app starts an app, and with --restart starts it fresh/,
    );
  });

  it('says what to do next in commands, though a refusal is worded by the names of tools', async () => {
    ops = checkedOps(new ServerContext(DEFAULT_POLICY, [oneDevice()]));
    const r = await run('launch-app');
    expect(r.err.join('\n')).toContain(
      '  appdyno manage-app list names the installed apps by id; appdyno use-device --app selects one for the calls after',
    );
  });

  it('writes a next step with the first words each command takes', async () => {
    for (const op of Object.values(ops)) {
      const line = must((await run(op.name.replaceAll('_', '-'), '--help')).out[0], 'its help');
      const first = must(line.split('\n')[0], 'its first line').split(' ').slice(2, -1);
      const words = first.map((w) => must(w.split('|')[0], 'a word'));
      const { properties = {} } = z.toJSONSchema(op.input, { io: 'input' }) as {
        properties?: Record<string, { enum?: unknown[] }>;
      };
      const args = Object.keys(properties).flatMap((k) =>
        properties[k]?.enum && first.includes(properties[k].enum.join('|'))
          ? [[k, must(properties[k].enum[0], 'a value')]]
          : [],
      );
      expect(nextStep(op.name, Object.fromEntries(args) as Record<string, unknown>), line).toBe(
        ['appdyno', op.name.replaceAll('_', '-'), ...words].join(' '),
      );
    }
  });

  it("exits 1 where a test run's verdict is FAIL, and 0 where it passed", async () => {
    const dir = madeFiles(['good.flow', 'bad.flow']);
    writeFileSync(join(dir, 'good.flow'), 'app dev.app\nassert text="Form"\n');
    writeFileSync(join(dir, 'bad.flow'), 'app dev.app\nassert text="Nowhere" timeoutMs=1\n');
    const test = (file: string) =>
      run('run-flow', 'test', join(dir, file), '--to', join(dir, 'artifacts'));
    const good = await test('good.flow');
    expect([good.code, good.out.join('')]).toEqual([0, expect.stringMatching(/^PASS/)]);
    const bad = await test('bad.flow');
    expect([bad.code, bad.out.join('')]).toEqual([1, expect.stringMatching(/^FAIL/)]);
  });

  it('has one command per operation, named with dashes', () => {
    const names = Object.keys(commandsFor(ops));
    expect(names).toHaveLength(Object.keys(ops).length);
    expect(names).toContain('check-element');
    expect(names).toContain('measure-performance');
    expect(names.filter((n) => n.includes('_'))).toEqual([]);
  });

  it('answers `appdyno screen` with the text of the MCP `screen`', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(ops, () => undefined).connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    const mcp = (await client.callTool({ name: 'read_screen', arguments: {} })) as {
      content: { type: string; text: string }[];
    };
    const cli = await run('read-screen');
    expect(cli.code).toBe(0);
    expect(cli.out).toEqual(mcp.content.map((c) => c.text));
    expect(cli.out[0]).toContain('Form');
  });

  it('prints the nodes of `appdyno screen --raw` after its text, one JSON line each', async () => {
    const plain = await run('read-screen');
    const raw = await run('read-screen', '--raw');
    expect(raw.code).toBe(0);
    expect(raw.out[0]).toBe(plain.out[0]);
    const nodes = raw.out.slice(1).map((l) => JSON.parse(l) as { ref?: string; type: string });
    expect(nodes.length).toBeGreaterThan(1);
    expect(nodes[0]?.type).toBe('android.widget.FrameLayout');
    expect(nodes.some((n) => n.ref && plain.out[0]?.includes(n.ref))).toBe(true);
  });

  it('types flags by the input schema, with dashes for capitals', async () => {
    expect((await run('tap-screen', '--x', '100', '--y', '350', '--hold-ms', '500')).code).toBe(0);
    expect(device.calls.at(-1)?.args[0]).toEqual({
      kind: 'longPress',
      x: 100,
      y: 350,
      durationMs: 500,
    });
    const wait = await run(
      'check-element',
      '--selector',
      '{"text":"nothing"}',
      '--check',
      'absent',
      '--timeout-ms',
      '300',
      '--read',
      'none',
    );
    expect(wait.out).toEqual(['gone']);
  });

  it('writes a screenshot in the format the name of --out says, and replaces what is there', async () => {
    Object.defineProperty(device, 'mirror', { value: {} });
    const asked: unknown[] = [];
    const shot = device.screenshot.bind(device);
    Object.assign(device, {
      screenshot: (o: { format: string }) => {
        asked.push(o.format);
        return shot();
      },
    });
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 'a.png');
    expect((await run('take-screenshot', '--out', file)).code).toBe(0);
    expect((await run('take-screenshot', '--out', file)).code).toBe(0);
    expect(existsSync(file)).toBe(true);
    expect(asked).toEqual(['png', 'png']);
    const notes = await run('take-screenshot', '--out', file.replace('a.png', 'a.txt'));
    expect(notes.code).toBe(1);
    expect(notes.err[0]).toContain('a .png, .jpg or .jpeg');
  });

  it('takes a ref typed without its @', async () => {
    const screen = (await run('read-screen')).out.join('\n');
    const ref = must(/@([a-z0-9]+) /.exec(screen)?.[1], 'a ref');
    const tap = await run('tap-screen', '--ref', ref, '--read', 'none');
    expect(tap.err).toEqual([]);
    expect(tap.code).toBe(0);
    expect(device.calls.at(-1)?.name).toBe('act');
  });

  it('takes a list of words as they are typed, as much as its JSON', async () => {
    const one = await run('measure-performance', 'snapshot', '--also', 'surface');
    expect(one.err.join('\n')).not.toContain('needs JSON');
    const two = await run('measure-performance', 'snapshot', '--also', 'surface,battery');
    expect(two.err.join('\n')).not.toContain('needs JSON');
    expect(
      (await run('measure-performance', 'snapshot', '--also', '{nope')).err.join('\n'),
    ).toContain('needs JSON');
  });

  it("takes an install's files as a JSON list", async () => {
    const given: unknown[] = [];
    device.apps = {
      install: (path: string | string[]) => {
        given.push(path);
        return Promise.resolve([]);
      },
    } as unknown as typeof device.apps;
    const p = madeFiles(['a.apk', 'a.dm']);
    const files = [join(p, 'a.apk'), join(p, 'a.dm')];
    const r = await run('manage-app', 'install', '--files', JSON.stringify(files));
    expect([r.code, r.out]).toEqual([0, [`installed ${files.join(', ')}`]]);
    expect(given).toEqual([files]);
  });

  it('takes the arguments as JSON', async () => {
    const r = await run('run-steps', '--json', '{"steps":[{"tool":"tap_screen","x":100,"y":350}]}');
    expect(r.code).toBe(0);
    expect(r.out[0]).toContain('tapped 100,350');
    expect((await run('tap-screen', '--json', '{"x":100,"y":350}')).out[0]).toContain(
      'tapped 100,350',
    );
  });

  it('takes null as none where a flag may be none, as a removed preference is', async () => {
    const removed: (string | undefined)[] = [];
    Object.assign(device.apps, {
      data: {
        prefs: () =>
          Promise.resolve({
            files: [{ name: 'p', prefs: [{ key: 'k', type: 'string', value: 'v' }] }],
            unread: [],
          }),
        setPref: (_app: string, _name: string, _key: string, value?: { value: string }) => {
          removed.push(value?.value);
          return Promise.resolve();
        },
      },
    });
    device.terminate = () => Promise.resolve();
    const r = await run(
      'transfer-files',
      '--action',
      'prefs',
      '--key',
      'k',
      '--value',
      'null',
      '--yes',
    );
    expect(r.err).toEqual([]);
    expect(removed).toEqual([undefined]);
  });

  it('says what is wrong with the words, without calling the device', async () => {
    const calls = () => device.calls.length;
    for (const [argv, why] of [
      [['--nope', '1'], /no --nope here; flags: --ref --x --y --selector --count --hold-ms --read/],
      [['--selecter', '{}'], /no --selecter here\. Did you mean --selector\?$/],
      [['--devcie', 'S'], /no --devcie here\. Did you mean --device\?$/],
      [['--hold', '800'], /no --hold here\. Did you mean --hold-ms\?$/],
      [['--x'], /--x needs a value/],
      [['--x', 'left'], /--x: /],
      [['--read', 'some'], /--read: /],
      [['stray'], /unexpected word: stray/],
      [['--json', '{bad'], /--json needs JSON/],
    ] as const) {
      const before = calls();
      const r = await run('tap-screen', ...argv);
      expect(r.code).toBe(2);
      expect(r.err.join()).toMatch(why);
      expect(calls()).toBe(before);
    }
  });

  it("says where a selector's words go, by the flag that takes them, and what to do about any words it refuses", async () => {
    const before = device.calls.length;
    const r = await run('tap-screen', '--text', 'OK', '--read', 'none');
    expect(r.code).toBe(2);
    expect(r.err).toEqual([
      'tap-screen: Unrecognized key: "text"',
      `  a target goes in a selector: --read none --selector '{"text":"OK"}'`,
    ]);
    expect(
      (await run('tap-screen', '--count', '2', '--index', '1', '--selector', '{"text":"A"}'))
        .err[1],
    ).toBe(`  a target goes in a selector: --count 2 --selector '{"text":"A","index":1}'`);
    expect((await run('tap-screen', '--x', 'left')).err[1]).toBe(
      '  --x: with y, in tap units; change that and call again: nothing was done',
    );
    expect(device.calls).toHaveLength(before);
  });

  it('calls only what has no default required', async () => {
    const help = (await run('check-element', '--help')).out.join('\n');
    expect(help).not.toContain('required; default');
    expect(help).toMatch(/--read <diff\|full\|none> {2}the screen after; default "diff"/);
    expect((await run('use-device', '--help')).out.join('\n')).toMatch(
      /--device <\w+> {2}required/,
    );
  });

  it("begins its --help with a command's first words, and run-flow's with the flags of its command line", async () => {
    const flow = (await run('run-flow', '--help')).out.join('\n');
    expect(flow.split('\n')[0]).toBe(
      'appdyno run-flow record|stop|save|run|test|export|import [flags]',
    );
    expect(flow).toContain('\n  --param <NAME=value>  a param, once for each');
    expect(flow).toContain('\n  --update-baselines  with run:');
    const shot = (await run('take-screenshot', '--help')).out.join('\n');
    expect(shot.split('\n')[0]).toBe('appdyno take-screenshot [flags]');
    expect((await run('tap-screen', '--help')).out.join('\n')).not.toContain('--param');
  });

  it('lists the device flag once, as an op that takes a device has its own', async () => {
    const help = (await run('use-device', '--help')).out.join('\n');
    expect(help.match(/^ {2}--device /gm)).toHaveLength(1);
    // a tool's device is the process's on the command line
    const tap = (await run('tap-screen', '--help')).out.join('\n');
    expect(tap.match(/^ {2}--device .*$/gm)).toEqual([
      '  --device <serial>  the device, by its serial or name, for this and the next commands',
    ]);
    expect((await run('manage-app', '--help')).out.join('\n')).toContain('--yes  yes to what');
    expect((await run('tap-screen', '--help')).out.join('\n')).not.toContain('--yes');
  });

  it('says each command in a whole sentence, or marks where it cut one', () => {
    const lines = listOf(ops).split('\n');
    expect(lines.filter((l) => l.endsWith(':'))).toEqual([]);
    expect(lines.every((l) => l.length <= 124)).toBe(true);
    for (const l of lines) expect(l).toMatch(/(\.|…)$/);
  });

  it('lists flags from the schema on --help, and does not call the device', async () => {
    const before = device.calls.length;
    const r = await run('check-element', '--help');
    expect(r.code).toBe(0);
    const help = r.out.join('\n');
    expect(help).toContain('appdyno check-element');
    for (const flag of [
      '--selector',
      '--ref',
      '--check',
      '--timeout-ms',
      '--read <diff|full|none>',
    ])
      expect(help).toContain(flag);
    expect(help).toContain('default "diff"');
    expect(device.calls.length).toBe(before);
    expect(listOf(ops)).toContain('measure-performance');
    expect(listOf(ops).split('\n')).toHaveLength(Object.keys(ops).length);
  });

  it('removes a flag from the words and gives its value', () => {
    const words = ['--x', '1', '--device', 'emulator-5612', '--y', '2'];
    expect(takeFlag(words, 'device')).toBe('emulator-5612');
    expect(words).toEqual(['--x', '1', '--y', '2']);
    expect(takeFlag(words, 'device')).toBeUndefined();
  });

  it('leaves use-device its own --device, and takes it off every other command', () => {
    const own = ['--device', 'emulator-5612'];
    expect(deviceFlag('use-device', own)).toBeUndefined();
    expect(own).toEqual(['--device', 'emulator-5612']);
    const other = ['--device', 'emulator-5612'];
    expect(deviceFlag('read-screen', other)).toBe('emulator-5612');
    expect(other).toEqual([]);
  });

  it('keeps the selection and the diff baseline between processes in a small file', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 'state', 'cli-session.json');
    const provider: DeviceProvider = {
      list: () =>
        Promise.resolve([
          { serial: 'other', state: 'device', ready: true },
          { serial: device.serial, state: 'device', ready: true },
        ]),
      handles: () => true,
      open: () => device,
    };
    const process = async (name: string, ...argv: string[]) => {
      const ctx = new ServerContext({ ...DEFAULT_POLICY, writeDirs: [tmpdir()] }, [provider], {
        storage: { remember: file },
      });
      const out: string[] = [];
      const code = await must(commandsFor(opsFor(ctx))[name], name).run(argv, {
        out: (s) => out.push(s),
        err: (s) => out.push(s),
      });
      ctx.close();
      return { code, out: out.join('\n') };
    };
    expect((await process('use-device', '--device', device.serial, '--app', 'dev.app')).code).toBe(
      0,
    );
    const screen = await process('read-screen');
    expect(screen.out).toContain('Form');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      serial: device.serial,
      app: 'dev.app',
    });
    expect(readFileSync(file, 'utf8').length).toBeLessThan(2_000);
    // a new process diffs against what the last one showed
    const again = await process('tap-screen', '--x', '5', '--y', '2390');
    expect(again.code).toBe(0);
    expect(again.out).toContain('screen unchanged');
    expect(again.out).toContain('no change seen in');
  });

  it('gives two terminals in two folders a session each', async () => {
    const other = new FakeDevice('emulator-5612');
    const provider: DeviceProvider = {
      list: () =>
        Promise.resolve(
          [device, other].map((d) => ({ serial: d.serial, state: 'device', ready: true })),
        ),
      handles: () => true,
      open: (serial) => (serial === other.serial ? other : device),
    };
    const inFolder = async (cwd: string, name: string, ...argv: string[]) => {
      const ctx = new ServerContext({ ...DEFAULT_POLICY, writeDirs: [tmpdir()] }, [provider], {
        storage: { remember: cliSessionFile(cwd) },
      });
      const out: string[] = [];
      await must(commandsFor(opsFor(ctx))[name], name).run(argv, {
        out: (s) => out.push(s),
        err: (s) => out.push(s),
      });
      ctx.close();
      return out.join('\n');
    };
    expect(cliSessionFile('/work/one')).toBe(cliSessionFile('/work/one'));
    expect(cliSessionFile('/work/one')).not.toBe(cliSessionFile('/work/two'));
    await inFolder('/work/one', 'use-device', '--device', device.serial);
    await inFolder('/work/two', 'use-device', '--device', other.serial);
    expect(await inFolder('/work/one', 'list-devices', '--selected')).toContain(device.serial);
    expect(await inFolder('/work/two', 'list-devices', '--selected')).toContain(other.serial);
  });

  it("heads a call from it Terminal, and leaves what it sets a command line's", async () => {
    const read = must(ops.read_screen, 'read_screen');
    let seen: unknown[] = [];
    ops = {
      ...ops,
      read_screen: {
        ...read,
        handler: (args) => {
          seen = [callClient(), callBy()];
          return read.handler(args);
        },
      },
    };
    expect((await run('read-screen')).code).toBe(0);
    expect(seen).toEqual(['Terminal', 'cli']);
  });

  it('prints a refusal and exits 1', async () => {
    const r = await run('tap-screen');
    expect(r).toEqual({
      code: 1,
      out: [],
      err: [
        'INVALID_ARGUMENT: give a ref, a selector, or x and y',
        '  appdyno read-screen lists the elements, each by its ref, role and words',
      ],
    });
  });

  it('prints what to do with a refusal, once', async () => {
    device.screen = 'login';
    const several = await run('tap-screen', '--json', '{"selector":{"text":"Add"}}');
    expect(several.code).toBe(1);
    expect(several.err[0]).toContain('2 elements match');
    expect(several.err[1]).toBe(
      '  give the selector an index, 0 for the first listed, or use a ref',
    );
    device.fail = new DeviceError('TIMEOUT', 'the build hung', 'the last lines of its log');
    const failed = await run('read-screen');
    expect(failed.code).toBe(1);
    expect(failed.err).toEqual(['TIMEOUT: the build hung', '  the last lines of its log']);
  });

  it('writes an image to --out, or to a temporary file it names', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 'shot.jpg');
    Object.defineProperty(device, 'mirror', { value: {} });
    const named = await run('take-screenshot', '--out', out);
    expect(named.out).toEqual([expect.stringContaining(`saved ${out}`)]);
    expect(readFileSync(out).length).toBeGreaterThan(0);
    await run('tap-screen', '--x', '100', '--y', '350');
    const temp = await run('take-screenshot');
    expect(temp.out[1]).toMatch(/appdyno-[0-9a-f]{8}\.jpeg$/);
    expect(existsSync(must(temp.out[1], 'its file'))).toBe(true);
  });
});

describe('flow on the command line', () => {
  it('takes its action and file as words, and repeats --param', () => {
    expect(
      flowWords(['run', 'a.flow', '--from', '3', '--param', 'A=1', '--param', 'B=x=y']),
    ).toEqual([
      '--action',
      'run',
      '--file',
      'a.flow',
      '--from',
      '3',
      '--params',
      '["A=1","B=x=y"]',
    ]);
    // every input of run_flow that takes a value takes the word after it, as --retries 2 and --tags smoke do
    const kebab = (key: string) => `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    type Input = { safeParse: (value: unknown) => { success: boolean } };
    const shape = must(opsFor(new ServerContext(DEFAULT_POLICY, [])).run_flow, 'run_flow').input
      .shape as Record<string, Input>;
    const valued = Object.entries(shape)
      // a command's device is the process's, taken before its words, as its help says
      .filter(
        ([key, type]) =>
          !['action', 'file', 'device'].includes(key) && !type.safeParse(true).success,
      )
      .map(([key]) => kebab(key));
    expect(valued).toEqual(expect.arrayContaining(['--retries', '--tags']));
    for (const flag of valued)
      expect(flowWords(['test', 'flows', flag, 'v']), flag).toEqual([
        '--action',
        'test',
        '--file',
        'flows',
        flag,
        'v',
      ]);
    expect(flowWords(['save', 'a.flow', '--overwrite'])).toEqual([
      '--action',
      'save',
      '--file',
      'a.flow',
      '--overwrite',
    ]);
    expect(flowWords(['export', 'a.flow', '--to', 'a.yaml'])).toEqual([
      '--action',
      'export',
      '--file',
      'a.flow',
      '--to',
      'a.yaml',
    ]);
    expect(flowWords(['import', '.maestro', '--to', 'flows', '--overwrite'])).toEqual([
      '--action',
      'import',
      '--file',
      '.maestro',
      '--to',
      'flows',
      '--overwrite',
    ]);
    expect(flowWords(['--action', 'start'])).toEqual(['--action', 'start']);
    expect(
      flowWords(['run', 'a.flow', '--env-file', 'ci.env', '--iterations', '5', '--scenario', 'x']),
    ).toEqual([
      '--action',
      'run',
      '--file',
      'a.flow',
      '--env-file',
      'ci.env',
      '--iterations',
      '5',
      '--scenario',
      'x',
    ]);
    expect(() => flowWords(['run', 'a.flow', 'extra'])).toThrow(/unexpected word: extra/);
  });
});

describe('a command that loses data', () => {
  const runOn = async (argv: string[], answer?: boolean) => {
    const cleared: string[] = [];
    const asked: string[] = [];
    const device = Object.assign(new FakeDevice(), {
      apps: {
        appState: () => Promise.resolve('running'),
        clearData: (app: string) => {
          cleared.push(app);
          return Promise.resolve();
        },
      },
    });
    const provider: DeviceProvider = {
      list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => device,
    };
    const ops = checkedOps(
      new ServerContext({ ...DEFAULT_POLICY, asks: 'person', writeDirs: [tmpdir()] }, [provider], {
        app: 'dev.app',
      }),
    );
    const err: string[] = [];
    const code = await must(commandsFor(ops)['manage-app'], 'manage-app').run(argv, {
      out: () => undefined,
      err: (s) => err.push(s),
      ...(answer !== undefined && {
        ask: (q: string) => {
          asked.push(q);
          return Promise.resolve(answer);
        },
      }),
    });
    return { code, err: err.join('\n'), cleared, asked };
  };

  it('asks the person at the terminal, and goes ahead only on a yes', async () => {
    const yes = await runOn(['clear'], true);
    expect(yes).toMatchObject({ code: 0, cleared: ['dev.app'] });
    expect(yes.asked).toEqual([expect.stringMatching(/^Clear the data of dev\.app on .*\? /)]);
    const no = await runOn(['clear'], false);
    expect(no).toMatchObject({ code: 1, cleared: [] });
    expect(no.err).toContain('app clear on');
    expect(no.err).toContain('was not allowed: its question got no yes, and nothing was done');
  });

  it('takes --yes for the answer, and with nobody to ask refuses, saying so', async () => {
    expect(await runOn(['clear', '--yes'], false)).toMatchObject({
      code: 0,
      cleared: ['dev.app'],
      asked: [],
    });
    const none = await runOn(['clear']);
    expect(none).toMatchObject({ code: 1, cleared: [] });
    expect(none.err).toContain('this client cannot ask');
    expect(none.err).toContain('--yes');
  });

  it('reads only a y or a yes as one, from the terminal', async () => {
    const answer = async (typed: string) => {
      const input = new PassThrough();
      const said = askOnTerminal('Clear?', input, new PassThrough());
      input.end(typed);
      return said;
    };
    expect(await answer('y\n')).toBe(true);
    expect(await answer(' YES \n')).toBe(true);
    expect(await answer('\n')).toBe(false);
    expect(await answer('yes please\n')).toBe(false);
  });
});
