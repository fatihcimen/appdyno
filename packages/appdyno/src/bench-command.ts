import { writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { HostBusy, measureAlone, must } from '@appdyno/core';
import { iosSerial } from '@appdyno/driver-apple';
import { OWN_WAIT_MS } from '@appdyno/ops';
import { parseArgs } from './args.js';
import { appdynoDriver, benchmark, table, type BenchResult } from './bench.js';
import { COMMANDS } from './usage.js';

/** `bench --serial S`: the driver's own times on one Android device, on a Mac that is quiet. */
export async function benchCommand(args: string[], err: (s: string) => void) {
  const { values } = parseArgs({ args, options: COMMANDS.bench.flags });
  const serial = values.serial;
  if (!serial) {
    err('--serial is required (never a default: other devices may be attached)');
    return 2;
  }
  if (iosSerial(serial)) {
    err(`bench drives an Android device: ${serial} is an iOS one`);
    return 2;
  }
  const maxLoad = Number(values['max-load'] ?? 4);
  if (must(loadavg()[0], "the host's load") > maxLoad) {
    err(
      `host load ${must(loadavg()[0], "the host's load").toFixed(2)} is over ${maxLoad}: run the benchmark on a quiet machine`,
    );
    return 3;
  }
  // a benchmark has this Mac to itself, as every measure does: a host kept busy is no number, as a loaded one is not
  const result = await measureAlone('appdyno bench', OWN_WAIT_MS, err, () =>
    benchmark(appdynoDriver(serial), serial, { n: Number(values.n ?? 50), log: err }),
  ).catch((e: unknown) => {
    if (!(e instanceof HostBusy)) throw e;
    err(e.message);
    return undefined;
  });
  if (!result) return 3;
  const results: BenchResult[] = [result];
  if (values.out) await writeFile(values.out, JSON.stringify(results, null, 2));
  console.log(table(results));
  for (const r of results)
    console.log(
      `\n${r.driver}: before ${JSON.stringify(r.before)}\n${r.driver}: after ${JSON.stringify(r.after)}`,
    );
  return 0;
}
