import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hostCan } from '../src/host.js';
import { VIEWER_TEST_FILES } from '../src/index.js';
import { compiled, run, VIEWER } from './viewer-helpers.js';

const built = compiled();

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
    const { stdout, ended } = await run(
      built.testBinary,
      ['--selftest', join(VIEWER, 'fixtures')],
      {
        timeout: 300_000,
      },
    ).then(
      ({ stdout }) => ({ stdout, ended: '' }),
      (failed: unknown) => {
        // what execFile rejects with: the error, with what the binary said
        const e = failed as { stdout: string; stderr: string; code?: number; signal?: string };
        // past its verdict the lines say which check failed: what stderr held last was AppKit's, and read as the cause
        const verdict = e.stdout.includes('"selftest":"done"');
        return {
          stdout: e.stdout,
          ended: verdict
            ? ''
            : `it ended by ${e.signal ?? `exit ${String(e.code)}`}: ${e.stderr.slice(-1_000)}`,
        };
      },
    );
    const lines = stdout
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    // where the time went, each check since the line before it: a hosted Mac takes most of the limit
    const slowest = lines
      .map((l, i) => ({
        check: String(l.check ?? l.selftest),
        ms: Number(l.ms ?? 0) - Number(lines[i - 1]?.ms ?? 0),
      }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5)
      .map((c) => `${c.check}: ${String(c.ms)} ms`)
      .join('; ');
    await annotate(`slowest: ${slowest}`, 'notice');
    const why =
      ended && `${ended}; the last done: ${String(lines.at(-1)?.check)}; slowest: ${slowest}`;
    expect(
      lines.filter((l) => l.ok === false),
      why,
    ).toEqual([]);
    expect(lines.at(-1), why).toMatchObject({ selftest: 'done', failed: 0 });
    // what this Mac cannot run is said by name, with why: a check not run never reads as one passed
    for (const l of lines.filter((l) => l.skipped))
      await annotate(`not run here: ${String(l.check)}: ${String(l.skipped)}`, 'notice');
    const named = lines.map((l) => String(l.check));
    expect(named).toContain('nal: random bytes stay in bounds');
    expect(named).toContain('pixels: a size past the file is refused, unread');
    expect(named).toContain('stream: a frame over the limit ends it');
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
      'certificate: Trust sends the one shown, by its SHA-256, and waits for the device',
    );
    expect(named).toContain(
      'waterfall: a handshake measured within its connection stands at its end, and the wait follows the connection',
    );
    expect(named).toContain(
      'tree: words leave the values that hold them and those above them, opened, and say how many',
    );
    expect(named).toContain(
      'picture: one a capture kept stands in the well in place of the text, named by what its bytes are and its size',
    );
    expect(named).toContain(
      'har: its requests stand in the list, its row named by the file with Close, and nothing of a capture offered',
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
      'hub: Tools: no word of its own cut, in English and Turkish, small and large',
    );
    expect(named).toContain(
      'window: pane Device: each control has words for a person who hears the window',
    );
    expect(named).toContain(
      'sheet: stop a capture: no word of its own cut, in English and Turkish, small and large',
    );
  }, 320_000);
});
