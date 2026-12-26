import { chmodSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sampleReport } from '../src/sample-run.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'appdyno-sample-test-'));
  vi.stubEnv('PATH', `${dir}${delimiter}${process.env.PATH ?? ''}`);
  vi.stubEnv('TMPDIR', dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

/** What macOS's own does: a file named with `-file`, else one of its own beside what it prints, named on stderr. */
const command = (ends = '') => {
  writeFileSync(
    join(dir, 'sample'),
    `#!/bin/sh
${ends}
file="$TMPDIR/App_1.sample.txt"
while [ $# -gt 0 ]; do [ "$1" = -file ] && file="$2" && named=1; shift; done
echo 'Call graph:' > "$file"
[ "$named" ] || cat "$file"
echo "Sample analysis of process 7 written to file $file" >&2
`,
  );
  chmodSync(join(dir, 'sample'), 0o755);
};

it("reads a process's report and leaves no file of it on this Mac", async () => {
  command();
  expect(await sampleReport(7, 1)).toBe('Call graph:\n');
  expect(readdirSync(dir)).toEqual(['sample']);
});

it('leaves none where it could not look', async () => {
  command("echo 'sample cannot examine process 7' >&2; exit 255");
  await expect(sampleReport(7, 1)).rejects.toThrow('cannot examine process 7');
  expect(readdirSync(dir)).toEqual(['sample']);
});
