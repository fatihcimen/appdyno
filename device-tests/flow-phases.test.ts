import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * What a flow's own checks and a project's phases do on the fixture, as `appdyno test` runs them by the built command
 * line: the clipboard and an audit as steps, and `fresh clear`.
 * On the emulator APPDYNO_ANDROID_SERIAL names and the simulator APPDYNO_IOS_UDID names; never a default, nor a phone,
 * whose clipboard and data are a person's.
 */
const APP = 'dev.appdyno.fixture';
const CLI = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));
const LONG_MS = 300_000;
const CODE = 'TR33 0006 4711';

const targets = [
  ['android', process.env.APPDYNO_ANDROID_SERIAL ?? ''],
  ['ios', process.env.APPDYNO_IOS_UDID ?? ''],
] as const;

for (const [platform, serial] of targets)
  describe.skipIf(!serial)(`a flow's checks and phases on ${platform}`, () => {
    // the command line runs in a folder of projects, as a person runs it in theirs, which it may read and write in:
    // each project one of its own, by its .appdyno, and its state folder apart, where a tool reads none
    const home = mkdtempSync(join(tmpdir(), 'appdyno-phases-'));
    const env = { ...process.env, APPDYNO_STATE_DIR: join(home, 'state') };
    const appdyno = (...args: string[]) =>
      new Promise<{ code: number; out: string }>((resolve) => {
        execFile(
          process.execPath,
          [CLI, ...args],
          { env, cwd: home, timeout: LONG_MS, maxBuffer: 1 << 24 },
          (e, out, err) =>
            resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out: `${out}${err}` }),
        );
      });
    /** A project of flows, with its `.appdyno/test.json` where `config` is given. */
    const project = (name: string, config: object | undefined, files: Record<string, string[]>) => {
      const dir = join(home, name);
      mkdirSync(join(dir, '.appdyno'), { recursive: true });
      if (config) writeFileSync(join(dir, '.appdyno', 'test.json'), JSON.stringify(config));
      for (const [file, lines] of Object.entries(files))
        writeFileSync(join(dir, file), `${lines.join('\n')}\n`);
      return dir;
    };
    const test = async (name: string, ...args: string[]) => {
      const artifacts = join(home, `${name}-artifacts`);
      const r = await appdyno('test', ...args, '--device', serial, '--artifacts', artifacts);
      process.stderr.write(`--- ${platform} ${name}, exit ${r.code}\n${r.out}\n---\n`);
      return r;
    };
    /** What a person does by hand before a run, as a flow of its own outside the project. */
    const byHand = (name: string, ...lines: string[]) => {
      const file = join(home, `${name}.flow`);
      writeFileSync(file, `app ${APP}\n${lines.join('\n')}\n`);
      return appdyno('run-flow', '--action', 'run', '--device', serial, '--file', file);
    };

    it(
      'checks the clipboard and an audit as steps, each failure saying what the device held',
      async () => {
        const dir = project('checks', undefined, {
          'a-holds.flow': [
            `app ${APP}`,
            'stop',
            'launch',
            `clipboard "${CODE}"`,
            `clipboard equals="${CODE}"`,
            'clipboard contains=4711 timeoutMs=2000',
            // nothing an audit finds: on Android the home screen, on iOS the code screen
            'only ios',
            '  open_link "appdyno-fixture://open/code"',
            '  wait_for id=code_value',
            'end',
            'audit',
            'open_link "appdyno-fixture://open/a11y"',
            'wait_for id=a11y_ok',
            'audit types=contrast max=20',
          ],
          'b-clipboard.flow': [`app ${APP}`, 'clipboard equals="another" timeoutMs=500'],
          'c-audit.flow': [
            `app ${APP}`,
            'open_link "appdyno-fixture://open/a11y"',
            'wait_for id=a11y_ok',
            // a contrast read from the screen's pixels is likely, which gate=certain leaves out; Apple's is a person's
            `audit types=contrast gate=${platform === 'ios' ? 'all' : 'likely'}`,
          ],
          // with no gate every finding counts, the likely and a person's among them
          'd-audit.flow': [
            `app ${APP}`,
            'open_link "appdyno-fixture://open/a11y"',
            'wait_for id=a11y_ok',
            'audit types=contrast',
          ],
        });
        const r = await test('checks', dir);
        expect(r.code).toBe(1);
        expect(r.out).toContain('ok   a-holds.flow');
        expect(r.out).toContain(
          `FAIL b-clipboard.flow: line 2, step 1: the clipboard holds "${CODE}": it is not "another"`,
        );
        // in one line, which the verdict and JUnit keep: the count, the threshold, and what was found
        expect(r.out).toMatch(
          /FAIL c-audit\.flow: line 4, step 3: \d+ (failed certain or likely )?findings, and this step allows 0: [^\n]*1\.4\.3 [^\n]*"Faint text"/,
        );
        expect(r.out).toMatch(
          /FAIL d-audit\.flow: line 4, step 3: \d+ findings, and this step allows 0: [^\n]*1\.4\.3 [^\n]*"Faint text"/,
        );
        expect(r.out).toContain('1 passed, 0 flaky, 3 failed');
      },
      LONG_MS,
    );

    /** A value the fixture keeps in its own data, which only a clear of its data takes away. */
    const kept = {
      put: async () => {
        if (platform === 'android') {
          const put = `run-as ${APP} sh -c 'mkdir -p files && echo 1 > files/kept'`;
          execFileSync('adb', ['-s', serial, 'shell', put]);
          return;
        }
        const r = await byHand('kept', 'open_link "appdyno-fixture://cost/kept/1"');
        expect(r.code, r.out).toBe(0);
      },
      there: () => {
        if (platform === 'android')
          return execFileSync('adb', ['-s', serial, 'shell', `run-as ${APP} ls files`], {
            encoding: 'utf8',
          }).includes('kept');
        const data = execFileSync('xcrun', ['simctl', 'get_app_container', serial, APP, 'data'], {
          encoding: 'utf8',
        }).trim();
        const prefs = join(data, 'Library', 'Preferences', `${APP}.plist`);
        return existsSync(prefs) && readFileSync(prefs).includes('cost_kept');
      },
    };

    /** The fixture's runtime permissions that are granted, on Android: none to keep on iOS. */
    const permissions = {
      granted: () =>
        platform === 'android'
          ? [
              ...execFileSync('adb', ['-s', serial, 'shell', 'dumpsys', 'package', APP], {
                encoding: 'utf8',
              }).matchAll(/^\s+(android\.permission\.[A-Z_]+): granted=true, flags=/gm),
            ].map(([, name]) => String(name))
          : [],
      grant: (names: string[]) => {
        for (const name of names)
          execFileSync('adb', ['-s', serial, 'shell', 'pm', 'grant', APP, name]);
      },
    };

    it(
      "clears the app's data before each attempt where the flow says fresh clear",
      async () => {
        await kept.put();
        await appdyno('manage-app', '--device', serial, '--action', 'stop', '--app', APP);
        // iOS wrote it to the file up to 4.9 s after the app's stop (5 of 5), whatever the app's own synchronize
        await expect.poll(kept.there, { timeout: 15_000 }).toBe(true);
        const dir = project('clear', undefined, {
          'cleared.flow': [`app ${APP}`, 'fresh clear', 'launch', 'assert text="appdyno fixture"'],
        });
        // Android's clear takes back what the install granted: given again after, for the suites that follow
        const grants = permissions.granted();
        try {
          const r = await test('clear', dir);
          expect(r.code).toBe(0);
          expect(r.out.split('\n')[0]).toBe(
            `fresh clear: the data of ${APP} is cleared before the setup of each attempt at 1 file`,
          );
          expect(kept.there()).toBe(false);
        } finally {
          permissions.grant(grants);
        }
      },
      LONG_MS,
    );
  });
