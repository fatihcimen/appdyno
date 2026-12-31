import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { esc, type DeviceProvider } from '@appdyno/core';
import { parseFlow, RunRecord } from '@appdyno/flows';
import { beforeEach, describe, expect, it } from 'vitest';
import { ServerContext } from '../src/context.js';
import { mergeRuns, readRun, readWhose, shareLines, zipRun } from '../src/flow/share.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';

const SECRET = 's3cr3t-pass';

function connect(device = new FakeDevice(), asks?: 'person') {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, ...(asks && { asks }), secrets: [SECRET], writeDirs: [tmpdir()] },
    [provider],
    { app: 'dev.app' },
  );
  return { call: callerOf(ctx), device };
}

describe("a reproduction's page", () => {
  let dir: string;
  beforeEach(() => {
    process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    dir = mkdtempSync(join(tmpdir(), 'appdyno-repro-'));
  });

  const folder = () => {
    writeFileSync(
      join(dir, 'repro.flow'),
      `app dev.app\nopen_link "app://x"\ntype "hello"\nassert text="Nowhere" timeoutMs=200\n`,
    );
    writeFileSync(join(dir, 'dev.app-flight-20261119T101010.timeline.html'), '<p>the moment</p>');
  };

  it('says what happened and what the replay showed, holds no secret, and keeps a record that reads as a run', async () => {
    const { call, device } = connect();
    device.crashReports = [{ at: new Date().toISOString(), reason: `SIGABRT ${SECRET}` }];
    device.logLines = [`signed in with ${SECRET}`];
    folder();
    await call('run_flow', {
      action: 'test',
      file: join(dir, 'repro.flow'),
      to: join(dir, 'replay'),
      retries: 0,
    });
    const r = await call('record_session', { kind: 'report', action: 'write', dir });
    expect(r.data).toMatchObject({ file: join(dir, 'index.html') });
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(html).toContain('reproduction');
    expect(html).toContain('The app crashed: SIGABRT');
    expect(html).toMatch(/Reproduced on replay: it failed at step 3/);
    expect(html).toContain('href="dev.app-flight-20261119T101010.timeline.html"');
    expect(html).toContain('href="replay/index.html"');
    expect(html).toContain('What this folder holds');
    expect(html).not.toContain(SECRET);
    // replayed on this Mac, so its record is one made here
    expect(readWhose(dir).own).toBe(true);
    const record = RunRecord.parse(JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')));
    expect(record.cases).toHaveLength(1);
    // what the replay left is named from the folder the record is in
    const evidence = Object.values(record.cases[0]?.attempts.at(-1)?.evidence ?? {});
    expect(evidence.length).toBeGreaterThan(0);
    for (const file of evidence) expect(file).toMatch(/^replay\//);
    expect(shareLines(readRun(dir)).join('\n')).toContain('This folder holds:');
    expect(readFileSync(join(dir, 'run.json'), 'utf8')).not.toContain(SECRET);
  });

  it('holds no secret its steps have as they are, in its page, its record or its replay', async () => {
    const { call } = connect();
    writeFileSync(
      join(dir, 'repro.flow'),
      `app dev.app\nopen_link "app://x?token=${SECRET}"\nassert text="Nowhere ${SECRET}" timeoutMs=200\n`,
    );
    await call('run_flow', {
      action: 'test',
      file: join(dir, 'repro.flow'),
      to: join(dir, 'replay'),
      retries: 0,
    });
    await call('record_session', { kind: 'report', action: 'write', dir });
    // the steps themselves are the folder's to replay
    const files = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && f.name !== 'repro.flow')
      .map((f) => join(f.parentPath, f.name));
    expect(files.filter((f) => readFileSync(f, 'utf8').includes(SECRET))).toEqual([]);
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toMatch(
      /Reproduced on replay: it failed at step 2/,
    );
    for (const r of [readRun(dir), readRun(join(dir, 'replay'))]) {
      const c = r.cases[0];
      expect(c?.steps?.map((st) => st.step)).toContain('open_link "app://x?token=•••"');
      expect(c?.attempts.at(-1)?.failure?.step).toBe('assert text="Nowhere •••" timeoutMs=200');
    }
  });

  describe('with a secret the flow declares, written in it as it is', () => {
    // made up for this test
    const DECLARED = 'declared-v4lue';
    const replayed = async () => {
      const { call } = connect();
      writeFileSync(
        join(dir, 'repro.flow'),
        [
          'app dev.app',
          'secret TOKEN',
          'open_link "app://x?t=${TOKEN}"',
          `assert text="Nowhere ${DECLARED}" timeoutMs=200`,
          `type "${DECLARED} again"`,
          '',
        ].join('\n'),
      );
      await call('run_flow', {
        action: 'test',
        file: join(dir, 'repro.flow'),
        to: join(dir, 'replay'),
        retries: 0,
        params: [`TOKEN=${DECLARED}`],
      });
      await call('record_session', { kind: 'report', action: 'write', dir });
    };
    const unzipped = (zip: string, name: string) =>
      execFileSync('/usr/bin/unzip', ['-p', zip, name], { encoding: 'utf8' });

    it('shows the steps as its replay hid them, and a step it never reached with nothing of its own', async () => {
      await replayed();
      const html = readFileSync(join(dir, 'index.html'), 'utf8');
      expect(html).not.toContain(DECLARED);
      expect(html).toContain(esc('open_link "app://x?t=${TOKEN}"'));
      expect(html).toContain(esc('assert text="Nowhere •••" timeoutMs=200'));
      expect(html).toContain(esc('type "•••"'));
    });

    it('sends no value of it in a copy, packed or merged, whose steps still replay', async () => {
      await replayed();
      const zip = join(mkdtempSync(join(tmpdir(), 'appdyno-copy-')), 'repro.zip');
      const out = mkdtempSync(join(tmpdir(), 'appdyno-merged-'));
      zipRun(dir, zip);
      mergeRuns([dir], out);
      for (const copy of [
        unzipped(zip, 'repro.flow'),
        readFileSync(join(out, 'repro.flow'), 'utf8'),
      ]) {
        expect(copy).not.toContain(DECLARED);
        expect(parseFlow(copy).secrets).toEqual(['TOKEN']);
        expect(copy).toContain('assert text="Nowhere •••" timeoutMs=200');
      }
      // the folder's own is the person's, as they wrote it
      expect(readFileSync(join(dir, 'repro.flow'), 'utf8')).toContain(DECLARED);
    });
  });

  it("keeps the reproduction's page in its zip, and packs none that would hold what is left out", async () => {
    const { call } = connect();
    folder();
    await call('run_flow', {
      action: 'test',
      file: join(dir, 'repro.flow'),
      to: join(dir, 'replay'),
      retries: 0,
    });
    await call('record_session', { kind: 'report', action: 'write', dir });
    const zip = join(mkdtempSync(join(tmpdir(), 'appdyno-copy-')), 'repro.zip');
    zipRun(dir, zip);
    const page = execFileSync('/usr/bin/unzip', ['-p', zip, 'index.html'], { encoding: 'utf8' });
    expect(page).toContain('reproduction');
    expect(page).toMatch(/Reproduced on replay: it failed at step 3/);
    expect(page).toContain('<h2>Run it again</h2>');
    expect(() => zipRun(dir, zip, { without: 'logs' })).toThrow(/holds its log/);
  });

  it('is written again as the folder grows, and says a replay that passed did not reproduce', async () => {
    const { call } = connect();
    folder();
    await call('record_session', { kind: 'report', action: 'write', dir });
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain('Not replayed yet');
    writeFileSync(join(dir, 'repro.flow'), 'app dev.app\nopen_link "app://x"\n');
    await call('run_flow', {
      action: 'test',
      file: join(dir, 'repro.flow'),
      to: join(dir, 'replay'),
      retries: 0,
    });
    await call('record_session', { kind: 'report', action: 'write', dir });
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(html).toContain('Did not reproduce on replay: it happened 1 time of 2.');
    expect(html).toContain('The flight recorder kept 1 page of the moment.');
  });

  it('reads a crash since a replay that passed as the bug again, as an app that dies after its last step', async () => {
    // the run passed, as the step that killed the app had answered, and the page said it did not reproduce
    const { call, device } = connect();
    folder();
    writeFileSync(join(dir, 'repro.flow'), 'app dev.app\nopen_link "app://x"\n');
    await call('run_flow', {
      action: 'test',
      file: join(dir, 'repro.flow'),
      to: join(dir, 'replay'),
      retries: 0,
    });
    device.crashReports = [{ at: new Date().toISOString(), reason: 'EXC_BREAKPOINT' }];
    await call('record_session', { kind: 'report', action: 'write', dir });
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain(
      'Reproduced on replay: the app crashed again: EXC_BREAKPOINT',
    );
  });

  it('says it was not replayed where the person said no to what the replay would do', async () => {
    const { call } = connect(undefined, 'person');
    folder();
    writeFileSync(join(dir, 'repro.flow'), 'app dev.app\nfresh clear\nopen_link "app://x"\n');
    // no client to ask: the clear is refused, and nothing ran
    await call('run_flow', {
      action: 'test',
      file: join(dir, 'repro.flow'),
      to: join(dir, 'replay'),
      retries: 0,
    });
    expect(readRun(join(dir, 'replay')).cases[0]?.attempts[0]?.failure?.code).toBe(
      'PERMISSION_REQUIRED',
    );
    await call('record_session', { kind: 'report', action: 'write', dir });
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(html).toContain('Not replayed yet');
    expect(html).not.toContain('Reproduced on replay');
  });

  it('bundles the first time where the replay left a record it cannot read', async () => {
    const { call } = connect();
    folder();
    mkdirSync(join(dir, 'replay'));
    writeFileSync(join(dir, 'replay', 'run.json'), '{"schema": 1, "id"');
    await call('record_session', { kind: 'report', action: 'write', dir });
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain('Not replayed yet');
  });

  it('is no reproduction where the folder holds no repro.flow: its page is its own', async () => {
    const { call } = connect();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), 'kept');
    await expect(call('record_session', { kind: 'report', action: 'write', dir })).rejects.toThrow(
      /holds an index\.html already/,
    );
  });
});
