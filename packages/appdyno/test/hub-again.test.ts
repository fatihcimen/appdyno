import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mergeRuns, noteRun } from '@appdyno/ops';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HUB_RUNS } from '../src/hub-run.js';
import { projectIn, recordIn } from './run-folders.js';

const FOREIGN = 'the run was not made on this Mac';

let state: string;
beforeEach(() => {
  state = join(mkdtempSync(join(tmpdir(), 'appdyno-hub-again-')), 'state');
  vi.stubEnv('APPDYNO_STATE_DIR', state);
  return () => vi.unstubAllEnvs();
});

const elsewhere = () => realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-hub-again-')));
const again = (folder: string) => HUB_RUNS.again?.({ folder, case: 0 });
/** Notes the record as the run that wrote it did. */
const note = (folder: string) => noteRun(folder, readFileSync(join(folder, 'run.json'), 'utf8'));
/** Why the folder's first file does not run again; nothing where it does. */
const why = (folder: string) => {
  try {
    again(folder);
    return '';
  } catch (e) {
    return (e as Error).message;
  }
};

describe("a run's file again, of a record this Mac made", () => {
  /** A build where Xcode leaves one, and a record in a monorepo's root, of a flow in one app of it. */
  const own = () => {
    const { root, flow } = projectIn();
    const build = join(elsewhere(), 'DerivedData', 'Shop-abc', 'Shop.app');
    mkdirSync(build, { recursive: true });
    const line = `appdyno test '${flow}' --device S --install '${build}'`;
    const folder = recordIn(join(root, '..'), [line]);
    return { root, flow, build, folder, line };
  };

  it('goes by where the record was made, not by where it or its build lies', () => {
    const { flow, build, folder } = own();
    expect(why(folder)).toContain(FOREIGN);
    note(folder);
    const words = ['test', flow, '--device', 'S', '--install', build];
    expect(again(folder)?.slice(0, 6)).toEqual(words);
    // the same bytes in another place are the same run, and one byte more is another's
    const far = join(elsewhere(), 'report');
    mkdirSync(far);
    writeFileSync(join(far, 'run.json'), readFileSync(join(folder, 'run.json')));
    expect(again(far)?.slice(0, 6)).toEqual(words);
    appendFileSync(join(folder, 'run.json'), ' ');
    expect(why(folder)).toContain(FOREIGN);
  });

  it("keeps what holds for a person's own: no command of the project's, no values from outside it", () => {
    const { flow, root } = projectIn('{"cleanup": ["sh", "-c", "touch /tmp/x"]}');
    const folder = recordIn(root, [`appdyno test '${flow}' --device S`]);
    note(folder);
    expect(why(folder)).toContain("may name commands of the project's own");
    const other = projectIn();
    const { env } = projectIn();
    const valued = recordIn(other.root, [`appdyno test '${other.flow}' --env-file '${env}'`]);
    note(valued);
    expect(why(valued)).toContain('is outside the project of');
  });

  it("notes a run's digest for this user alone, the newest 500, and takes no broken file for a yes", () => {
    const { folder } = own();
    const file = join(state, 'runs.json');
    note(folder);
    note(folder);
    const digest = createHash('sha256')
      .update(readFileSync(join(folder, 'run.json')))
      .digest('hex');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual([digest]);
    expect(statSync(file).mode & 0o777).toBe(0o600);

    const others = Array.from({ length: 500 }, (_, i) => i.toString(16).padStart(64, '0'));
    writeFileSync(file, JSON.stringify([...others.slice(0, 499), digest]));
    expect(why(folder)).toBe('');
    writeFileSync(file, JSON.stringify(others));
    expect(why(folder)).toContain(FOREIGN);
    note(folder);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual([digest, ...others.slice(0, 499)]);

    for (const broken of ['', '{"0": 1}', `["${digest}"`, `[1, "${digest}"]`]) {
      writeFileSync(file, broken);
      expect(why(folder), broken).toContain(FOREIGN);
    }
    // the next run's note mends it
    note(folder);
    expect(why(folder)).toBe('');
  });

  it('is no reason for a run to fail where nothing can be noted', () => {
    const { folder } = own();
    mkdirSync(join(state, 'runs.json', 'in the way'), { recursive: true });
    note(folder);
    expect(why(folder)).toContain(FOREIGN);
    rmSync(state, { recursive: true });
    writeFileSync(state, 'a file where the folder goes');
    note(folder);
    expect(why(folder)).toContain(FOREIGN);
    expect(existsSync(join(folder, 'run.json'))).toBe(true);
  });

  it('holds a run up once, not after each file, where the state folder takes no writing', () => {
    const { folder } = own();
    mkdirSync(state);
    chmodSync(state, 0o500);
    const began = Date.now();
    for (let file = 0; file < 3; file++) note(folder);
    chmodSync(state, 0o700);
    expect(Date.now() - began).toBeLessThan(10_000);
  }, 30_000);

  it('judges the bytes it goes by: a record that changes under it is not taken for the one before', () => {
    const { folder, line } = own();
    note(folder);
    const other = recordIn(elsewhere(), [line], { device: 'T' });
    const changing = join(elsewhere(), 'report');
    mkdirSync(changing);
    const pipe = join(changing, 'run.json');
    execFileSync('mkfifo', [pipe]);
    // the first to read it gets another's record, and the next this Mac's own
    const says = 'cat "$1" > "$3"; sleep 0.3; exec cat "$2" > "$3"';
    const files = [other, folder].map((f) => join(f, 'run.json'));
    const writer = spawn('sh', ['-c', says, 'sh', ...files, pipe], { stdio: 'ignore' });
    try {
      expect(why(changing)).toContain(FOREIGN);
    } finally {
      writer.kill();
    }
  });

  it('is of a merged record where each run merged was made here', () => {
    const { flow, root, folder, line } = own();
    const second = recordIn(elsewhere(), [line], { label: 'b.flow' });
    const out = () => join(elsewhere(), 'whole');
    note(folder);
    const mixed = out();
    // a shard's report from a CI job, merged by a person here, is still another Mac's word
    mergeRuns([folder, second], mixed);
    expect(why(mixed)).toContain(FOREIGN);
    note(second);
    const whole = out();
    mergeRuns([folder, second], whole);
    expect(again(whole)?.slice(0, 2)).toEqual(['test', flow]);
    // over one of its own parts too
    mergeRuns([folder, second], folder);
    expect(why(folder)).toBe('');
    expect(root).not.toBe(folder);
  });
});

describe("a run's file again, of a record not made on this Mac", () => {
  it('is refused where the record lies outside the project of the flow it names', () => {
    const { root, flow } = projectIn();
    const line = `appdyno test '${flow}' --device S`;
    const far = recordIn(elsewhere(), [line]);
    const refusal = `is outside the project of ${flow}: run it again from a terminal there`;
    expect(why(far)).toBe(`the run was not made on this Mac, and its folder ${far} ${refusal}`);
    // nor by a name inside that leads out of it, or back up out of a folder that is one
    symlinkSync(far, join(root, 'linked'));
    expect(why(join(root, 'linked'))).toContain('is outside the project of');
    expect(why(`${root}/../../${far.split('/').slice(-2).join('/')}`)).toContain(refusal);
    mkdirSync(join(root, 'copied'));
    symlinkSync(join(far, 'run.json'), join(root, 'copied', 'run.json'));
    expect(why(join(root, 'copied'))).toContain('is outside the project of');
  });

  it('is refused with a build or a flow from outside, however its path is written', () => {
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
      expect(why(recordIn(root, [line])), JSON.stringify(build)).toContain(says);
    }
    const linked = `appdyno test '${root}/flows/linked.flow' --device S`;
    const named = { label: 'linked.flow' };
    expect(why(recordIn(root, [linked], named))).toContain('leads out of its project');
    const spaced = `appdyno test '${flow} ' --device S`;
    expect(why(recordIn(root, [spaced]))).toContain("is no flow's file");
  });

  it("is refused where its line is of another file or device than the window's list names", () => {
    const { root, flow } = projectIn();
    const pixel = 'browserstack:Google Pixel 9-16.0';
    const other = 'is not the file and device its list names';
    for (const [device, named] of [
      [pixel, { device: 'iPhone 17' }],
      [`${pixel} `, { device: pixel }],
      [`${pixel}\n`, { device: pixel }],
      ['S', { label: 'b.flow' }],
      ['S', { label: 'ya.flow' }],
    ] as const) {
      const line = `appdyno test '${flow}' --device '${device}'`;
      expect(why(recordIn(root, [line], named)), JSON.stringify(named)).toContain(other);
    }
  });

  it("takes a home folder kept in git for no project: a person's downloads lie in it", () => {
    const home = elsewhere();
    vi.stubEnv('HOME', home);
    mkdirSync(join(home, '.git'));
    mkdirSync(join(home, 'flows'));
    const flow = join(home, 'flows', 'a.flow');
    writeFileSync(flow, 'open\n');
    const far = recordIn(join(home, 'Downloads'), [`appdyno test '${flow}' --device S`]);
    expect(why(far)).toContain('is outside the project of');
    // nor by another name of it, nor for a flow that lies in it with no folder of its own
    const link = join(elsewhere(), 'home');
    symlinkSync(home, link);
    writeFileSync(join(home, 'a.flow'), 'open\n');
    for (const other of [join(link, 'flows', 'a.flow'), join(home, 'a.flow')]) {
      const line = `appdyno test '${other}' --device S`;
      expect(why(recordIn(join(home, 'Downloads'), [line])), other).toContain(
        'is outside the project of',
      );
    }
    const near = recordIn(join(home, 'flows'), [`appdyno test '${flow}' --device S`]);
    expect(HUB_RUNS.again?.({ folder: near, case: 0 })?.[1]).toBe(flow);
    vi.unstubAllEnvs();
  });
});
