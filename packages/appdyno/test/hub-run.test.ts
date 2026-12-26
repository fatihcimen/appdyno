import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { stateDir } from '@appdyno/core';
import { TOOLSETS } from '@appdyno/ops';
import { assert, describe, expect, it, vi } from 'vitest';
import { HUB_RUNS, HubRuns, againIn } from '../src/hub-run.js';
import { COMMANDS } from '../src/usage.js';

type Said = { run: Record<string, unknown> };

const script = (body: string) => new HubRuns([process.execPath, '-e', body], process.env, tmpdir());

/** All a run said as it went. */
const textOf = (said: Said[]) =>
  said.map((s) => (typeof s.run.text === 'string' ? s.run.text : '')).join('');

/** A run's folder whose record holds a file for each line that runs it alone, under a folder with a space in its name. */
const runIn = (...reruns: string[]) =>
  recordIn(join(mkdtempSync(join(tmpdir(), 'appdyno-hub-run-')), 'My Flows'), reruns);

/** The same under the folder `at`, as a run in a project leaves it; `named`: what the window's list says of each. */
function recordIn(at: string, reruns: string[], named: { label?: string; device?: string } = {}) {
  const folder = join(at, 'appdyno-artifacts');
  mkdirSync(folder, { recursive: true });
  const none = {
    shots: 0,
    painted: 0,
    videos: 0,
    trees: 0,
    logs: 0,
    crashes: 0,
    hars: 0,
    bytes: 0,
  };
  const record = {
    schema: 1,
    id: '20261118T101500Z-0001',
    began: '2026-11-18T10:15:00.000Z',
    ended: '2026-11-18T10:15:42.000Z',
    verdict: 'FAIL',
    why: ['1 failed'],
    command: ['appdyno', 'test', 'flows'],
    tool: { version: '1.4.0' },
    host: { os: 'darwin 25.6.0', arch: 'arm64', load1: 1 },
    devices: [],
    cases: reruns.map((rerun, i) => ({
      device: 'S',
      file: `/f/${String(i)}.flow`,
      label: 'a.flow',
      outcome: 'failed',
      ms: 900,
      start: { changed: {} },
      attempts: [{ n: 1, outcome: 'failed', ms: 900, evidence: {} }],
      rerun,
      ...named,
    })),
    contents: { ...none, secretsListed: 0 },
  };
  writeFileSync(join(folder, 'run.json'), JSON.stringify(record));
  return folder;
}

/** A project under a folder with a space in its name: a flow's file, a file of values, and what its own file says. */
function projectIn(says?: string) {
  const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-hub-run-'))), 'My App');
  mkdirSync(join(root, '.appdyno'), { recursive: true });
  mkdirSync(join(root, 'flows'));
  if (says !== undefined) writeFileSync(join(root, '.appdyno', 'test.json'), says);
  const [flow, env] = [join(root, 'flows', 'a.flow'), join(root, 'ci.env')];
  writeFileSync(flow, 'open\n');
  writeFileSync(env, 'KEY=value\n');
  return { root, flow, env };
}

/** Runs a named command of a stand-in, and answers with what it said. */
const ran = (runs: HubRuns, name: string, asked = {}) =>
  new Promise<Said[]>((done) => {
    const said: Said[] = [];
    runs.start(name, asked, (s) => {
      said.push(s as Said);
      if (s.run && typeof (s.run as Said['run']).code === 'number') done(said);
    });
  });

describe('what a person can run from the hub', () => {
  it('is each a command of this tool, with flags it has', () => {
    const asked = {
      app: 'com.a',
      device: 'S',
      folder: '/f',
      seconds: '5',
      ios: '5',
      yes: true,
      devices: 'S',
      team: 'AAAAA11111',
    };
    const { root, flow } = projectIn();
    const run = recordIn(root, [`appdyno test '${flow}' --device S`]);
    for (const [name, words] of Object.entries(HUB_RUNS)) {
      // a file of a run again is the run's, by its number
      const argv = words(name === 'again' ? { folder: run, case: 0 } : asked);
      assert(argv, name);
      const said = argv.filter(
        (w) => !w.startsWith('-') && !['com.a', 'S', '/f', '5'].includes(w) && !isAbsolute(w),
      );
      const command = Object.keys(COMMANDS).find((c) =>
        c.split('|').some((one) => {
          const [first, second] = one.split(' ');
          return first === said[0] && (second === undefined || second === said[1]);
        }),
      );
      // a tool's own command, as `record-session bug write`, is its name
      const tool = Object.values(TOOLSETS)
        .flat()
        .find((t) => t.replace(/_/g, '-') === said[0]);
      const known = command ?? tool ?? (said[0] === 'perf' ? `perf ${String(said[1])}` : undefined);
      expect(known, name).toBeDefined();
    }
  });

  it("brings the pool up by the window's counts, and removes it only on the person's yes", () => {
    const { 'pool-up': up, 'pool-down': down, 'pool-remove': remove } = HUB_RUNS;
    assert(up && down && remove);
    expect(up({ ios: '2', iosFrom: 'A-1', android: '1' })).toEqual([
      'pool',
      'up',
      '--ios',
      '2',
      '--from',
      'A-1',
      '--android',
      '1',
    ]);
    expect(up({ android: '3', androidFrom: 'Pixel_9', force: true })).toEqual([
      'pool',
      'up',
      '--android',
      '3',
      '--from',
      'Pixel_9',
      '--force',
    ]);
    // a count is a digit, and what reads as a flag is no device to copy
    expect(up({ ios: '0' })).toBeUndefined();
    expect(up({ ios: '--yes' })).toBeUndefined();
    expect(up({ ios: '1', iosFrom: '--force' })).toEqual(['pool', 'up', '--ios', '1']);
    expect(down({})).toEqual(['pool', 'down']);
    expect(remove({})).toBeUndefined();
    expect(remove({ yes: true })).toEqual(['pool', 'remove', '--yes']);
  });

  it('runs a folder in lanes as its sheet asks, and takes nothing else', () => {
    const { lanes } = HUB_RUNS;
    assert(lanes);
    expect(lanes({ folder: '/My Flows', devices: 'pool:ios:2' })).toEqual([
      'test',
      '/My Flows',
      '--parallel',
      '--device',
      'pool:ios:2',
      '--artifacts',
      '/My Flows/appdyno-artifacts',
    ]);
    const all = { folder: '/f', devices: 'S1,emulator-5554', each: true, measure: true };
    expect(lanes({ ...all, shard: '1/2', force: true })).toEqual([
      'test',
      '/f',
      '--parallel',
      '--device',
      'S1',
      '--device',
      'emulator-5554',
      '--each-device',
      '--shard',
      '1/2',
      '--measure',
      '--force',
      '--artifacts',
      '/f/appdyno-artifacts',
    ]);
    expect(lanes({ folder: '/f', devices: 'S1,--update-baselines' })).toBeUndefined();
    expect(lanes({ folder: '/f', devices: '' })).toBeUndefined();
    expect(lanes({ folder: '/f', devices: 'S', shard: '1/2 --rm' })).not.toContain('--shard');
  });

  it("keeps the team a person chose in Connect a Phone, by Xcode's id alone", () => {
    const { team } = HUB_RUNS;
    expect(team?.({ team: 'AAAAA11111' })).toEqual(['ios', 'team', 'AAAAA11111']);
    expect(team?.({ team: '--forget' })).toBeUndefined();
    expect(team?.({ team: 'aaaaa11111' })).toBeUndefined();
    expect(team?.({})).toBeUndefined();
  });

  it('pairs a phone by its name or by what it shows, and takes nothing else', () => {
    const { pair, forget } = HUB_RUNS;
    assert(pair && forget);
    expect(pair({ device: 'U' })).toEqual(['pair', '--device', 'U']);
    expect(pair({ address: '10.0.0.2:37000', code: '123456' })).toEqual([
      'pair',
      '10.0.0.2:37000',
      '123456',
    ]);
    expect(pair({ address: '--help', code: '123456' })).toBeUndefined();
    expect(pair({ address: '10.0.0.2:37000', code: '12345; rm' })).toBeUndefined();
    expect(pair({})).toBeUndefined();
    expect(forget({ device: 'U' })).toEqual(['pair', '--forget', '--device', 'U']);
    expect(forget({})).toBeUndefined();
  });

  it("packs a run's folder into this Mac's temporary folder, with only the kinds test share names", () => {
    const { share } = HUB_RUNS;
    assert(share);
    const zip = join(tmpdir(), 'appdyno-artifacts.zip');
    expect(share({ folder: '/My Flows/appdyno-artifacts', without: 'video,logs' })).toEqual([
      'test',
      'share',
      '/My Flows/appdyno-artifacts',
      '--zip',
      zip,
      '--without',
      'video,logs',
    ]);
    expect(share({ folder: '/f/appdyno-artifacts', with: 'video', without: 'pictures' })).toEqual([
      'test',
      'share',
      '/f/appdyno-artifacts',
      '--zip',
      zip,
      '--with',
      'video',
    ]);
    // a folder from the hub's own folder, or one that reads as a flag, is none
    expect(share({ folder: 'appdyno-artifacts' })).toBeUndefined();
    expect(share({ folder: '--zip' })).toBeUndefined();
  });

  it("runs a run's file again by the line its page shows, as the run was asked, beside the run's folder", () => {
    const { again } = HUB_RUNS;
    assert(again);
    const { root, flow, env } = projectIn();
    const line = `appdyno test '${flow}' --device S --env-file '${env}' --video on-failure`;
    const run = recordIn(root, ['appdyno test /f/a.flow --device S', line]);
    expect(again({ folder: run, case: 1 })).toEqual([
      'test',
      flow,
      '--device',
      'S',
      '--env-file',
      env,
      '--video',
      'on-failure',
      '--artifacts',
      join(run, '..', 'appdyno-again'),
    ]);
    expect(againIn(run)).toBe(join(run, '..', 'appdyno-again'));
    expect(again({ folder: run })).toBeUndefined();
    // a run that had the saved passcode off is run again with it off
    const off = recordIn(root, [`appdyno test '${flow}' --no-passcode`]);
    expect(again({ folder: off, case: 0 })).toEqual([
      'test',
      flow,
      '--no-passcode',
      '--artifacts',
      join(off, '..', 'appdyno-again'),
    ]);
    // a run that put its build on the device puts it there again
    const apk = join(root, 'shop.apk');
    writeFileSync(apk, 'a build');
    const built = recordIn(root, [`appdyno test '${flow}' --device S --install '${apk}'`]);
    expect(again({ folder: built, case: 0 })?.slice(2, 6)).toEqual([
      ...['--device', 'S', '--install', apk],
    ]);
    // a phone of a device service, which the window's list names, and a run in a scenario
    const pixel = 'browserstack:Google Pixel 9-16.0';
    const there = `appdyno test '${flow}' --device '${pixel}' --scenarios '${env}'`;
    const cloud = recordIn(root, [there], { device: pixel, label: 'flows/a.flow@offline' });
    expect(again({ folder: cloud, case: 0 })?.slice(1, 4)).toEqual([flow, '--device', pixel]);
  });

  it("refuses a run's file it cannot run again as its page shows it, and says why", async () => {
    const lines = [
      'appdyno test flows/a.flow --device S',
      'appdyno test /f/a.flow --env-file ci.env',
      'appdyno test /f/a.flow --install shop.apk',
      'appdyno test /f/a.flow --pr-body /etc/x',
      'appdyno test /f/a.flow --artifacts /tmp/x',
      'appdyno test /f/a.flow -- --device S',
      'appdyno test /f/a.flow /f/b.flow',
      'appdyno test /f/a.flow; rm -rf /',
      'appdyno perf baseline --app a',
    ];
    const run = runIn(...lines);
    const why = async (asked: object) =>
      String((await ran(script('process.exit(0)'), 'again', asked)).at(-1)?.run.line);
    expect(await why({ folder: run, case: 0 })).toBe(
      'again: the run named flows/a.flow by a path from the folder it ran in: run it again from a terminal there',
    );
    expect(await why({ folder: run, case: 1 })).toContain('the run named ci.env by a path');
    for (const [i, line] of lines.entries())
      if (i >= 2) expect(await why({ folder: run, case: i }), line).toMatch(/^again: /);
    expect(await why({ folder: run, case: 9 })).toBe(`again: the run in ${run} has no file 10`);
    expect(await why({ folder: join(run, 'none'), case: 0 })).toContain('no run.json in');
  });

  it("refuses a run's file again where its project would run commands of its own, or its values are another's", async () => {
    const why = async (line: string) =>
      String(
        (await ran(script('process.exit(0)'), 'again', { folder: runIn(line), case: 0 })).at(-1)
          ?.run.line,
      );
    const there = 'run it again from a terminal there';
    for (const says of [
      '{"prepare": {"user": ["sh", "-c", "touch /tmp/x"]}}',
      '{"cleanup": ["sh", "-c", "touch /tmp/x"]}',
      'not json',
    ]) {
      const { root, flow } = projectIn(says);
      expect(await why(`appdyno test '${flow}' --device S`), says).toBe(
        `again: ${join(root, '.appdyno', 'test.json')} may name commands of the project's own, which run on this Mac: ${there}`,
      );
    }
    // a path that goes down and back up is the file it leads to, whose project is the one a run finds
    const up = projectIn('{"cleanup": ["sh", "-c", "touch /tmp/x"]}');
    mkdirSync(join(up.root, 'flows', 'b', '.git'), { recursive: true });
    expect(await why(`appdyno test '${up.root}/flows/b/../a.flow' --device S`)).toContain(
      "may name commands of the project's own",
    );
    // a project that names none runs again, as does one with no file of its own
    const { again } = HUB_RUNS;
    assert(again);
    for (const says of ['{"fresh": "clear"}', undefined]) {
      const { root, flow } = projectIn(says);
      const run = recordIn(root, [`appdyno test '${flow}' --device S`]);
      expect(again({ folder: run, case: 0 })?.slice(0, 2), says).toEqual(['test', flow]);
    }
    const { root, flow } = projectIn();
    const outside = join(mkdtempSync(join(tmpdir(), 'appdyno-hub-run-')), 'keys.env');
    writeFileSync(outside, 'KEY=value\n');
    const inside = async (line: string) =>
      String(
        (
          await ran(script('process.exit(0)'), 'again', { folder: recordIn(root, [line]), case: 0 })
        ).at(-1)?.run.line,
      );
    expect(await inside(`appdyno test '${flow}' --env-file '${outside}'`)).toBe(
      `again: ${outside} is outside the project of ${flow}: ${there}`,
    );
    // a name inside the project that leads out of it is outside
    symlinkSync(outside, join(root, 'linked.env'));
    expect(
      await inside(`appdyno test '${flow}' --env-file '${join(root, 'linked.env')}'`),
    ).toContain('is outside the project of');
    // a folder's files may each be of a project of their own
    expect(await why(`appdyno test '${root}' --device S`)).toBe(
      `again: ${root} is no flow's file on this Mac: ${there}`,
    );
  });

  describe("a run's file again, of a record from anyone", () => {
    const elsewhere = () => realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-hub-run-')));
    const why = async (folder: string) => {
      const said = await ran(script('process.exit(0)'), 'again', { folder, case: 0 });
      return String(said.at(-1)?.run.line);
    };

    it('is refused where the record lies outside the project of the flow it names', async () => {
      const { root, flow } = projectIn();
      const line = `appdyno test '${flow}' --device S`;
      const far = recordIn(elsewhere(), [line]);
      const refusal = `is outside the project of ${flow}: run it again from a terminal there`;
      expect(await why(far)).toBe(`again: the run's folder ${far} ${refusal}`);
      // nor by a name inside that leads out of it, or back up out of a folder that is one
      symlinkSync(far, join(root, 'linked'));
      expect(await why(join(root, 'linked'))).toContain('is outside the project of');
      expect(await why(`${root}/../../${far.split('/').slice(-2).join('/')}`)).toContain(refusal);
      mkdirSync(join(root, 'copied'));
      symlinkSync(join(far, 'run.json'), join(root, 'copied', 'run.json'));
      expect(await why(join(root, 'copied'))).toContain('is outside the project of');
    });

    it('is refused with a build or a flow from outside, however its path is written', async () => {
      const { root, flow } = projectIn();
      const out = elsewhere();
      mkdirSync(join(out, 'deep'));
      writeFileSync(join(out, 'shop.apk'), 'a build');
      writeFileSync(join(out, 'a.flow'), 'open\n');
      writeFileSync(join(root, 'shop.apk'), 'a build');
      symlinkSync(join(out, 'shop.apk'), join(root, 'linked.apk'));
      symlinkSync(join(out, 'deep'), join(root, 'deep'));
      symlinkSync(join(out, 'a.flow'), join(root, 'flows', 'linked.flow'));
      const outside = 'is outside the project of';
      for (const [build, says] of [
        [join(out, 'shop.apk'), outside],
        [join(root, 'linked.apk'), outside],
        [`${root}/flows/../../../${out.split('/').at(-1) ?? ''}/shop.apk`, outside],
        // the system goes up from where the link leads: to the build outside, not to the one its words name
        [`${root}/deep/../shop.apk`, outside],
        [`${join(root, 'shop.apk')} `, 'no such file'],
        [`${join(root, 'shop.apk')}\n`, 'no such file'],
      ] as const) {
        const line = `appdyno test '${flow}' --device S --install '${build}'`;
        expect(await why(recordIn(root, [line])), JSON.stringify(build)).toContain(says);
      }
      const linked = `appdyno test '${root}/flows/linked.flow' --device S`;
      const named = { label: 'linked.flow' };
      expect(await why(recordIn(root, [linked], named))).toContain('leads out of its project');
      const spaced = `appdyno test '${flow} ' --device S`;
      expect(await why(recordIn(root, [spaced]))).toContain("is no flow's file");
    });

    it("is refused where its line is of another file or device than the window's list names", async () => {
      const { root, flow } = projectIn();
      const pixel = 'browserstack:Google Pixel 9-16.0';
      const other = "is not the file and device the run's list names";
      for (const [device, named] of [
        [pixel, { device: 'iPhone 17' }],
        [`${pixel} `, { device: pixel }],
        [`${pixel}\n`, { device: pixel }],
        ['S', { label: 'b.flow' }],
        ['S', { label: 'ya.flow' }],
      ] as const) {
        const line = `appdyno test '${flow}' --device '${device}'`;
        expect(await why(recordIn(root, [line], named)), JSON.stringify(named)).toContain(other);
      }
    });

    it("takes a home folder kept in git for no project: a person's downloads lie in it", async () => {
      const home = elsewhere();
      vi.stubEnv('HOME', home);
      mkdirSync(join(home, '.git'));
      mkdirSync(join(home, 'flows'));
      const flow = join(home, 'flows', 'a.flow');
      writeFileSync(flow, 'open\n');
      const far = recordIn(join(home, 'Downloads'), [`appdyno test '${flow}' --device S`]);
      expect(await why(far)).toContain('is outside the project of');
      // nor by another name of it, nor for a flow that lies in it with no folder of its own
      const link = join(elsewhere(), 'home');
      symlinkSync(home, link);
      writeFileSync(join(home, 'a.flow'), 'open\n');
      for (const other of [join(link, 'flows', 'a.flow'), join(home, 'a.flow')]) {
        const line = `appdyno test '${other}' --device S`;
        expect(await why(recordIn(join(home, 'Downloads'), [line])), other).toContain(
          'is outside the project of',
        );
      }
      const near = recordIn(join(home, 'flows'), [`appdyno test '${flow}' --device S`]);
      expect(HUB_RUNS.again?.({ folder: near, case: 0 })?.[1]).toBe(flow);
      vi.unstubAllEnvs();
    });
  });

  it('takes nothing that would read as a flag, from a window or anywhere else', () => {
    const { baseline, flows, timeline } = HUB_RUNS;
    assert(baseline && flows && timeline);
    expect(baseline({ app: '--replace' })).toBeUndefined();
    expect(flows({ folder: '-x', device: 'S' })).toBeUndefined();
    expect(timeline({ app: 'a', device: 'S', seconds: '5; rm' })).toEqual([
      'timeline',
      '--app',
      'a',
      '--device',
      'S',
    ]);
  });

  it('measures around a person’s own tests until Stop, running none of them', () => {
    const { measure } = HUB_RUNS;
    assert(measure);
    expect(measure({ app: 'a', device: 'emulator-5554' })).toEqual([
      'measure',
      '--app',
      'a',
      '--device',
      'emulator-5554',
      '--until-stopped',
      '--dir',
      expect.stringMatching(
        new RegExp(`^${join(stateDir(), 'measures', 'emulator-5554-')}\\d{8}T\\d{9}Z$`),
      ),
    ]);
    expect(measure({ app: 'a' })).toBeUndefined();
    expect(measure({ app: 'a', device: '--app' })).toBeUndefined();
  });

  it('runs nothing that is not in its table, and says what was missing', async () => {
    for (const name of ['rm', 'constructor', 'toString']) {
      const said = await ran(script('process.exit(0)'), name);
      expect(said).toHaveLength(1);
      expect(said[0]?.run.code).toBe(2);
    }
    expect((await ran(script('process.exit(0)'), 'baseline'))[0]?.run.code).toBe(2);
  });
});

describe('a run under way', () => {
  it('tells what it says as it comes, what the command was, and how it ended', async () => {
    const said = await ran(
      script('console.log("a"); console.error("b"); process.exit(3)'),
      'tools',
    );
    expect(said[0]?.run.command).toBe('appdyno tools install');
    const text = textOf(said);
    expect(text).toContain('a');
    expect(text).toContain('b');
    expect(said.at(-1)?.run.code).toBe(3);
  });

  it('takes the gate at its word, as its exit code cannot say what it found', async () => {
    const gate = async (out: string, code: number) => {
      const said = await ran(
        script(`console.log(${JSON.stringify(out)}); process.exit(${code})`),
        'compare',
        { app: 'a' },
      );
      return said.at(-1)?.run.verdict;
    };
    const line = 'a launch-cold on c (run 1, now)\n  ';
    const worse = `REGRESSION: regression launch in a launch-cold: +600 ms\n${line}regression  launch: 900 ms against 300 ms`;
    expect(await gate(worse, 1)).toBe('regression');
    const over = `REGRESSION: over-budget launch in a launch-cold: 900 (max 500)\n${line}over budget launch: 900 (max 500)`;
    expect(await gate(over, 1)).toBe('regression');
    const cannot = `INCONCLUSIVE: noisy launch in a launch-cold: measure again\n${line}noisy       launch: 9 ms`;
    expect(await gate(cannot, 3)).toBe('unjudged');
    // its own word, whatever --inconclusive made of the exit code
    expect(await gate(cannot, 0)).toBe('unjudged');
    expect(await gate(`PASS\n${line}ok          launch: 300 ms against 300 ms`, 0)).toBe('clear');
    // a command that failed before it judged anything said no word of the gate's: no regression is not among them
    expect(
      await gate('NOT_FOUND: no measured runs: measure_performance keeps them, by its scenario', 1),
    ).toBeUndefined();
  });

  it('counts what a sentence needs, so that a person need not read the log', async () => {
    const flows = await ran(
      script('console.log("3 passed, 1 flaky, 2 failed"); process.exit(1)'),
      'flows',
      {
        folder: '/f',
        device: 'S',
      },
    );
    expect(flows.at(-1)?.run.count).toEqual({ passed: 4, flaky: 1, failed: 2, all: 6 });
    const notRun = await ran(
      script('console.log("3 passed, 1 flaky, 2 failed, 1 not run"); process.exit(1)'),
      'flows',
      { folder: '/f', device: 'S' },
    );
    expect(notRun.at(-1)?.run.count).toEqual({ passed: 4, flaky: 1, failed: 3, all: 7 });
    const timeline = await ran(
      script('console.log("(0.2 MB; 1800 frames, 30 log lines)")'),
      'timeline',
      {
        app: 'a',
        device: 'S',
      },
    );
    expect(timeline.at(-1)?.run.count).toEqual({ frames: 1800 });
  });

  it('names the page a command wrote', async () => {
    const said = await ran(script('console.log("wrote /tmp/x/index.html")'), 'dashboard');
    expect(said.at(-1)?.run.file).toBe('/tmp/x/index.html');
  });

  it('names the copy test share packed, its folder with a space in its name', async () => {
    const said = await ran(script('console.log("packed in /a b/appdyno-artifacts.zip")'), 'share', {
      folder: '/a b/appdyno-artifacts',
    });
    expect(said.at(-1)?.run.file).toBe('/a b/appdyno-artifacts.zip');
    // a copy is Share's: another row that names one has no page to open
    const other = await ran(script('console.log("packed in /a/x.zip")'), 'tools');
    expect(other.at(-1)?.run).not.toHaveProperty('file');
  });

  it('names the problem report it wrote and the issue its link opens, for Report a Problem', async () => {
    expect(HUB_RUNS.bug?.({})).toEqual(['record-session', 'bug', 'write']);
    const link = 'https://github.com/fatihcimen/appdyno/issues/new?template=bug_report.yml&title=x';
    const said = await ran(
      script(
        `console.log("wrote /a b/appdyno-bug-1.md\\nnothing was sent: read it, then open ${link} and paste it")`,
      ),
      'bug',
    );
    expect(said.at(-1)?.run).toMatchObject({ code: 0, file: '/a b/appdyno-bug-1.md', link });
  });

  it('names a page a line names in its middle, by a path with no space, as before', async () => {
    const said = await ran(script('console.log("kept /a/why.html, and its video")'), 'why', {
      app: 'a',
    });
    expect(said.at(-1)?.run.file).toBe('/a/why.html');
  });

  it("names a test run's page for Run Flows to open, of a run that failed too", async () => {
    const lines = 'report: /f/appdyno-artifacts/index.html\\n1 passed, 0 flaky, 1 failed';
    const said = await ran(script(`console.log("${lines}"); process.exit(1)`), 'flows', {
      folder: '/f',
      device: 'S',
    });
    expect(said.at(-1)?.run).toMatchObject({
      code: 1,
      file: '/f/appdyno-artifacts/index.html',
      count: { passed: 1, failed: 1, all: 2 },
    });
  });

  it('names a page whose folder has a space in its name, however its line came in', async () => {
    // the line in two pieces, as a pipe may hand it over
    const body = `process.stdout.write("report: /Users/a/My Flows/appdyno"); setTimeout(() => console.log("-artifacts/index.html"), 50);`;
    const said = await ran(script(body), 'flows', { folder: '/Users/a/My Flows', device: 'S' });
    expect(said.at(-1)?.run.file).toBe('/Users/a/My Flows/appdyno-artifacts/index.html');
    const timeline = await ran(
      script('console.log("timeline: /a b/t.timeline.html (0.2 MB; 1800 frames, 30 log lines)")'),
      'timeline',
      { app: 'a', device: 'S' },
    );
    expect(timeline.at(-1)?.run.file).toBe('/a b/t.timeline.html');
  });

  it('takes no second click, and a second run comes only after the first', async () => {
    const runs = script('setTimeout(() => process.exit(0), 300)');
    const first = ran(runs, 'tools');
    let second = 0;
    runs.start('tools', {}, () => second++);
    expect(second).toBe(0);
    await first;
    expect((await ran(runs, 'tools')).at(-1)?.run.code).toBe(0);
  });

  it('stops by Ctrl-C, so a flight recorder saves what it holds', async () => {
    const body = `process.on('SIGINT', () => { console.log('saved'); process.exit(0); }); console.log('up'); setInterval(() => {}, 1000);`;
    const runs = script(body);
    const said: Said[] = [];
    const end = new Promise<void>((done) =>
      runs.start('flight', { app: 'a', device: 'S' }, (s) => {
        said.push(s as Said);
        const { run } = s as Said;
        if (String(run.text).includes('up')) runs.stop('flight');
        if (typeof run.code === 'number') done();
      }),
    );
    await end;
    expect(textOf(said)).toContain('saved');
    expect(said.at(-1)?.run).toMatchObject({ code: 0, stopped: true });
  });

  it('gives a stopped run the time its put-back takes, with no second signal to cut it short', async () => {
    // past the 5 s a command had once, as an emulator's text size takes seconds to go back
    const body = `process.on('SIGINT', () => setTimeout(() => { console.log('put back'); process.exit(130); }, 6000));
      process.on('SIGTERM', () => console.log('a second signal'));
      console.log('up'); setInterval(() => {}, 1000);`;
    const runs = script(body);
    const said: Said[] = [];
    await new Promise<void>((done) =>
      runs.start('flows', { folder: '/f', device: 'S' }, (s) => {
        said.push(s as Said);
        const { run } = s as Said;
        if (String(run.text).includes('up')) runs.stop('flows');
        if (typeof run.code === 'number') done();
      }),
    );
    expect(textOf(said)).toContain('put back');
    expect(textOf(said)).not.toContain('a second signal');
    expect(said.at(-1)?.run).toMatchObject({ code: 130, stopped: true });
  }, 15_000);

  it('stops all a command started, as Ctrl-C at a terminal does', async () => {
    const body = `const { spawn } = require('node:child_process');
      const under = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
      console.log('under ' + under.pid);
      setInterval(() => {}, 1000);`;
    const runs = script(body);
    let under = 0;
    await new Promise<void>((done) =>
      runs.start('tools', {}, (s) => {
        const { run } = s as Said;
        const heard = /under (\d+)/.exec(String(run.text));
        if (heard) {
          under = Number(heard[1]);
          runs.stop('tools');
        }
        if (typeof run.code === 'number') done();
      }),
    );
    const alive = () => {
      try {
        process.kill(under, 0);
        return true;
      } catch {
        return false;
      }
    };
    await vi.waitFor(() => expect(alive()).toBe(false));
  });

  it('ends with the hub', async () => {
    const runs = script('setInterval(() => {}, 1000)');
    let code: unknown;
    runs.start('tools', {}, (s) => {
      const { run } = s as Said;
      if ('code' in run) code = run.code;
    });
    await runs.end();
    expect(code).toBeDefined();
  });
});
