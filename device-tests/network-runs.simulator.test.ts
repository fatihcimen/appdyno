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
 * A run's network from files, by the built command line, on the fixture on a simulator (APPDYNO_IOS_UDID):
 * `--record-network` writes what the server answered the file beside it; with the server gone, `--replay-network` runs
 * the file on it, each page answered as it was though the request's cache buster is new, and a request it does not
 * hold fails the file.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const LONG_MS = 300_000;

describe.skipIf(!udid)("a run's network from files, on a simulator", () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-runs-')));
  const env = { ...process.env, APPDYNO_STATE_DIR: join(project, 'state') };
  const flow = join(project, 'flows', 'pages.flow');
  /** Each request the server was asked, by its address. */
  const asked: string[] = [];
  const web = createServer((req, res) => {
    asked.push(req.url ?? '');
    const page = new URL(req.url ?? '/', 'http://here').searchParams.get('page');
    res.setHeader('Content-Type', 'text/plain');
    res.end(`page ${page ?? 'none'} from the server`);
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
  /** A run of the project's flows, its cache buster a moment of its own, as an app's is. */
  const job = async (name: string, ...args: string[]) => {
    const artifacts = join(project, name);
    const ts = String(Date.now());
    const r = await appdyno(
      'test',
      'flows',
      '--device',
      udid,
      '--artifacts',
      artifacts,
      '--param',
      `TS=${ts}`,
      ...args,
    );
    process.stderr.write(`--- ${name}, exit ${r.code}\n${r.out}\n---\n`);
    return r;
  };
  const pages = (...n: number[]) =>
    writeFileSync(
      flow,
      [
        `app ${APP}`,
        'param TS',
        'launch',
        'open_link "appdyno-fixture://open/network"',
        ...n.flatMap((p) => [
          `type "http://127.0.0.1:${port}/items?page=${p}&_=\${TS}" id=url_input replace`,
          'tap id=fetch',
          `assert id=fetch_body check=text equals="page ${p} from the server" timeoutMs=15000`,
        ]),
        '',
      ].join('\n'),
    );

  beforeAll(async () => {
    await new Promise<void>((resolve) => web.listen(0, '127.0.0.1', resolve));
    port = (web.address() as AddressInfo).port;
    await new Simctl().install(udid, SIM_FIXTURE);
    mkdirSync(join(project, 'flows'), { recursive: true });
    pages(2, 1);
  }, 240_000);
  afterAll(() => {
    if (web.listening) web.close();
  });

  it(
    'records against the server, then replays with it gone, and fails a request the recording lacks',
    async () => {
      const recorded = await job('record', '--record-network');
      expect(recorded.code).toBe(0);
      expect(recorded.out).toContain('flows/pages.har: 2 requests recorded, 2 rules on a replay');
      const har = readFileSync(join(project, 'flows', 'pages.har'), 'utf8');
      expect(har).toContain('page 2 from the server');
      expect(asked.filter((u) => u.startsWith('/items'))).toHaveLength(2);

      // the app's connections to it go too, as a server that is gone takes them
      web.closeAllConnections();
      await new Promise<void>((resolve) => web.close(() => resolve()));
      const replayed = await job('replay', '--replay-network');
      expect(replayed.code).toBe(0);
      expect(asked.filter((u) => u.startsWith('/items'))).toHaveLength(2);

      // a page the recording does not hold fails as with no network, and fails the file
      pages(2, 3);
      const lacked = await job('lacked', '--replay-network');
      expect(lacked.code).toBe(1);
      expect(readFileSync(join(project, 'lacked', 'junit.xml'), 'utf8')).toContain('<failure');
    },
    3 * LONG_MS,
  );
});
