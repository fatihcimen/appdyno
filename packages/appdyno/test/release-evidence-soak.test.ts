import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import {
  ADB,
  EMULATOR,
  FILE,
  GATES,
  HOUR,
  kept,
  mcpFile,
  ran,
  record,
  repoOf,
  SIMULATOR,
  SOAK,
  soakFile,
  stampOf,
  step,
  type Repo,
} from './release-evidence-repo.js';

const UDID = '8F1C2D3E-4A5B-4C6D-8E7F-0A1B2C3D4E5F';
const EMU = 'emulator-5554';
const MAIN = 'packages/appdyno/src/main.ts';
/** The two devices' names in what the check says, and where a Mac keeps its nights. */
const [SIM_NAME, EMU_NAME] = [SIMULATOR.device, EMULATOR.device];
const NIGHTS = '.appdyno-ci/soaks';

type Night = {
  facts?: typeof SIMULATOR;
  /** The soak's file and its server's, each as its suite left it: none where it was stopped before it wrote one. */
  soak?: ReturnType<typeof soakFile> | null;
  mcp?: ReturnType<typeof mcpFile> | null;
  exit?: number;
  clean?: boolean;
  /** Killed on the way, as by a boot of the Mac: nothing is written after its beginning. */
  killed?: boolean;
};
/** A night's soak of HEAD so many hours ago, as `ci.sh --soak` has it kept: as it begins, and as it ended. */
const night = (r: Repo, hours: number, o: Night = {}) => {
  const facts = o.facts ?? EMULATOR;
  const id = facts.kind === 'android' ? EMU : UDID;
  const head = r.git('rev-parse', 'HEAD');
  const stamp = stampOf(Date.now() - hours * HOUR);
  const began = r.run('soaked', id, head, stamp);
  expect([began.status, began.stderr]).toEqual([0, '']);
  if (o.killed) return;
  const steps = [step('soak-fixture'), step('soak', o.exit ?? 0)];
  // of the stamp it began with, as ci.sh has one a run
  const file = `.ci/runs/${stamp}.json`;
  r.write(file, JSON.stringify({ stamp, steps, head, clean: o.clean ?? true, facts }));
  const [soak, mcp] = [
    o.soak === undefined ? soakFile() : o.soak,
    o.mcp === undefined ? mcpFile() : o.mcp,
  ];
  if (soak) r.write(`.ci/logs/${stamp}-soak/soak.json`, JSON.stringify(soak));
  if (mcp) r.write(`.ci/logs/${stamp}-soak/soak-mcp.json`, JSON.stringify(mcp));
  const ended = r.run('soaked', id, head, stamp, file);
  expect(ended.status).toBe(0);
};
/** A repository with a simulator whose facts can be read, as `soaked` reads them while the soak begins. */
const repo = () => {
  const r = repoOf({ adb: ADB });
  const list = (what: string, json: object) => `*"${what} -j"*) echo '${JSON.stringify(json)}' ;;`;
  const runtime = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';
  const type = 'com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro';
  r.write(
    '.tools/xcrun',
    `#!/bin/sh\ncase "$*" in\n${[
      list('devices', { devices: { [runtime]: [{ udid: UDID, deviceTypeIdentifier: type }] } }),
      list('runtimes', {
        runtimes: [{ identifier: runtime, name: 'iOS 27.2', buildversion: '24C101' }],
      }),
      list('devicetypes', { devicetypes: [{ identifier: type, name: 'iPhone 18 Pro' }] }),
    ].join('\n')}\nesac\n`,
  );
  return r;
};
/** Whether a sweep of HEAD on this device leaves its soak to the night's. */
const taken = (r: Repo, id = EMU) => {
  const x = r.run('night', id, r.git('rev-parse', 'HEAD'));
  expect(x.stderr).toBe('');
  return x.status === 0;
};
/** A sweep of HEAD that ran no soak of its own, with its gates, written into the evidence: what that said. */
const swept = (r: Repo, facts: typeof SIMULATOR, hours = 1) => {
  const id = facts.kind === 'android' ? EMU : UDID;
  return r.run(
    'add',
    ran(r, hours, { gates: true, soak: false, facts }),
    id,
    r.git('rev-parse', 'HEAD'),
  );
};
/** Both devices' nights, then both sweeps on them, the evidence committed. */
const released = (r: Repo, hours = 20) => {
  night(r, hours, { facts: SIMULATOR });
  night(r, hours - 1);
  for (const facts of [SIMULATOR, EMULATOR]) {
    const add = swept(r, facts);
    expect([add.status, add.stderr]).toEqual([0, '']);
  }
  r.commit('the evidence');
};
/** The evidence as it is, changed by hand and committed. */
const altered = (r: Repo, change: (e: ReturnType<typeof kept>) => void) => {
  const e = kept(r);
  change(e);
  writeFileSync(join(r.dir, FILE), JSON.stringify(e));
  r.commit('the evidence, altered');
};
const NO_SOAK = `${EMU_NAME}: no soak`;

describe("a night's soak in a release's sweep", () => {
  it('stands in for the soak of the sweep, named with its commit, its time and its numbers', () => {
    const r = repo();
    const soaked = r.git('rev-parse', 'HEAD');
    released(r);
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([0, '']);
    const [sim, emu] = kept(r).runs;
    expect(must(emu, 'the second run')).toMatchObject({
      night: {
        ...EMULATOR,
        commit: soaked,
        clean: true,
        steps: [{ step: 'soak-fixture' }, { step: 'soak' }],
        soak: { minutes: 30.4, ratePct: 100, passed: true },
        mcp: { minutes: 20.1, judged: 3, over: 0 },
      },
    });
    expect(must(sim, 'the first run').night?.device).toBe(SIM_NAME);
    expect(must(emu, 'the second run').soak).toBeUndefined();
    const at = must(emu?.night, 'its night').at;
    expect(check.stdout).toContain(
      `| 100 % of 1312 calls, 30.4 min, passed, run earlier | 100 % of 1312 calls`,
    );
    expect(check.stdout).toContain(`The soak ran earlier, at ${at}, on this commit.`);
  });

  it('is of the same product: the docs, a test and a workflow may differ, and nothing that ships or that it runs', () => {
    const same: [string, string][] = [
      ['CHANGELOG.md', '## 1.4.0\n'],
      ['packages/core/test/a.test.ts', '\n'],
      ['device-tests/ios.test.ts', '// APPDYNO_IOS_UDID \n'],
      ['.github/workflows/ci.yml', '\n'],
    ];
    const other: [string, string][] = [
      [MAIN, 'export const fixed = 1;\n'],
      // what ships names its version: a raise is another product
      ['packages/appdyno/package.json', '{ "version": "1.4.1" }\n'],
      ['pnpm-lock.yaml', '\n'],
      ['android/agent/src/main/A.kt', '\n'],
      ['ios/Runner/A.swift', '\n'],
      ['device-tests/soak.test.ts', '\n'],
      ['device-tests/soak-mcp.test.ts', '\n'],
      ['device-tests/soak-report.ts', '\n'],
      ['scripts/ci-lib.sh', '\n'],
      ['packages/appdyno/src/a.test.ts', '\n'],
    ];
    const r = repo();
    night(r, 10);
    for (const [cases, stands] of [
      [same, true],
      [other, false],
    ] as const)
      for (const [file, text] of cases) {
        r.git('reset', '-q', '--hard', r.first);
        r.git('clean', '-qfd');
        r.write(file, text);
        r.commit('another commit');
        expect([file, taken(r)]).toEqual([file, stands]);
      }
  });

  it('is 2 days old at most when the tag is checked, and a sweep takes none that would not be by its end', () => {
    for (const [hours, stands] of [
      [23, true],
      [25, false],
      [49, false],
    ] as const) {
      const r = repo();
      night(r, hours);
      expect([hours, taken(r)]).toEqual([hours, stands]);
    }
    const r = repo();
    released(r, 23);
    altered(r, (e) => {
      const n = must(e.runs[1]?.night, 'its night');
      n.at = new Date(Date.now() - 49 * HOUR).toISOString();
    });
    const old = r.run('check');
    expect(old.status).toBe(1);
    expect(old.stderr).toMatch(
      new RegExp(
        `^release evidence: ${EMU_NAME}: the earlier soak it names ran \\S+, over 2 days ago\\n$`,
      ),
    );
  });

  it('is of the same device: another model or another OS of it soaks for itself, and one not read is no device', () => {
    const r = repo();
    night(r, 10, { facts: SIMULATOR });
    expect([taken(r, UDID), taken(r, EMU)]).toEqual([true, false]);
    night(r, 9, { facts: { ...EMULATOR, os: 'Android 15 (API 35)' } });
    expect(taken(r, EMU)).toBe(false);
    r.write('.tools/sdk/platform-tools/adb', '#!/bin/sh\nexit 1\n');
    night(r, 8, { facts: { ...EMULATOR, device: 'Android emulator', os: 'unknown' } });
    expect(taken(r, EMU)).toBe(false);
  });

  it('is whole: one cut short, ended early, failed, held to less, of a changed tree or without its server is none', () => {
    const cases: [string, Night][] = [
      ['killed', { killed: true }],
      ['stopped before its file', { soak: null, mcp: null, exit: 1 }],
      ['shorter than half an hour', { soak: soakFile({ ran: 12 }) }],
      ['a step that failed', { exit: 1 }],
      ['a rate under', { soak: soakFile({ ratePct: 98, passed: false }) }],
      ['held to less', { soak: soakFile({ threshold: 90 }) }],
      ['no MCP server', { mcp: null }],
      ['a short MCP server', { mcp: mcpFile({ ran: 8 }) }],
      ['an MCP server over its budget', { mcp: mcpFile({ over: true }) }],
      ['a tree with a change', { clean: false }],
    ];
    const r = repo();
    for (const [what, o] of cases) {
      // the logs too: two cases within a second have one stamp, and the second found the first's files
      for (const left of [NIGHTS, '.ci/logs'])
        rmSync(join(r.dir, left), { recursive: true, force: true });
      night(r, 10, o);
      expect([what, taken(r)]).toEqual([what, false]);
      const add = swept(r, EMULATOR);
      expect([what, add.status, add.stderr.includes(NO_SOAK)]).toEqual([what, 1, true]);
      expect(must(kept(r).runs[0], 'its run').night).toBeUndefined();
    }
  });

  it('is the last one: a red, killed or short soak after a green one takes the green one away, and a later green gives it back', () => {
    for (const o of [
      { exit: 1 },
      { killed: true },
      { soak: soakFile({ ran: 3 }) },
    ] satisfies Night[]) {
      const r = repo();
      night(r, 20);
      expect(taken(r)).toBe(true);
      night(r, 6, o);
      expect(taken(r)).toBe(false);
      expect(swept(r, EMULATOR).stderr).toContain(NO_SOAK);
      night(r, 3);
      expect(taken(r)).toBe(true);
    }
    // another product's red says nothing of this one, nor does another device's
    const r = repo();
    night(r, 20);
    night(r, 15, { facts: SIMULATOR, exit: 1 });
    r.write(MAIN, 'export const broken = 1;\n');
    r.commit('broken');
    night(r, 10, { exit: 1 });
    r.git('revert', '--no-edit', 'HEAD');
    expect(taken(r)).toBe(true);
  });

  it('is refused by the check on this Mac where a later night of the same product was red', () => {
    const r = repo();
    released(r);
    night(r, 0.5, { exit: 1 });
    const check = r.run('check');
    expect(check.status).toBe(1);
    expect(check.stderr).toMatch(
      new RegExp(
        `^release evidence: ${EMU_NAME}: a later soak, of \\S+, did not pass: step soak failed \\(exit 1\\)\\n$`,
      ),
    );
    // and it may be run again for that, as one that failed in the sweep may
    expect(r.run('rerun', 'soak', EMU, r.git('rev-parse', 'HEAD')).status).toBe(0);
    expect(r.run('rerun', 'soak', UDID, r.git('rev-parse', 'HEAD')).stderr).toContain(
      'soak passed in that sweep: only what failed is run again',
    );
  });

  it('is held to the same in the evidence, where another hand wrote it', () => {
    const cases: [string, (n: NonNullable<ReturnType<typeof kept>['runs'][0]['night']>) => void][] =
      [
        [
          'the earlier soak it names is of another device: iPhone 18 Pro simulator',
          (n) => (n.device = SIM_NAME),
        ],
        [
          'the earlier soak it names is of other product files',
          (n) => ((n.commit = 'f'.repeat(40)), (n.product = '0')),
        ],
        [
          'the earlier soak it names ran on a tree with a change not committed',
          (n) => (n.clean = false),
        ],
        ['soak of 12 min, under 30', (n) => (must(n.soak, 'its soak').minutes = 12)],
        ['step soak failed (exit 1)', (n) => (must(n.steps[1], 'its step').exit = 1)],
        ['no soak', (n) => delete n.soak],
      ];
    const r = repo();
    released(r);
    const head = r.git('rev-parse', 'HEAD');
    for (const [said, change] of cases) {
      r.git('reset', '-q', '--hard', head);
      altered(r, (e) => {
        change(must(e.runs[1]?.night, 'its night'));
      });
      const check = r.run('check');
      expect([check.status, check.stderr]).toEqual([1, `release evidence: ${EMU_NAME}: ${said}\n`]);
    }
  });

  it('gives way to the soak the sweep ran itself, passed or not', () => {
    const r = repo();
    night(r, 10);
    const id = EMU;
    const own = ran(r, 1, { gates: true, facts: EMULATOR });
    r.write(
      own.replace('runs', 'logs').replace('.json', '-soak/soak.json'),
      JSON.stringify(soakFile({ ran: 4 })),
    );
    const add = r.run('add', own, id, r.git('rev-parse', 'HEAD'));
    expect(add.stderr).toContain(`${EMU_NAME}: soak of 4 min, under 30`);
    expect(must(kept(r).runs[0], 'its run').night).toBeUndefined();
  });

  it('is mended by one rerun of the soak where it went too old, and stands for nothing it cannot read', () => {
    const r = repo();
    released(r, 23);
    altered(r, (e) => {
      const n = must(e.runs[1]?.night, 'its night');
      n.at = new Date(Date.now() - 49 * HOUR).toISOString();
    });
    const head = r.git('rev-parse', 'HEAD');
    expect(r.run('rerun', 'soak', EMU, head).status).toBe(0);
    const again = record(
      r,
      0.1,
      SOAK.map((s) => step(s)),
      { facts: EMULATOR },
    );
    r.write(`.ci/logs/${again.stamp}-soak/soak.json`, JSON.stringify(soakFile()));
    r.write(`.ci/logs/${again.stamp}-soak/soak-mcp.json`, JSON.stringify(mcpFile()));
    expect(r.run('rerun', 'soak', EMU, head, again.file).status).toBe(0);
    expect(r.run('check').stderr).toBe('');

    const s = repo();
    night(s, 5);
    writeFileSync(join(s.dir, NIGHTS, '20261101T000000Z-android.json'), '{"at":');
    const asked = s.run('night', EMU, s.git('rev-parse', 'HEAD'));
    expect(asked.status).toBe(1);
    expect(asked.stderr).toContain('20261101T000000Z-android.json');
  });

  it("is kept by this Mac's person's folder, so that a sweep in another checkout finds it, with no serial in it", () => {
    const r = repo();
    mkdirSync(join(r.dir, '.ci'), { recursive: true });
    night(r, 5, { facts: SIMULATOR });
    const files = readdirSync(join(r.dir, NIGHTS));
    expect(files).toEqual([expect.stringMatching(/^\d{8}T\d{6}Z-simulator\.json$/)]);
    const text = readFileSync(join(r.dir, NIGHTS, must(files[0], 'its file')), 'utf8');
    expect(text).not.toContain(UDID);
    expect(text).not.toContain(r.dir);
    expect(GATES.some((g) => text.includes(`"${g}"`))).toBe(false);
  });
});
