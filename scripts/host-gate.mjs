// A command with this Mac to itself, under appdyno's own host gate, as every measure of appdyno's takes it: one measure
// at a time across appdyno's processes here, and none while another runs flow files unmeasured. scripts/ci.sh runs its
// measuring suites so, as they drive a device with no measure of appdyno's around them.
//
//   node scripts/host-gate.mjs <command> [args]...
//
// Exits as the command does, or 3 when the host stayed busy past the wait, having run nothing, with the line that says
// so: `inconclusive: host busy`.
import { spawn } from 'node:child_process';
import { HostBusy, MEASURE_PID, measureAlone } from '@appdyno/core';

/** As long as appdyno's command line waits for the host. */
const WAIT_MS = 300_000;

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('usage: node scripts/host-gate.mjs <command> [args]...');
  process.exit(2);
}
const say = (/** @type {string} */ line) => console.error(line);
try {
  process.exitCode = await measureAlone(
    'scripts/ci.sh',
    WAIT_MS,
    say,
    () =>
      /** @type {Promise<number>} */ (
        new Promise((resolve, reject) => {
          // the command's own measures are this one's: a suite's measure under the gate waited for the gate to end
          spawn(command, args, {
            stdio: 'inherit',
            env: { ...process.env, [MEASURE_PID]: String(process.pid) },
          })
            .on('error', reject)
            .on('close', (code) => resolve(code ?? 1));
        })
      ),
  );
} catch (e) {
  if (!(e instanceof HostBusy)) throw e;
  say(e.message);
  process.exitCode = 3;
}
