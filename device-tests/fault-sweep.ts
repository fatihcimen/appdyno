import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeName } from '@appdyno/core';
import type { RunRecord } from '@appdyno/flows';
import { expect } from 'vitest';

const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
/** A sweep of the seeded screen: its clean go and eight more, a crash's report among them. */
export const SWEEP_MS = 900_000;
const TYPE = 'application/json; charset=utf-8';

/**
 * The fixture's seeded screen (`appdyno-fixture://open/faults`, by its link alone) swept by the built command line on
 * `device`, its server on this Mac reached at `host`: the file passes clean, then each of its two endpoints goes with
 * each of the four faults. The list's failure is said on the screen, so its four are handled; the promo's ends the app,
 * so its four are crashes, a JUnit failure each, and the run fails. The cut body went with the clean answer's own
 * Content-Type, and its rule's file says so. Says what the run took.
 */
export async function sweepSeeded(device: string, host: string) {
  const asked: string[] = [];
  const web = createServer((req, res) => {
    asked.push(req.url ?? '');
    res.setHeader('Content-Type', TYPE);
    res.end(
      req.url === '/promo' ? '{"promo":"10% off"}' : JSON.stringify({ items: ['tea', 'cake'] }),
    );
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  const port = (web.address() as AddressInfo).port;
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-faults-')));
  try {
    mkdirSync(join(project, 'sweep'));
    writeFileSync(
      join(project, 'sweep', 'seeded.flow'),
      [
        'app dev.appdyno.fixture',
        'launch',
        'open_link "appdyno-fixture://open/faults"',
        `type "http://${host}:${port}" id=faults_base replace`,
        'tap id=faults_load',
        'assert id=faults_list check=text equals="Items: tea, cake" timeoutMs=8000',
        'assert id=faults_promo check=text equals="Promo: 10% off" timeoutMs=8000',
        '',
      ].join('\n'),
    );
    const artifacts = join(project, 'run');
    const t0 = Date.now();
    const r = await new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        process.execPath,
        [CLI, 'test', 'sweep', '--device', device, '--artifacts', artifacts, '--faults'],
        {
          env: { ...process.env, APPDYNO_STATE_DIR: join(project, 'state') },
          cwd: project,
          timeout: SWEEP_MS,
          maxBuffer: 1 << 24,
        },
        (e, out, err) =>
          resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: `${out}${err}` }),
      );
    });
    const took = Math.round((Date.now() - t0) / 1000);
    process.stderr.write(
      `--- fault sweep on ${device}, exit ${r.code}, ${took} s\n${r.out}\n---\n`,
    );
    // what the goes take, said before the first and after it, against what they took: the host's load moves it, so the
    // log keeps it and nothing asserts it
    expect(r.out).toMatch(
      /^sweeping 1 file: 2 endpoints × 4 faults, 8 more goes, at least \S+ at the clean go's pace$/m,
    );
    expect(r.out).toMatch(/^ {2}about \S+ more for the 7 goes left, at the first go's pace$/m);
    expect(r.out).toMatch(/^swept 8 goes in \S+$/m);
    const record = JSON.parse(readFileSync(join(artifacts, 'run.json'), 'utf8')) as RunRecord;
    const [clean, ...goes] = record.cases;
    expect(clean?.outcome).toBe('passed');
    const at = `GET ${host}:${port}`;
    expect(goes.map((c) => [c.fault?.endpoint, c.fault?.kind, c.fault?.outcome])).toEqual(
      [`${at}/list`, `${at}/promo`].flatMap((e) =>
        ['500', 'offline', 'timeout', 'cut-json'].map((k) => [
          e,
          k,
          e.endsWith('list') ? 'handled' : 'crash',
        ]),
      ),
    );
    for (const c of goes.slice(0, 4))
      expect(c.fault?.shows).toContain("Couldn't load the list. Try again");
    expect(r.code).toBe(1);
    const junit = readFileSync(join(artifacts, 'junit.xml'), 'utf8').split('<testcase').slice(1);
    expect(junit).toHaveLength(9);
    expect(
      junit.filter((c) => c.includes('<failure')).map((c) => /name="([^"]+)"/.exec(c)?.[1]),
    ).toEqual(['500', 'offline', 'timeout', 'cut-json'].map((k) => `seeded.flow@${k} ${at}/promo`));
    expect(r.out).toContain('faults: 8 goes on 1 file, 4 broken');
    const cut = goes[3];
    const rules = readFileSync(
      join(artifacts, safeName(cut?.device ?? ''), safeName(cut?.label ?? ''), 'fault.rules'),
      'utf8',
    );
    process.stderr.write(`--- the cut body's rule\n${rules}---\n`);
    expect(rules).toContain(`answered 200, Content-Type: ${TYPE}, with a cut JSON body`);
    expect(cut?.fault?.rule).toContain(`type="${TYPE}"`);
    // the clean go asked both; a fault on one answered it in the server's place, and the other was asked
    expect(asked.filter((u) => u === '/list')).toHaveLength(5);
    expect(asked.filter((u) => u === '/promo')).toHaveLength(5);
  } finally {
    web.closeAllConnections();
    web.close();
  }
}
