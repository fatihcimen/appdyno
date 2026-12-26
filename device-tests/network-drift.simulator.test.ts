import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SIM_FIXTURE } from './helpers.js';
import { Simctl } from './workspace.js';

/**
 * A server's JSON answer that changes shape between two runs of `appdyno test`, by the built command line, on the
 * fixture on a simulator (APPDYNO_IOS_UDID): the first, with --update-baselines, writes the project's network baseline
 * from what the probe kept of the fixture's fetch; the second warns of each place that changed, and passes.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const LONG_MS = 300_000;

describe.skipIf(!udid)('a JSON answer that changed shape, by the probe on a simulator', () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-drift-')));
  const env = { ...process.env, APPDYNO_STATE_DIR: join(project, 'state') };
  const baseline = join(project, '.appdyno', 'network-baseline.json');
  /** What the server answers now: the test changes it between the runs. */
  let cart: unknown = { total: 12.5, owner: { name: 'Ada' }, items: [{ price: 3 }] };
  const web = createServer((_, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(cart));
  });
  let port = 0;

  const appdyno = (...args: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        process.execPath,
        [CLI, ...args],
        { env, cwd: project, timeout: LONG_MS, maxBuffer: 1 << 24 },
        (e, out, err) =>
          resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: `${out}${err}` }),
      );
    });
  const job = async (name: string, ...args: string[]) => {
    const artifacts = join(project, name);
    const r = await appdyno('test', 'flows', '--device', udid, '--artifacts', artifacts, ...args);
    process.stderr.write(`--- ${name}, exit ${r.code}\n${r.out}\n---\n`);
    return { ...r, artifacts };
  };

  beforeAll(async () => {
    await new Promise<void>((resolve) => web.listen(0, '127.0.0.1', resolve));
    port = (web.address() as AddressInfo).port;
    await new Simctl().install(udid, SIM_FIXTURE);
    mkdirSync(join(project, '.appdyno'), { recursive: true });
    writeFileSync(baseline, '{"version": 1}\n');
    mkdirSync(join(project, 'flows'), { recursive: true });
    writeFileSync(
      join(project, 'flows', 'cart.flow'),
      [
        `app ${APP}`,
        // its mock step starts the probe's capture, which keeps bodies as the project keeps a baseline; it restarts
        // the app, so it comes first
        `mock 127.0.0.1:${port}/unused status=204`,
        'launch',
        'open_link "appdyno-fixture://open/network"',
        `type "http://127.0.0.1:${port}/v1/carts/1042?session=s3ss10n" id=url_input replace`,
        'tap id=fetch',
        'request "/v1/carts/" status=2xx timeoutMs=15000',
        '',
      ].join('\n'),
    );
  }, 240_000);
  afterAll(() => {
    web.close();
  });

  it(
    'writes the shapes with --update-baselines, then warns where one changed and passes',
    async () => {
      const endpoint = `GET 127.0.0.1:${port}/v1/carts/{id}?session`;
      const written = await job('first', '--update-baselines');
      expect(written.code).toBe(0);
      expect(written.out).toContain(
        '.appdyno/network-baseline.json: 1 endpoint of flows/cart.flow written',
      );
      const text = readFileSync(baseline, 'utf8');
      expect(text).toContain(`"${endpoint}"`);
      expect(text).toContain('"response.total": "number"');
      expect(text).toContain('"response.owner.name": "string"');
      expect(text).not.toMatch(/1042|s3ss10n|Ada|12\.5/);

      cart = { total: '12.50', items: [{ price: 3 }] };
      const warned = await job('second');
      expect(warned.code).toBe(0);
      const total = `DRIFT ${udid} cart.flow: ${endpoint}: response.total was number, now string`;
      const owner = `DRIFT ${udid} cart.flow: ${endpoint}: response.owner was object, now absent`;
      expect(warned.out).toContain(total);
      expect(warned.out).toContain(owner);
      const verdict = readFileSync(join(warned.artifacts, 'verdict.txt'), 'utf8');
      expect(verdict.split('\n')[0]).toMatch(/^PASS: 1 passed, 0 flaky, 0 failed/);
      // by the place's name
      expect(verdict).toContain(`${owner}\n${total}\n`);
      expect(readFileSync(join(warned.artifacts, 'junit.xml'), 'utf8')).toContain(
        `drift: ${endpoint}: response.total was number, now string`,
      );
      // the baseline is read, not written, without the flag
      expect(readFileSync(baseline, 'utf8')).toBe(text);
    },
    2 * LONG_MS,
  );
});
