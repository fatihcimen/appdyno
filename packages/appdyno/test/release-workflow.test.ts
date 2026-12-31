import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { jobsOf, keyOf, needsOf, valueOf, workflow } from './workflow-text.js';

const release = jobsOf(workflow('release.yml'));
const job = (name: string) => must(release[name], `the job ${name}`);
const RESULTS = ['success', 'failure', 'cancelled', 'skipped'];

/** Whether a job of the release runs, by its own `if`, on these results of what it needs. */
const runs = (
  name: string,
  o: Partial<Record<'passed' | 'gate' | 'checks' | 'publish', string>> & {
    run?: string;
    cancelled?: boolean;
  },
) => {
  const needs = {
    passed: { result: o.passed ?? 'success', outputs: { run: o.run ?? '' } },
    gate: { result: o.gate, outputs: {} },
    checks: { result: o.checks ?? 'success', outputs: {} },
    publish: { result: o.publish, outputs: {} },
  };
  const said = keyOf(job(name), 'if');
  return !!valueOf(must(said, `the condition of ${name}`), {
    needs,
    cancelled: () => o.cancelled ?? false,
  });
};

describe("a release's gate", () => {
  it("runs whenever main's own run of the commit was not found, whatever kept it from being", () => {
    expect(needsOf(job('gate'))).toEqual(['passed']);
    expect(runs('gate', { run: '' })).toBe(true);
    expect(runs('gate', { run: '183' })).toBe(false);
    // the look itself failed, was cut or never ran: what it said last counts for nothing
    for (const passed of ['failure', 'cancelled', 'skipped'])
      for (const run of ['', '183'])
        expect([passed, run, runs('gate', { passed, run })]).toEqual([passed, run, true]);
    expect(runs('gate', { run: '', cancelled: true })).toBe(false);
  });

  it('publishes on its own pass, or on a run of main found in its place, and on nothing else', () => {
    expect(needsOf(job('publish'))).toEqual(['passed', 'gate', 'checks']);
    const published: unknown[] = [];
    for (const gate of RESULTS)
      for (const passed of RESULTS)
        for (const run of ['', '183'])
          for (const checks of RESULTS)
            for (const cancelled of [false, true])
              if (runs('publish', { gate, passed, run, checks, cancelled }))
                published.push([gate, passed, run, checks, cancelled]);
    expect(published).toEqual([
      // the gate ran here and passed, whatever came of the look for another run
      ...RESULTS.flatMap((passed) =>
        ['', '183'].map((run) => ['success', passed, run, 'success', false]),
      ),
      // or it was left out for a run of main that was found
      ['skipped', 'success', '183', 'success', false],
    ]);
  });

  it('leaves the tap a condition of its own: a job after one left out is left out too, unless it says otherwise', () => {
    expect(needsOf(job('tap'))).toEqual(['publish']);
    for (const publish of RESULTS)
      expect([publish, runs('tap', { publish })]).toEqual([publish, publish === 'success']);
    expect(runs('tap', { publish: 'success', cancelled: true })).toBe(false);
  });

  it("takes the smokes' summaries from the run that passed: main's where the gate was left out, else its own", () => {
    const steps = job('publish').split(/^ {6}(?=- )/m);
    const downloads = steps.filter((s) => s.includes('uses: actions/download-artifact@'));
    expect(downloads).toHaveLength(2);
    for (const step of downloads) {
      const on = (run: string) =>
        ['run-id', 'github-token'].map((key) =>
          valueOf(must(keyOf(step, key, 10), key), {
            needs: { passed: { outputs: { run } } },
            github: { run_id: '900', token: 'a token' },
          }),
        );
      expect(on('183')).toEqual(['183', 'a token']);
      // with no token the action reads its own run, as it did before
      expect(on('')).toEqual(['900', '']);
    }
    expect(job('publish')).toMatch(/\n {6}actions: read\n/);
  });

  it('gives the look and the gate the right to read the runs, which a called workflow may not ask for beyond its caller', () => {
    const rights = (text: string) =>
      [
        ...(/^ {4}permissions:\n((?: {6}.+\n)+)/m.exec(text)?.[1] ?? '').matchAll(
          /^ {6}([\w-]+): (\w+)$/gm,
        ),
      ].map((m) => `${String(m[1])}: ${String(m[2])}`);
    expect(rights(job('passed'))).toEqual(['contents: read', 'actions: read']);
    const asked = Object.values(jobsOf(workflow('ci.yml'))).flatMap(rights);
    expect(asked).toContain('contents: read');
    expect(asked.filter((right) => !rights(job('gate')).includes(right))).toEqual([]);
  });

  it('writes what the look found as its output', () => {
    const line = must(/run: (node .*hosted-run\.mjs.*)\n/.exec(job('passed'))?.[1], 'the look');
    expect(line).toBe('node packages/appdyno/scripts/hosted-run.mjs main >>"$GITHUB_OUTPUT"');
    expect(job('passed')).toContain('run: ${{ steps.main.outputs.run }}');
  });
});

const script = readFileSync(
  join(import.meta.dirname, '../../../scripts/build-samples.mjs'),
  'utf8',
);
const app = readFileSync(join(import.meta.dirname, '../../../scripts/build-app.mjs'), 'utf8');

describe("a release's disk image", () => {
  it('has a second name with no version in it, summed and attached with the rest, for a link that never changes', () => {
    const steps = job('publish').split(/^ {6}(?=- )/m);
    const sums = must(
      steps.find((s) => s.startsWith('- name: The checksums')),
      'the checksums',
    );
    const copied = /cp "Appdyno-\$version-arm64\.dmg" (\S+)\n[^]*shasum -a 256 -- \*\.dmg /.exec(
      sums,
    );
    // the site's download buttons go to releases/latest/download/ and this
    expect(copied?.[1]).toBe('Appdyno-arm64.dmg');
    expect(app).toMatch(/^const NAME = 'Appdyno';$/m);
    expect(app).toContain('const image = `${NAME}-${version}-arm64.dmg`;');
  });
});

describe("a release's sample app", () => {
  const steps = job('publish').split(/^ {6}(?=- )/m);
  const at = (text: string) => steps.findIndex((s) => s.includes(text));

  it('is built after the package, whose build empties its folder, and before anything packs it', () => {
    const built = at('build-samples.mjs');
    expect(built).toBeGreaterThan(at('run: pnpm build'));
    for (const packs of ['build-mcpb.mjs', 'build-app.mjs --release', 'npm publish'])
      expect([packs, at(packs) > built]).toEqual([packs, true]);
  });

  it('is summed and attached, held to the hashes the package names, and kept with a rehearsal', () => {
    const sums = must(steps[at('- name: The checksums')], 'the checksums');
    const kept = must(steps[at("- name: The rehearsal's Mac app")], "the rehearsal's files");
    const listed = /shasum -a 256 -- (.+) >SHA256SUMS/.exec(sums)?.[1]?.split(' ');
    for (const file of ['appdyno-shop.apk', 'appdyno-shop-simulator.zip']) {
      expect(listed).toContain(file);
      expect(kept).toContain(`.app-build/${file}\n`);
      // by the names the script gives them
      expect(script).toContain(`'${file}'`);
    }
    expect(sums).toContain('agents/samples/samples.json');
  });

  it('comes with the Mac app for Android alone: a program for a simulator has no signature Apple takes', () => {
    expect(app).toContain("NATIVE_PARTS.samples.packaged, 'appdyno-shop-simulator.zip'");
    expect(app).toContain('filter: (f) => !left.includes(f)');
  });
});

describe("the package's own programs", () => {
  it('are built after the package and before anything packs it, and Apple took them before anything is published', () => {
    const steps = job('publish').split(/^ {6}(?=- )/m);
    const at = (text: string) => {
      const found = steps.flatMap((s, i) => (s.includes(text) ? [i] : []));
      expect([text, found.length]).toEqual([text, 1]);
      return must(found[0], text);
    };
    const order = [
      'run: pnpm build',
      'security import',
      'build-helpers.mjs --release',
      'build-mcpb.mjs',
      'build-app.mjs --release',
      'build-helpers.mjs --accepted',
      'npm publish',
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // a build of the package empties the folder they are in
    expect(steps.filter((s) => s.includes('pnpm build'))).toHaveLength(1);
  });
});
