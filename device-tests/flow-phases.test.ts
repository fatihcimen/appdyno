import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunRecord } from '@appdyno/flows';
import { describe, expect, it } from 'vitest';

/**
 * What a flow's own checks and a project's phases do on the fixture, as `appdyno test` runs them by the built command
 * line: the clipboard and an audit as steps, the project's cleanup after each attempt, `--no-setup`, and `fresh clear`.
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
      const kept = (file: string) => join(artifacts, serial.replace(/[^\w.-]/g, '_'), file);
      const run = () => JSON.parse(readFileSync(join(artifacts, 'run.json'), 'utf8')) as RunRecord;
      return { ...r, kept, run };
    };
    /** What a person does by hand before a run, as a flow of its own outside the project. */
    const byHand = (name: string, ...lines: string[]) => {
      const file = join(home, `${name}.flow`);
      writeFileSync(file, `app ${APP}\n${lines.join('\n')}\n`);
      return appdyno('run-flow', '--action', 'run', '--device', serial, '--file', file);
    };
    const appState = async () =>
      (await appdyno('manage-app', '--device', serial, '--action', 'state', '--app', APP)).out;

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

    it(
      "runs the project's cleanup after each attempt, and with --no-setup none of setup, teardown, fresh or cleanup",
      async () => {
        const marks = join(home, 'cleanup.txt');
        const said = `require('fs').appendFileSync(${JSON.stringify(marks)}, [process.env.APPDYNO_ATTEMPT, process.env.APPDYNO_OUTCOME, process.env.WHO].join(' ') + '\\n')`;
        const dir = project(
          'phases',
          {
            prepare: { seed: [process.execPath, '-e', "console.log('WHO=Deniz')"] },
            cleanup: [process.execPath, '-e', said],
            fresh: 'stop',
          },
          {
            '_setup.flow': [
              `app ${APP}`,
              'param WHO',
              'launch',
              'prepare seed gives=WHO',
              'open_link "appdyno-fixture://open/form"',
            ],
            '_teardown.flow': ['screenshot after'],
            'a-form.flow': ['param WHO', 'type "${WHO}" id=name_input replace', 'tap id=submit'],
            'b-fails.flow': ['assert text="No such thing" timeoutMs=500'],
          },
        );
        const r = await test('phases', dir, '--retries', '1');
        expect(r.code).toBe(1);
        expect(r.out).toContain('ok   a-form.flow');
        expect(r.out).toContain('FAIL b-fails.flow');
        // in the order the files ran: each attempt's outcome, and the value its prepare step printed
        expect(readFileSync(marks, 'utf8')).toBe(
          '1 passed Deniz\n1 failed Deniz\n2 failed Deniz\n',
        );
        expect(existsSync(join(r.kept('a-form.flow'), 'after.png'))).toBe(true);

        // the app as a person left it, on the list: the file's own step finds no form there
        expect((await byHand('to-list', 'open_link "appdyno-fixture://open/list"')).code).toBe(0);
        const before = await appState();
        expect(before).toContain('foreground');
        const alone = await test(
          'alone',
          join(dir, 'a-form.flow'),
          '--no-setup',
          '--param',
          'WHO=Ece',
        );
        expect(alone.code).toBe(1);
        expect(alone.out).not.toContain('fresh stop');
        expect(alone.out).toMatch(/FAIL a-form\.flow: line 2, step 1: .*name_input/);
        expect(readFileSync(marks, 'utf8').split('\n')).toHaveLength(4);
        expect(existsSync(join(alone.kept('a-form.flow'), 'after.png'))).toBe(false);
        const [one] = alone.run().cases;
        expect(one?.rerun).toContain('--no-setup');
        // nothing stopped the app: it is where the person left it
        expect(await appState()).toBe(before);
      },
      LONG_MS,
    );

    /** A value the fixture keeps in its own data, which only a clear of its data takes away. */
    const kept = {
      put: () =>
        platform === 'android'
          ? execFileSync('adb', [
              '-s',
              serial,
              'shell',
              `run-as ${APP} sh -c 'mkdir -p files && echo 1 > files/kept'`,
            ])
          : byHand('kept', 'open_link "appdyno-fixture://cost/kept/1"'),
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
        expect(kept.there()).toBe(true);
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
