import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RunRecord } from '@appdyno/ops';
import { CLOUD_KEYS, FakeCloud } from '@appdyno/testing/fake-cloud.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { childFile } from './child-file.js';
import { buildFile, CLOUD_ENV, GALAXY, IPHONE, PIXEL } from './fake-services.js';

let child: string;
beforeAll(async () => {
  child = await childFile(
    'test/cloud.child.ts',
    join(mkdtempSync(join(tmpdir(), 'appdyno-cloud-run-')), 'cloud.mjs'),
  );
});

describe('appdyno test on phones of a device service', () => {
  let fake: FakeCloud;
  let dir: string;
  const apk = buildFile('shop.apk');
  const ipa = buildFile('shop.ipa');

  beforeEach(async () => {
    fake = await FakeCloud.start();
    dir = mkdtempSync(join(tmpdir(), 'appdyno-cloud-run-'));
    mkdirSync(join(dir, 'flows'));
    flow('sign-in.flow', 'tap text="Sign in"\nassert text="Welcome" timeoutMs=300');
  });
  afterEach(() => fake.stop());

  const flow = (name: string, text: string) =>
    writeFileSync(join(dir, 'flows', name), `app com.example.shop\n${text}\n`);
  /** The command as a person or a job runs it: its process, all it said, and its exit. */
  const start = (...words: string[]) => {
    const p = spawn(
      process.execPath,
      [child, 'test', 'flows', '--artifacts', 'artifacts', ...words],
      {
        cwd: dir,
        env: {
          ...process.env,
          ...CLOUD_ENV,
          APPDYNO_STATE_DIR: join(dir, 'state'),
          FAKE_CLOUD_URL: fake.url,
          GITHUB_ACTIONS: '',
        },
      },
    );
    let said = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d: Buffer) => (said += d.toString()));
    const ended = new Promise<{ code: number | null; said: string }>((r) =>
      p.once('close', (code) => r({ code, said })),
    );
    return { p, ended };
  };
  const left = (file: string) => readFileSync(join(dir, 'artifacts', file), 'utf8');
  const record = () => RunRecord.parse(JSON.parse(left('run.json')));

  it('runs the flows on several, installs the build named, and leaves the same report with each session', async () => {
    const { code, said } = await start(
      ...['--device', PIXEL, '--device', IPHONE, '--install', apk, '--install', ipa],
    ).ended;
    expect({ code, said }).toMatchObject({ code: 0 });
    expect(said).toContain('2 passed, 0 flaky, 0 failed');
    // what is sent and to whom is said before it goes, and that it costs money
    expect(said).toMatch(
      /installing .*shop\.apk.* sent to BrowserStack.* billed by the minute[^]*sent shop\.apk/,
    );
    expect(fake.uploads.map((u) => u.file)).toEqual(['shop.apk', 'shop.ipa']);

    const page = 'https://app-automate.browserstack.com/builds/b1/sessions/s1';
    expect(record().devices).toMatchObject([
      { serial: PIXEL, virtual: false, session: { service: 'BrowserStack', id: 's1', page } },
      { serial: IPHONE, platform: 'ios', session: { service: 'TestMu', id: 's2' } },
    ]);
    expect(left('junit.xml')).toContain(`<property name="appdyno.session" value="${page}"/>`);
    expect(left('index.html')).toContain(`<a href="${page}">`);
    expect(left('pr.md')).toContain(page);
    expect(record().cases[0]?.rerun).toContain(`--device '${PIXEL}' --install`);

    expect(fake.open).toEqual([]);
    expect([...fake.sessions.values()].map((s) => [s.ended, s.verdicts[0]?.status])).toEqual([
      ['deleted', 'passed'],
      ['deleted', 'passed'],
    ]);
  });

  it('fails the run with exit 1 where a flow fails, tells the service so, and gives the device back', async () => {
    fake.trouble.stuck = true;
    const { code } = await start('--device', PIXEL, '--install', apk).ended;
    expect(code).toBe(1);
    const failed = record().cases[0]?.attempts[0];
    expect(failed?.failure?.message).toContain('Welcome');
    // the service pictures a phone as PNG alone, which a report else has only where it painted over a secret
    expect(failed?.evidence.shot).toMatch(/screen\.plain\.png$/);
    expect(record().contents).toMatchObject({ shots: 1, painted: 0 });
    const [session] = fake.sessions.values();
    expect(session).toMatchObject({ ended: 'deleted', verdicts: [{ status: 'failed' }] });
    expect(session?.verdicts[0]?.reason).toContain('sign-in.flow');
  });

  it('runs lanes there, each on a phone of its own, whatever room this Mac has', async () => {
    flow('again.flow', 'assert text="Sign in"');
    const { code, said } = await start(
      ...['--parallel', '--each-device', '--device', PIXEL, '--device', GALAXY, '--install', apk],
    ).ended;
    expect({ code, said }).toMatchObject({ code: 0 });
    expect(record().cases).toHaveLength(4);
    expect(
      record()
        .devices.map((d) => d.session?.id)
        .sort(),
    ).toEqual(['s1', 's2']);
    expect([...fake.sessions.values()].map((s) => s.ended)).toEqual(['deleted', 'deleted']);
  });

  it('fails the files of a device whose build does not go on it, and runs the others', async () => {
    const { code, said } = await start(...['--device', PIXEL, '--device', IPHONE, '--install', apk])
      .ended;
    expect(code).toBe(1);
    expect(said).toContain('1 passed, 0 flaky, 0 failed, 1 not run');
    const [, second] = record().cases;
    expect(second?.attempts[0]?.failure?.detail).toMatch(/no build for ios[^]*add --install/);
    expect(fake.sessions.size).toBe(1);
  });

  it('says how to put the app there where no build is named, and costs nothing', async () => {
    const { code } = await start('--device', PIXEL).ended;
    expect(code).toBe(1);
    expect(JSON.stringify(record().cases[0]?.attempts)).toContain('add --install with one');
    expect(fake.sessions.size).toBe(0);
  });

  it.each(['--measure', '--record-network', '--replay-network', '--faults'])(
    'sends no build and starts no session for %s, which no phone there does',
    async (flag) => {
      const { code } = await start(flag, '--device', PIXEL, '--install', apk).ended;
      expect(code).toBe(1);
      expect(JSON.stringify(record().cases[0])).toMatch(
        new RegExp(`${flag}[^"]*: BrowserStack gives a phone's touches`),
      );
      expect(fake.uploads).toEqual([]);
      expect(fake.sessions.size).toBe(0);
    },
  );

  it('gives the device back at a Ctrl-C, in the middle of a file', async () => {
    flow('sign-in.flow', 'assert text="Never there" timeoutMs=15000');
    const { p, ended } = start('--device', PIXEL, '--install', apk);
    await vi.waitUntil(() => fake.requests.some((r) => r.endsWith('/source')), 20_000);
    p.kill('SIGINT');
    expect((await ended).code).toBe(130);
    expect([...fake.sessions.values()].map((s) => s.ended)).toEqual(['deleted']);
  });

  it('ends a session that was still starting at a Ctrl-C', async () => {
    fake.trouble.startMs = 1_500;
    const { p, ended } = start('--device', PIXEL, '--install', apk);
    await vi.waitUntil(() => fake.requests.some((r) => r === 'POST /wd/hub/session'), 20_000);
    p.kill('SIGINT');
    expect((await ended).code).toBe(130);
    expect([...fake.sessions.values()].map((s) => s.ended)).toEqual(['deleted']);
  });

  it("leaves a session to the service's own idle limit where the process is killed outright", async () => {
    // 300 s of the service's are 1.5 s here
    fake.second = 5;
    flow('sign-in.flow', 'assert text="Never there" timeoutMs=15000');
    const { p, ended } = start('--device', PIXEL, '--install', apk);
    await vi.waitUntil(() => fake.requests.some((r) => r.endsWith('/source')), 20_000);
    p.kill('SIGKILL');
    await ended;
    expect(fake.open).toHaveLength(1);
    await vi.waitUntil(() => fake.open.length === 0, 5_000);
    expect([...fake.sessions.values()].map((s) => s.ended)).toEqual(['idle']);
  });

  it('writes no key anywhere: not in what it says, its artifacts or its state', async () => {
    fake.trouble.start = `Invalid credentials for ${CLOUD_KEYS.user}:${CLOUD_KEYS.key}`;
    const { said } = await start('--parallel', '--force', '--device', PIXEL, '--install', apk)
      .ended;
    const files = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => readFileSync(join(f.parentPath, f.name), 'utf8'));
    expect(files.length).toBeGreaterThan(3);
    for (const text of [said, ...files]) {
      expect(text).not.toContain(CLOUD_KEYS.key);
      expect(text).not.toContain(CLOUD_KEYS.user);
    }
  });
});
