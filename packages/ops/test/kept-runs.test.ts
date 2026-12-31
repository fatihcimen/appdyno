import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { callerOf } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerContext } from '../src/context.js';
import { keptRuns, noteRun, type RunRecord } from '../src/index.js';
import { DEFAULT_POLICY } from '../src/policy.js';

describe('the runs made on this Mac, by where they were kept', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  /** A run kept in a folder of that name, noted as one made here. */
  const run = (name: string, record: RunRecord = aRecord([aCase('checkout.flow')])) => {
    const folder = join(dir, name);
    mkdirSync(folder, { recursive: true });
    // each run has an id of its own
    const text = JSON.stringify({ ...record, id: name });
    writeFileSync(join(folder, 'run.json'), text);
    noteRun(folder, text);
    return folder;
  };
  const folders = () => [...keptRuns()].map((r) => r.dir);

  it('are none where nothing was noted', () => {
    expect(folders()).toEqual([]);
  });

  it('come newest first, each with its record as it lies there', () => {
    const first = run('one');
    const second = run('two', aRecord([failed('login.flow')]));
    expect(folders()).toEqual([second, first]);
    expect([...keptRuns()].map((r) => r.record?.verdict)).toEqual(['FAIL', 'PASS']);
  });

  it('leave out one whose folder is gone, and one whose record another took the place of', () => {
    const gone = run('gone');
    const changed = run('changed');
    const stays = run('stays');
    rmSync(gone, { recursive: true });
    writeFileSync(join(changed, 'run.json'), JSON.stringify(aRecord([failed('other.flow')])));
    expect(folders()).toEqual([stays]);
  });

  it('are one a folder, however often it was run into: what lies there is the newest', () => {
    run('out');
    const out = run('out', aRecord([failed('login.flow')]));
    expect(folders()).toEqual([out]);
  });

  it('count a run inside another run as a part of it, as a lane is', () => {
    run('out/lane-1');
    run('out/lane-2');
    const out = run('out', aRecord([aCase('a.flow'), aCase('b.flow')]));
    expect(folders()).toEqual([out]);
  });

  it('read a list an earlier version wrote, whose runs say no folder, and leave those out', () => {
    mkdirSync(join(dir, 'state'), { recursive: true });
    const earlier = [{ sha256: 'a'.repeat(64), from: dir }, { sha256: 'b'.repeat(64) }];
    writeFileSync(join(dir, 'state', 'runs.json'), JSON.stringify(earlier));
    expect(folders()).toEqual([]);
    const made = run('new');
    expect(folders()).toEqual([made]);
  });

  it('are read no further than they are asked for', () => {
    for (const name of ['a', 'b', 'c']) run(name);
    const read = keptRuns();
    expect(read.next().value?.dir).toBe(join(dir, 'c'));
    // one that goes meanwhile is looked for as its turn comes
    rmSync(join(dir, 'b'), { recursive: true });
    expect(read.next().value?.dir).toBe(join(dir, 'a'));
  });

  describe('a reproduction among them', () => {
    let device: FakeDevice;
    let call: ReturnType<typeof callerOf>;
    beforeEach(() => {
      device = new FakeDevice();
      const provider: DeviceProvider = {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      };
      const policy = { ...DEFAULT_POLICY, writeDirs: [tmpdir()] };
      call = callerOf(new ServerContext(policy, [provider], { app: 'dev.app' }));
    });

    const repro = (steps: string) => {
      const folder = join(dir, 'appdyno-repro');
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'repro.flow'), `app dev.app\n${steps}\n`);
      return folder;
    };
    const replay = (folder: string) =>
      call('run_flow', {
        action: 'test',
        file: join(folder, 'repro.flow'),
        to: join(folder, 'replay'),
        retries: 0,
      });
    const bundle = (folder: string) =>
      call('record_session', { kind: 'report', action: 'write', dir: folder });
    const only = () => {
      const all = [...keptRuns()];
      expect(all).toHaveLength(1);
      return all[0];
    };

    it('is there with no replay, by what its page says happened', async () => {
      const folder = repro('open_link "app://x"');
      await bundle(folder);
      expect(only()).toMatchObject({ dir: folder, bug: { happened: 'steps' } });
      expect(only()?.bug?.again).toBeUndefined();
      expect(only()?.record).toBeUndefined();
      expect(only()?.at).toBeGreaterThan(Date.now() - 60_000);
    });

    it('says a crash, and the moment the flight recorder kept', async () => {
      const folder = repro('open_link "app://x"');
      writeFileSync(join(folder, 'dev.app-flight-20261119T101010.timeline.html'), '<p>it</p>');
      await bundle(folder);
      expect(only()?.bug?.happened).toBe('moment');
      device.crashReports = [{ at: new Date().toISOString(), reason: 'SIGABRT' }];
      await bundle(folder);
      expect(only()?.bug?.happened).toBe('crash');
    });

    it('is one row with its replay, which says whether it happened again', async () => {
      const folder = repro('open_link "app://x"\nassert text="Nowhere" timeoutMs=200');
      await replay(folder);
      // its page is not written yet: the goal is still under way
      expect([...keptRuns()]).toEqual([]);
      await bundle(folder);
      expect(only()).toMatchObject({ dir: folder, bug: { again: true } });
      expect(only()?.record?.cases).toHaveLength(1);
      repro('open_link "app://x"');
      await replay(folder);
      await bundle(folder);
      expect(only()?.bug).toEqual({ happened: 'steps', again: false });
    });
  });
});
