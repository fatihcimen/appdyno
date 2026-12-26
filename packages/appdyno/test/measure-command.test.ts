import { describe, expect, it } from 'vitest';
import { exitOf, measureCommand, runWrapped } from '../src/measure-command.js';
import { line } from '../src/usage.js';

const node = (script: string, ...args: string[]) => [process.execPath, '-e', script, ...args];

/** A wrapped command's run, its output kept here and not printed. */
async function wrapped(command: string[]) {
  const out: string[] = [];
  const said: string[] = [];
  const ran = await runWrapped(command, process.env, {
    out: (b) => out.push(String(b)),
    err: (b) => out.push(String(b)),
    say: (l) => said.push(l),
  });
  return { ...ran, out: out.join(''), said };
}

describe('the command a measure wraps', () => {
  it.each([
    ['passes', 'process.exit(0)', 0],
    ['fails', 'process.exit(1)', 1],
    ['is killed', "process.kill(process.pid, 'SIGKILL')", 137],
  ])('keeps its exit code where it %s', async (_, script, code) => {
    expect((await wrapped(node(script))).exit).toBe(code);
  });

  it('runs with no shell, its output passed through and each line kept with when it was read', async () => {
    const before = Date.now();
    const r = await wrapped(
      node('console.log(process.argv[1]); console.error("to stderr")', '$HOME; true'),
    );
    expect(r.out).toContain('$HOME; true\n');
    expect(r.output.map((l) => l.text)).toEqual(
      expect.arrayContaining(['$HOME; true', 'to stderr']),
    );
    expect(r.output.every((l) => l.at >= before && l.at <= Date.now())).toBe(true);
  });

  it('gives what a shell gives a command that is not there, and says why', async () => {
    const r = await wrapped(['appdyno-no-such-command']);
    expect(r.exit).toBe(127);
    expect(r.said[0]).toMatch(/^appdyno-no-such-command: .*ENOENT/);
  });

  it('passes Ctrl-C to the command and waits for it to end as it chooses', async () => {
    const running = wrapped(
      node(
        "process.on('SIGINT', () => { console.log('cleaning up'); setTimeout(() => process.exit(7), 50); }); console.log('ready'); setInterval(() => {}, 1000);",
      ),
    );
    await new Promise((r) => setTimeout(r, 300));
    process.emit('SIGINT');
    const r = await running;
    expect(r.out).toContain('cleaning up');
    expect(r.exit).toBe(7);
    // its handler is gone with it: a later Ctrl-C is no longer this command's
    expect(process.listenerCount('SIGINT')).toBe(0);
  });
});

describe("a measure's exit code", () => {
  it("is the command's own when it failed, whatever the gate says", () => {
    expect(exitOf(1, { outcome: 'pass' })).toBe(1);
    expect(exitOf(137, { outcome: 'regression' })).toBe(137);
    expect(exitOf(2, { outcome: 'inconclusive' }, 'pass')).toBe(2);
  });

  it("is the gate's where the command passed", () => {
    expect(exitOf(0, undefined)).toBe(0);
    expect(exitOf(0, { outcome: 'pass' })).toBe(0);
    expect(exitOf(0, { outcome: 'regression' })).toBe(1);
    expect(exitOf(0, { outcome: 'inconclusive' })).toBe(3);
    expect(exitOf(0, { outcome: 'inconclusive' }, 'fail')).toBe(1);
    expect(exitOf(0, { outcome: 'inconclusive' }, 'pass')).toBe(0);
    // a measure with no command, a person's own run elsewhere
    expect(exitOf(undefined, { outcome: 'regression' })).toBe(1);
  });

  it('is 1 where the command passed and the measure could not be written, with no gate asked, as a run elsewhere', () => {
    expect(exitOf(0, undefined, undefined, false)).toBe(1);
    expect(exitOf(undefined, undefined, undefined, false)).toBe(1);
    expect(exitOf(0, undefined, 'pass', false)).toBe(1);
    // the command's own failure stands, and an asked gate decided nothing
    expect(exitOf(5, undefined, undefined, false)).toBe(5);
    expect(exitOf(0, { outcome: 'inconclusive' }, undefined, false)).toBe(3);
    // what was not measured is no pass, as a busy host's is not, whatever an undecided gate is made
    expect(exitOf(0, { outcome: 'inconclusive' }, 'pass', false)).toBe(3);
    expect(exitOf(0, { outcome: 'inconclusive' }, 'fail', false)).toBe(1);
  });
});

describe('measure on the command line', () => {
  const refused = async (args: string[]) => {
    const said: string[] = [];
    const code = await measureCommand(
      args,
      () => {
        throw new Error('no device is opened for words that are refused');
      },
      (l) => said.push(l),
    );
    return { code, said: said.join('\n') };
  };

  it.each([
    ['no app', ['--', 'true']],
    ['no command and no --until-stopped', ['--app', 'a.b']],
    ['both a command and --until-stopped', ['--app', 'a.b', '--until-stopped', '--', 'true']],
    ['marks it does not know', ['--app', 'a.b', '--marks', 'all', '--', 'true']],
    ['no whole number of samples', ['--app', 'a.b', '--min-samples', 'five', '--', 'true']],
    ['an undecided gate as neither', ['--app', 'a.b', '--inconclusive', 'maybe', '--', 'true']],
  ])('refuses %s, with its usage', async (_, args) => {
    const r = await refused(args);
    expect(r.code).toBe(2);
    expect(r.said).toContain('usage: appdyno measure');
  });

  it('refuses a gate with nothing kept to judge', async () => {
    const r = await refused(['--app', 'a.b', '--gate', '--', 'true']);
    expect(r.code).toBe(2);
    expect(r.said).toContain('--gate judges what --scenario keeps');
  });

  it('is listed with what it takes', () => {
    expect(line('measure')).toBe(
      'measure --app A [--device S] [--scenario name] [--gate [--inconclusive fail|pass] [--min-samples N]] [--dir dir] [--marks both|log|stdout|off] [--until-stopped] [--wait S] [--measurements dir] -- command [args]',
    );
  });
});
