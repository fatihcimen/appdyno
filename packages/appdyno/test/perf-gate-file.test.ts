import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { must } from '@appdyno/core';
import { assert, describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/usage.js';

/** A file people copy and nothing here runs: what can rot in it is held to the command table. */
const file = readFileSync(
  join(import.meta.dirname, '../../../docs/examples/perf-gate.yml'),
  'utf8',
);
const code = file
  .split('\n')
  .filter((l) => !l.trimStart().startsWith('#'))
  .join('\n');

const calls = [...code.matchAll(/\$APPDYNO (.+)$/gm)].map((m) => must(m[1], 'a call').split(' '));

const tableEntry = (words: string[]) =>
  Object.keys(COMMANDS).find((name) => {
    const [first, second] = name.split(' ');
    return (
      first === words[0] &&
      (!second || (words[1] !== undefined && second.split('|').includes(words[1])))
    );
  }) as keyof typeof COMMANDS | undefined;

describe('the workflow file', () => {
  it('calls the gate from its base to its comment', () => {
    expect(calls.map((c) => c.slice(0, 2).join(' '))).toEqual([
      'test "$FLOW"',
      'perf baseline',
      'perf reference',
      'test "$FLOW"',
      'perf why',
      'perf comment',
    ]);
  });

  it.each(calls.map((c) => [c.join(' '), c] as const))(
    '%s is a command, with its flags',
    (_, c) => {
      const name = tableEntry(c);
      assert(name);
      const args = c.slice(name.split(' ').length);
      const { flags } = COMMANDS[name] as { flags?: ParseArgsConfig['options'] };
      expect(() => parseArgs({ args, options: flags ?? {}, allowPositionals: true })).not.toThrow();
    },
  );

  it('says what it cannot do, as the dashboard does', () => {
    expect(file).toContain('REAL MEASUREMENT NEEDS A REAL DEVICE');
    expect(file).toContain('real frame rates, frozen frames, hitches and energy need a phone');
    expect(file).toContain("GitHub's arm64 macOS runners");
  });

  it('holds no token but the repository’s own, and never runs a fork with a writing one', () => {
    expect(code.match(/\$\{\{[^}]*\}\}/g)?.filter((x) => /token|secret/i.test(x))).toEqual([
      '${{ github.token }}',
    ]);
    expect(code).not.toContain('pull_request_target');
    expect(code).toContain('gh pr comment "$PR" --repo "$GITHUB_REPOSITORY" --body-file');
  });

  it('waits for a quiet runner before the run the gate reads, after the build that loads it', () => {
    const pr = must(
      code.split('- name: ').find((s) => s.startsWith('The pull request')),
      'the pull request step',
    );
    expect(pr.indexOf('settle')).toBeGreaterThan(pr.indexOf('simctl install'));
    expect(pr.indexOf('settle')).toBeLessThan(pr.indexOf('$APPDYNO test'));
  });

  it('goes on past the measured run’s own gate codes to the gate step, and stops on a flow that did not pass', () => {
    const pr = must(
      code.split('- name: ').find((s) => s.startsWith('The pull request')),
      'the pull request step',
    );
    // measured once, as the gate step reads the newest run alone
    expect(pr).toContain('--measure --iterations 7 --remeasure 0 || code=$?');
    expect(pr).toContain(
      `[ "$code" = 0 ] || jq -e 'all(.cases[]; .outcome == "passed")' appdyno-artifacts/run.json`,
    );
  });

  it('says a run the gate could not judge fails the job', () => {
    expect(file).not.toContain('fails nothing');
    expect(file).toContain('`noisy`');
    expect(file).toContain('`few-samples`');
  });

  it('takes the baseline as ready by its own exit, which is non-zero until it can call a change', () => {
    const steps = code.split('- name: ');
    const base = must(
      steps.find((s) => s.startsWith('The base')),
      'the base step',
    );
    expect(base).toContain('if $APPDYNO perf baseline --app "$APP"; then ready=yes; break; fi');
    expect(base).toContain('[ "$ready" = yes ]');
    expect(base).not.toContain('added');
  });

  it('writes the comment whatever the gate said, and fails a regression and what it could not decide apart', () => {
    const steps = code.split('- name: ');
    const named = (start: string) =>
      must(
        steps.find((s) => s.startsWith(start)),
        start,
      );
    // a step that fails stops those after it: the gate's keeps its code and passes
    expect(named('The gate')).toContain('|| code=$?');
    expect(named('The gate')).toContain('echo "code=$code" >> "$GITHUB_OUTPUT"');
    expect(named('The comment')).toContain('if: always()');
    expect(named('Fail on a regression')).toContain(
      "if: steps.gate.outputs.code != '0' && steps.gate.outputs.code != '3'",
    );
    expect(named('Fail as not decided')).toContain("if: steps.gate.outputs.code == '3'");
    expect(named('Fail as not decided')).toContain('exit 3');
  });
});
