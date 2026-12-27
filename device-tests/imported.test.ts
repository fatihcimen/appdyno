import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { grantAsInstalled } from './helpers.js';
import { Devicectl } from './workspace.js';

/**
 * A folder of another tool's YAML tests, imported and run on a device by the built command line, as a person moves
 * their own: one suite for both platforms. What no unit test proves is that the steps an import writes find, type,
 * clear and wait on a real screen as the YAML meant.
 */
const APP = 'dev.appdyno.fixture';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const LONG_MS = 300_000;
/** Longer than a step of a flow waits for its element, and than a tool call's own wait. */
const LATE_MS = 17_000;

/** The files as their owner has them: a test that starts from no data, one that a slow screen holds up, and a part. */
const YAML: Record<string, string> = {
  'sign-in.yaml': `appId: ${APP}
name: Sign in
env:
  NAME: Ada
---
- launchApp:
    clearState: true
- runFlow: parts/open-form.yaml
- tapOn:
    id: name_input
- inputText: \${NAME}xy
- eraseText: 2
- tapOn:
    id: submit
- assertVisible: "Sent: Ada"
- assertNotVisible: "Sent: Adax"
- assertVisible:
    id: result
    text: "Sent: \${NAME}"
`,
  'slow.yaml': `appId: ${APP}
name: A slow screen
---
- launchApp:
    arguments:
      link: appdyno-fixture://open/delayed?ms=${LATE_MS}
      cost_delayed: ${LATE_MS}
- runFlow:
    when:
      platform: iOS
    commands:
      - openLink: appdyno-fixture://open/delayed
- runFlow:
    when:
      platform: Android
    commands:
      - tapOn: Load
- assertNotVisible:
    id: loaded
- extendedWaitUntil:
    visible:
      id: loaded
    timeout: 40000
- openLink: appdyno-fixture://open/list
- scrollUntilVisible:
    element: "Product 25"
    direction: DOWN
- assertVisible: "Product 25"
`,
  'parts/open-form.yaml': `appId: ${APP}
---
- tapOn: Form
- assertVisible: "Enter your details"
`,
};

const dir = mkdtempSync(join(tmpdir(), 'appdyno-imported-'));
const env = { ...process.env, APPDYNO_STATE_DIR: join(dir, 'state') };

/** The built command line; its exit code is the answer, not a throw. */
const cli = (...args: string[]) =>
  new Promise<{ code: number; said: string }>((resolve) => {
    execFile(
      process.execPath,
      [CLI, ...args],
      { env, timeout: LONG_MS, maxBuffer: 1 << 24 },
      (e, out, err) =>
        resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, said: `${out}\n${err}` }),
    );
  });

const iphoneFixture = process.env.APPDYNO_IPHONE_FIXTURE_APP ?? '';
const targets = [
  { platform: 'android', serial: process.env.APPDYNO_ANDROID_SERIAL ?? '' },
  { platform: 'ios', serial: process.env.APPDYNO_IOS_UDID ?? '' },
  { platform: 'iphone', serial: iphoneFixture && (process.env.APPDYNO_IPHONE_UDID ?? '') },
];

for (const { platform, serial } of targets)
  describe.skipIf(!serial)(`an imported suite on ${platform}`, () => {
    const yaml = join(dir, platform, 'yaml');
    const flows = join(dir, platform, 'flows');

    beforeAll(async () => {
      if (platform === 'iphone') await new Devicectl(serial).install(iphoneFixture);
      for (const [name, text] of Object.entries(YAML)) {
        mkdirSync(dirname(join(yaml, name)), { recursive: true });
        writeFileSync(join(yaml, name), text);
      }
      const r = await cli('run-flow', 'import', yaml, '--to', flows);
      expect(r.code, r.said).toBe(0);
      expect(r.said).toContain('0 with no step');
      // Android's clear takes back what the install granted: given again, for the suites that follow
      return () => {
        if (platform === 'android') grantAsInstalled(serial);
      };
    }, LONG_MS);
    const test = (path: string) =>
      cli('test', path, '--device', serial, '--artifacts', join(dir, platform, 'artifacts'));

    it(
      'runs whole, from no data and past a wait longer than any step has of its own',
      async () => {
        expect(existsSync(join(flows, 'parts/_open-form.flow'))).toBe(true);
        const r = await test(flows);
        expect(r.code, r.said).toBe(0);
        expect(r.said).toMatch(/\b2 passed\b/);
      },
      LONG_MS,
    );

    it(
      'written back as YAML and imported again is the same flow, and passes again',
      async () => {
        const again = join(dir, platform, 'again');
        const back = join(again, 'sign-in.yaml');
        mkdirSync(again, { recursive: true });
        const out = await cli('run-flow', 'export', join(flows, 'sign-in.flow'), '--to', back);
        expect(out.code, out.said).toBe(0);
        const r = await cli('run-flow', 'import', back, '--to', again);
        expect(r.code, r.said).toBe(0);
        const lines = (file: string) =>
          readFileSync(file, 'utf8')
            .split('\n')
            .filter((l) => l.trim() && !/^(#|app )/.test(l.trim()));
        // the part it runs is written out in its place
        const whole = lines(join(flows, 'sign-in.flow')).flatMap((l) =>
          l.startsWith('run ') ? lines(join(flows, 'parts/_open-form.flow')) : [l],
        );
        expect(lines(join(again, 'sign-in.flow'))).toEqual(whole);
        const ran = await test(join(again, 'sign-in.flow'));
        expect(ran.code, ran.said).toBe(0);
      },
      LONG_MS,
    );
  });
