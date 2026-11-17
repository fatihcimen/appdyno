import { join } from 'node:path';
import { runTests } from 'appdyno';
import { expect, test } from 'vitest';
import { serial } from './fixtures.js';

test('the flows pass', async () => {
  const run = await runTests({
    files: [join(import.meta.dirname, 'flows')],
    devices: [serial()],
    artifacts: join(import.meta.dirname, 'appdyno-artifacts'),
  });
  // each that did not pass, with the command that runs it alone
  const failed = run.cases.filter((c) => c.outcome !== 'passed');
  expect(failed.map((c) => `${c.label}: ${c.rerun}`)).toEqual([]);
  expect(run.verdict).toBe('PASS');
});
