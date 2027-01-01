import { DEFAULT_POLICY, opsFor, ServerContext } from '@appdyno/ops';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mirrorArgs, mirrorRun } from '../src/mirror-args.js';
import { commandList, COMMANDS, helpFor, line, usage } from '../src/usage.js';

describe('usage', () => {
  it('says a command as its table has it', () => {
    expect(line('mcp')).toBe(
      'mcp [--device S] [--app A] [--allow-devices RE] [--allow-apps a,b] [--allow-urls RE] [--allow-data-loss virtual|all] [--allow-power virtual|all] [--ask] [--allow-write dir]... [--allow-build] [--allow-cloud] [--locked] [--toolsets core,device,apps,evidence,network,perf] [--no-other-apps] [--no-home] [--no-passcode] [--silent] [--quiet] [--takeover] [--share] [--animations on|off] [--measurements dir] [--trace-limit-gb N] [--flight-seconds N] [--full-urls] [--proxy-address IP] [--proxy-client IP] [--pool-max N] [--no-install-consent] [--accept-install-warnings] [--no-fetch] [--http 127.0.0.1:PORT]',
    );
    expect(line('install')).toBe(
      'install [--yes] [--dry-run] [--remove] [--project] [--ask-each-tool] [--always-allow] [--check [--serial S]]',
    );
    expect(line('ios build')).toBe('ios build [--no-fetch]');
    expect(line('test')).toBe(
      'test <dir or files> [--device S]... [--install build]... [--param NAME=value]... [--env-file F] [--tag T]... [--exclude-tag T]... [--shard i/n [--timings file]] [--parallel [--each-device] [--force]] [--artifacts dir] [--junit file] [--sarif file] [--pr-body file] [--no-report] [--no-annotations] [--share] [--wait S] [--retries N [--fail-on-flaky]] [--update-baselines] [--measure [--iterations N] [--measurements dir] [--measure-tag T] [--remeasure N] [--inconclusive fail|pass] [--min-samples N]] [--no-setup] [--no-passcode] [--video off|on-failure|always] [--record-network] [--replay-network] [--scenarios a,b] [--faults [--fault-budget N]]',
    );
    expect(line('pool up')).toBe('pool up [--ios N] [--android N] [--from S]... [--force]');
    expect(line('bench')).toBe('bench --serial S [--n 50] [--out file] [--max-load N]');
    expect(line('perf survey')).toBe(
      'perf survey --app A [--device S] [--measurements dir] [--share]',
    );
  });

  it('is said in the docs, every command with all its flags', () => {
    for (const page of ['cli.md', 'cli.tr.md']) {
      const text = readFileSync(join(import.meta.dirname, '../../../docs/reference', page), 'utf8');
      const block = /`appdyno <command> --help`[^\n]*\n\n```text\n([^]*?)\n```/.exec(text)?.[1];
      expect(block?.split('\n'), page).toEqual(
        (Object.keys(COMMANDS) as (keyof typeof COMMANDS)[]).map((n) => `appdyno ${line(n)}`),
      );
    }
  });

  it('has no flag that skips verifying a release', () => {
    expect(Object.keys(COMMANDS.update.flags).sort()).toEqual(['check']);
    expect(line('update')).toBe('update [--check]');
  });

  it('pairs two devices, and no other number of them', () => {
    const two = mirrorArgs(['--device', 'A', '--device', 'B', '--pair']);
    expect(two.usage).toBeUndefined();
    expect(mirrorRun(two)).toMatchObject({ serials: ['A', 'B'], pair: true });
    expect(mirrorArgs(['--device', 'A', '--pair']).usage).toBeDefined();
    expect(mirrorArgs(['--all', '--pair']).usage).toBeDefined();
    expect(
      mirrorArgs(['--device', 'A', '--device', 'B', '--pair', '--detach']).usage,
    ).toBeDefined();
  });

  it("takes a window's place in a row, k of n, as Side by Side gives it", () => {
    expect(mirrorRun(mirrorArgs(['--device', 'A', '--row', '2/3']))).toMatchObject({ row: '2/3' });
    for (const row of ['0/2', '5/5', '1', 'a/b'])
      expect(mirrorArgs(['--device', 'A', '--row', row]).usage, row).toBeDefined();
  });

  it('answers --help on every command of the tables, and leaves an operation its own', () => {
    for (const command of [
      'mcp',
      'install',
      'doctor',
      'bench',
      'test',
      'goal',
      'devices',
      'hub',
      'mirror',
    ])
      expect(helpFor(command, ['--help']), command).toContain(`usage: appdyno ${command}`);
    expect(helpFor('ios', ['-h'])).toContain('appdyno ios build');
    expect(helpFor('tools', ['--help'])).toContain('appdyno tools install');
    expect(helpFor('perf', ['--help'])).toContain('appdyno perf survey');
    expect(helpFor('perf', ['survey', '--help'])).toContain('every measure on that device');
    expect(helpFor('test', ['a.flow', '--help'])).toContain('usage: appdyno test');
    expect(helpFor('perf', ['compare', '--help'])).toBeUndefined();
    expect(helpFor('push', ['setup', '--help'])).toContain('usage: appdyno push setup');
    expect(helpFor('send-push', ['--help'])).toBeUndefined();
    expect(helpFor('send-push', ['--type', 'alert', '-h'])).toBeUndefined();
    expect(helpFor('tap-screen', ['--help'])).toBeUndefined();
    expect(helpFor('doctor', ['--serial', 'S'])).toBeUndefined();
    expect(helpFor(undefined, [])).toBeUndefined();
  });

  it('says bench is for an Android device', () => {
    expect(helpFor('bench', ['--help'])).toContain('Android');
  });

  it('says --allow-devices on what takes it', () => {
    expect(line('mirror')).toContain('[--allow-devices RE]');
    expect(line('hub')).toContain('[--allow-devices RE]');
  });

  it('says what sets the app up, and leaves its moved-app word unsaid', () => {
    expect(line('path')).toBe('path [--remove]');
    expect(line('tools install')).toBe('tools install [adb|bundletool] [--accept-license]');
    expect(line('install')).not.toContain('moved');
    expect(COMMANDS.install.flags).toHaveProperty('moved');
  });

  it('leaves out what is between its own processes', () => {
    expect(line('mirror')).toContain('[--all [--watch]]');
    expect(line('mirror')).not.toContain('input-on-click');
    expect(COMMANDS.mirror.flags).toHaveProperty('input-on-click');
  });

  it('answers wrong words with every command they could start', () => {
    expect(
      usage('perf ')
        .split('\n')
        .map((l) => l.trim().split(' ').slice(0, 4)),
    ).toEqual([
      ['usage:', 'appdyno', 'perf', 'compare|baseline|budget'],
      ['appdyno', 'perf', 'why|reference', '[--app'],
      ['appdyno', 'perf', 'comment', '--out'],
      ['appdyno', 'perf', 'functions', '--from'],
      ['appdyno', 'perf', 'prune', '[--limit-gb'],
      ['appdyno', 'perf', 'dashboard', '[--app'],
      ['appdyno', 'perf', 'survey', '--app'],
    ]);
    expect(usage('ios build')).toBe('usage: appdyno ios build [--no-fetch]');
  });

  it("lists for the gate's words every flag of the tool they call, and no flag it refuses", () => {
    const takes = Object.keys(
      opsFor(new ServerContext(DEFAULT_POLICY, [])).compare_performance?.input.shape ?? {},
    );
    // the command line's own: the folder a context keeps its runs in, the device it drives, shared or not, and what an
    // undecided change exits, and what a release asks a pass for
    const own = ['measurements', 'device', 'share', 'inconclusive', 'min-samples'];
    const camel = (flag: string) => flag.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
    for (const name of [
      'perf compare|baseline|budget',
      'perf why|reference',
      'perf prune',
    ] as const)
      expect(
        Object.keys(COMMANDS[name].flags).filter(
          (f) => !own.includes(f) && !takes.includes(camel(f)),
        ),
        name,
      ).toEqual([]);
    expect(line('perf compare|baseline|budget')).toContain('[--kind K] [--max N] [--min N]');
    // a prune goes by the state folder's own runs, and refuses any other
    expect(line('perf prune')).toBe('perf prune [--limit-gb N] [--dry-run]');
    expect(COMMANDS['perf compare|baseline|budget'].what).toMatch(
      /^the performance gate: exit 1 on a regression or a broken budget, 3 on a change it could not decide/,
    );
  });

  it('lists a short command beside what it does, a long one above it', () => {
    const list = commandList().split('\n');
    expect(list).toContain('  version          which version this is');
    const ios = list.indexOf('  ios build [--no-fetch]');
    expect(list[ios + 1]).toMatch(/^ {19}fetch or build the iOS runners now/);
    const mcp = list.findIndex((l) => l.startsWith('  mcp '));
    expect(list[mcp + 1]).toMatch(/^ {19}the MCP server over stdio/);
  });
});
