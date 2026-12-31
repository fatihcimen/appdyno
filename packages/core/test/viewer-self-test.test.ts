import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, userInfo } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hostCan } from '../src/host.js';
import { VIEWER_TEST_FILES } from '../src/index.js';
import { compiled, VIEWER } from './viewer-helpers.js';

const built = compiled();

/**
 * A hang is a self test that says nothing: its longest silence is the sweep's, 42 s on a quiet Mac, before the lines of
 * all its surfaces. Its whole time is no hang: it took 227 s on a quiet Mac and 279 s on a hosted one, and grows with
 * its checks, so that a limit on it alone ended a run that was going on. 1.6's sweep of every surface, in two languages
 * at each width, took it near 9 minutes here and past 10 on a hosted Mac, where 600 s ended one still saying its lines.
 */
const SILENT_MS = 120_000;
const WHOLE_MS = 1_800_000;

/**
 * The self test's parts (`SelfTestParts.h`), each a process of its own beside the others: 8 and a half minutes one after
 * another here, near 3 at once. A Mac of few cores, as GitHub's, runs all in one process: side by side its parts would
 * wait on one another, and what they time would be the wait.
 */
const PARTS = availableParallelism() >= 8 ? ['1', '2', '3'] : [''];

const REFUSED_ANSWER =
  "clicks: a click's answer says it was refused, and why, where macOS posts no click of this process, and only there";

/** The self tests started here, each with preferences of its own. */
let runs = 0;

/**
 * Takes a run's preferences away, and those of its groups beside them (`MVTestDomain`). By name, as a person's are: by
 * a path macOS reads one file as this user's and as every user's, and what is taken away comes back from the second.
 */
function forget(domain: string): void {
  const folder = join(userInfo().homedir, 'Library/Preferences');
  for (const file of readdirSync(folder).filter((f) => f.startsWith(`${domain}.`))) {
    // the word to macOS first, which keeps the domain in its memory; it leaves an empty file
    spawnSync('/usr/bin/defaults', ['delete', file.replace(/\.plist$/, '')]);
    rmSync(join(folder, file), { force: true });
  }
}

/** What the self test said, and how it ended where no verdict came: by its silence, its time, a signal or an exit. */
function selfTest(
  binary: string,
  args: string[],
  env: Record<string, string> = {},
): Promise<{ stdout: string; ended: string }> {
  // its own preferences, deleted as it ends: macOS keeps a domain by the app's id, so two runs at once read and took away
  // each other's, and a run kept what it chose for the next
  const domain = `dev.appdyno.selftest.${String(process.pid)}.${String((runs += 1))}`;
  return new Promise((resolve) => {
    const child = spawn(binary, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, APPDYNO_DEFAULTS: domain, ...env },
    });
    let stdout = '';
    let stderr = '';
    let cut = '';
    const end = (why: string) => {
      cut = why;
      child.kill('SIGTERM');
    };
    const silent = setTimeout(() => end(`no line for ${String(SILENT_MS / 1000)} s`), SILENT_MS);
    const whole = setTimeout(() => end(`past ${String(WHOLE_MS / 1000)} s`), WHOLE_MS);
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      stdout += d;
      silent.refresh();
    });
    child.stderr.setEncoding('utf8').on('data', (d: string) => {
      stderr = (stderr + d).slice(-1_000);
    });
    child.on('close', (code, signal) => {
      clearTimeout(silent);
      clearTimeout(whole);
      forget(domain);
      // past its verdict the lines say which check failed: what stderr held last was AppKit's, and read as the cause
      const verdict = stdout.includes('"selftest":"done"');
      // a line cut as it ended is no line
      const lines = stdout.slice(0, stdout.lastIndexOf('\n') + 1);
      resolve({
        stdout: lines,
        ended:
          code === 0 || verdict
            ? ''
            : `it ended by ${cut || signal || `exit ${String(code)}`}: ${stderr}`,
      });
    });
  });
}

// the viewer is compiled for the Mac, with its compilers and frameworks
describe.runIf(hostCan('window'))('the viewer, compiled by its first-use path', () => {
  it('has no test in what a person runs, and nothing of it in what is published', () => {
    expect(readFileSync(built.binary).includes('--selftest')).toBe(false);
    expect(readFileSync(built.binary).includes('--encode')).toBe(false);
    // what a test run times is in the test build alone
    expect(readFileSync(built.binary).includes('APPDYNO_VIEWER_PROBE')).toBe(false);
    expect(readFileSync(built.testBinary).includes('APPDYNO_VIEWER_PROBE')).toBe(true);
    expect(readFileSync(built.testBinary).includes('--selftest')).toBe(true);
    expect(readdirSync(VIEWER).filter((f) => VIEWER_TEST_FILES.test(f)).length).toBeGreaterThan(5);
  });

  it('passes its self test: real frames, bad input, the sums a window rests on', async ({
    annotate,
  }) => {
    // a failed check exits 1, and it is the lines that say which; one that ends them early is a crash, which says how
    const parts = await Promise.all(
      PARTS.map(async (part) => {
        const { stdout, ended } = await selfTest(
          built.testBinary,
          ['--selftest', join(VIEWER, 'fixtures')],
          part ? { APPDYNO_SELFTEST_PART: part } : {},
        );
        const lines = stdout
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l) as Record<string, unknown>);
        // where the time went, each check since the line before it: a hosted Mac takes most of the limit
        // a check's line, not one of the viewer's own messages, which an `ms` of their own may be in
        const timed = lines.filter((l) => 'check' in l && typeof l.ms === 'number');
        const took = timed.map((l, i) => ({
          check: String(l.check),
          ms: Number(l.ms) - Number(timed[i - 1]?.ms ?? 0),
        }));
        const why = ended && `${ended}; the last done: ${String(lines.at(-1)?.check)}`;
        return { lines, took, why };
      }),
    );
    const lines = parts.flatMap((p) => p.lines);
    const slowest = parts
      .flatMap((p) => p.took)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5)
      .map((c) => `${c.check}: ${String(c.ms)} ms`)
      .join('; ');
    await annotate(`slowest: ${slowest}`, 'notice');
    const why = parts.flatMap((p) => (p.why ? [`${p.why}; slowest: ${slowest}`] : [])).join('\n');
    expect(
      lines.filter((l) => l.ok === false),
      why,
    ).toEqual([]);
    const verdicts = parts.map((p) => p.lines.at(-1));
    for (const verdict of verdicts)
      expect(verdict, why).toMatchObject({ selftest: 'done', failed: 0 });
    // every group ran, and in one part alone
    const ran = verdicts.reduce((sum, v) => sum + Number(v?.ran), 0);
    expect(verdicts.map((v) => v?.groups)).toEqual(PARTS.map(() => ran));
    expect(ran).toBeGreaterThan(50);
    // what this Mac cannot run is said by name, with why: a check not run never reads as one passed
    for (const l of lines.filter((l) => l.skipped))
      await annotate(`not run here: ${String(l.check)}: ${String(l.skipped)}`, 'notice');
    const named = lines.map((l) => String(l.check));
    expect(named).toContain('nal: random bytes stay in bounds');
    expect(named).toContain(
      "list: a person who asks for more than colour gets each dot's own mark as the setting changes, its row unchanged",
    );
    expect(named).toContain(REFUSED_ANSWER);
    expect(named).toContain('pixels: a size past the file is refused, unread');
    expect(named).toContain('stream: a frame over the limit ends it');
    // lists timed in a process that made and freed many views before, against a new one's: the figures said each run
    expect(named).toContain(
      'aged: a list shows in an aged process within a third of its time in a new one',
    );
    expect(named).toContain('pasteboard: a viewer kept behind copies to a board of its own');
    expect(named).toContain('flow: once saved, a name goes to the file the pane shows');
    expect(named).toContain('steps: a state told ticks a step, and the next is now');
    expect(named).toContain('run page: WebKit shows the page from a folder whose name has a space');
    expect(named).toContain(
      "lanes: the run's page opens at its end, failed or not, on the run page",
    );
    expect(named).toContain(
      'messages: each says when, which way, what and how long, then its text',
    );
    expect(named).toContain(
      'certificate: the one read is trusted at once, by its SHA-256, and the row waits for the device',
    );
    expect(named).toContain(
      'waterfall: a handshake measured within its connection stands at its end, and the wait follows the connection',
    );
    expect(named).toContain(
      'find: in the tree each place is counted and gone to in turn, round to the first, what it is in opened',
    );
    expect(named).toContain(
      'picture: one a capture kept stands in place of the text, named by what its bytes are and its size',
    );
    expect(named).toContain(
      'har: its requests stand in the list, it is named by the file with Close HAR, and nothing of a capture offered',
    );
    expect(named).toContain(
      'views: a click again at the same place chooses the view behind, each in turn',
    );
    // a package dropped, as a drag gives it, on a pasteboard of the test's own
    for (const check of [
      'a package dropped on the device goes to the op by the Apps pane, which opens, and a text file is no drop',
      'one at a time, its progress, then what came of it, and the apps listed again',
      'dropped on the pane, fresh as its box says, and a refusal said in Turkish with what to build',
      'the builds found, those for this device first, by name, kind and age in Turkish, asked again as the menu opens',
      'a drop on a window of its own opens its Inspector on the Apps pane, in sight',
    ])
      expect(named).toContain(`install: ${check}`);
    // each surface swept in both languages, small and large
    expect(named).toContain(
      'hub: Tests, its page slower: no word of its own cut, in English and Turkish, small and large',
    );
    expect(named).toContain(
      'window: pane Device: each control has words for a person who hears the window',
    );
    expect(named).toContain(
      'network: a capture stopped, with what is kept: no word of its own cut, in English and Turkish, small and large',
    );
    // the states a device's window shows besides a live picture, swept as the rest
    expect(named).toContain(
      "state: an agent's window before a click: no word of its own cut, in English and Turkish, small and large",
    );
    // the menus' keys against the Mac's own
    expect(named).toContain(
      'keys: each standard key keeps its standard meaning, but for the exceptions named and those known before 1.6',
    );
  }, 1_820_000); // WHOLE_MS and 20 s for the test to say why

  it('says where this Mac gives it no leave to click, skips what clicks with why, and ends in words', async () => {
    // as a sweep started by launchd met, under a tool with no Accessibility: every click came to nothing, and the
    // steps of a goal never opened ended the run on an index past their end
    const { stdout, ended } = await selfTest(
      built.testBinary,
      ['--selftest', join(VIEWER, 'fixtures')],
      { APPDYNO_VIEWER_NO_CLICKS: '1' },
    );
    const lines = stdout
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(ended).toBe('');
    expect(lines.filter((l) => l.ok === false)).toEqual([]);
    expect(lines.at(-1)).toMatchObject({ selftest: 'done', failed: 0 });
    const skipped = (check: string) => lines.find((l) => l.check === check)?.skipped;
    // what only a click does: a goal's steps stand behind Tests, which keeps its device, and read without one
    for (const check of [
      'clicks: every button of a bar does what its name says',
      'goals: a slowdown begins on the device chosen, measured as chosen',
      'steps: the goal just opened stands its device up, with its steps beside it',
    ])
      expect(skipped(check), check).toMatch(/post no events .*Accessibility/);
    expect(
      lines.find((l) => l.check === 'steps: what came of a step stands under it'),
    ).toMatchObject({ ok: true });
    // what a suite reads of a click: a refused one says so, where a suite waited out its time for what it would have done
    expect(lines.find((l) => l.check === REFUSED_ANSWER)).toMatchObject({ ok: true });
  }, 120_000);
});
