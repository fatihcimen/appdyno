import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { jobsOf, needsOf, workflow } from './workflow-text.js';

const root = join(import.meta.dirname, '../../..');
const SCRIPT = join(root, 'scripts/mcp-registry.sh');
const job = must(jobsOf(workflow('release.yml')).registry, 'the job registry');
const steps = job
  .split('\n      - ')
  .slice(1)
  .map((step) => `${step.trimEnd()}\n`);

/**
 * The script with a stand-in for each program it asks: npm serves the version from its `served`th look on, the registry
 * answers 200 where it lists it already, and each call of the publisher is written down.
 */
function setup(o: { served?: number; listed?: boolean; refused?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-registry-'));
  const said = (name: string) => join(dir, name);
  const program = (name: string, body: string) => {
    writeFileSync(said(name), `#!/bin/sh\n${body}\n`);
    chmodSync(said(name), 0o755);
  };
  program(
    'npm',
    `echo "$@" >> "${said('npm.log')}"\n[ "$(wc -l < "${said('npm.log')}")" -ge ${String(o.served ?? 1)} ] && echo 1.7.0`,
  );
  program('curl', `echo "$@" >> "${said('curl.log')}"\nprintf ${o.listed ? '200' : '404'}`);
  program('publisher', `echo "$@" >> "${said('publisher.log')}"\nexit ${o.refused ? '1' : '0'}`);
  const server = { name: 'io.github.example/appdyno', version: '1.7.0' };
  writeFileSync(said('server.json'), JSON.stringify(server));
  const run = (...args: string[]) =>
    spawnSync('sh', [SCRIPT, ...args], {
      cwd: dir,
      env: {
        PATH: `${dir}:${process.env.PATH ?? ''}`,
        APPDYNO_NPM_AGAIN_S: '0',
        APPDYNO_NPM_LOOKS: '4',
      },
      encoding: 'utf8',
    });
  const log = (name: string) =>
    existsSync(said(name)) ? readFileSync(said(name), 'utf8').trim().split('\n') : [];
  return { run, publisher: said('publisher'), log };
}

describe("a release's version in the MCP registry", () => {
  it('is published by the identity of the run, once npm serves it', () => {
    const s = setup({ served: 3 });
    const r = s.run(s.publisher);
    expect(r.status, r.stderr).toBe(0);
    expect(s.log('npm.log')).toHaveLength(3);
    expect(s.log('publisher.log')).toEqual(['login github-oidc', 'publish server.json']);
  });

  it('is left as it is where the registry lists it', () => {
    const s = setup({ listed: true });
    const r = s.run(s.publisher);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('the registry lists 1.7.0 already');
    expect(s.log('curl.log').join()).toContain(
      '/v0.1/servers/io.github.example%2Fappdyno/versions/1.7.0',
    );
    expect(s.log('publisher.log')).toEqual([]);
  });

  it('fails where npm never serves it, or the registry takes it not', () => {
    const late = setup({ served: 9 });
    const r = late.run(late.publisher);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('npm does not serve 1.7.0');
    expect(late.log('publisher.log')).toEqual([]);
    const refused = setup({ refused: true });
    expect(refused.run(refused.publisher).status).not.toBe(0);
  });

  it('is said by a rehearsal, which asks nobody and publishes nothing', () => {
    const s = setup();
    const r = s.run();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('io.github.example/appdyno 1.7.0');
    for (const log of ['npm.log', 'curl.log', 'publisher.log']) expect(s.log(log)).toEqual([]);
  });
});

describe("the release's registry job", () => {
  it('comes after the release, with the right to say who it is and none to write here', () => {
    expect(needsOf(job)).toEqual(['publish']);
    expect(job).toMatch(/\n {6}contents: read\n/);
    expect(job.match(/: write\b/g)).toHaveLength(1);
    expect(job).toMatch(/\n {6}id-token: write\n/);
    expect(job).not.toContain('secrets.');
  });

  it('takes the publisher by its digest, and publishes on a tag alone', () => {
    const which = (text: string) => steps.filter((s) => s.includes(text));
    expect(must(which('mcp-publisher_linux_amd64.tar.gz')[0], 'its download')).toMatch(
      /if: github\.event_name == 'push'[^]*sha256sum -c -\n[^]* SHA256: [0-9a-f]{64}\n/,
    );
    expect(which('scripts/mcp-registry.sh "$RUNNER_TEMP/mcp-publisher"\n')).toEqual([
      expect.stringContaining("if: github.event_name == 'push'"),
    ]);
    expect(which('scripts/mcp-registry.sh\n')).toEqual([
      expect.stringContaining("if: github.event_name != 'push'"),
    ]);
  });
});
