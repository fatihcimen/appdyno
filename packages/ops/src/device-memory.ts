import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** One line of `ps -axww -o pid=,ppid=,rss=,command=`: resident memory in KB. */
type Row = { pid: number; ppid: number; kb: number; command: string };

const rowsOf = (table: string): Row[] =>
  table.split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    return m
      ? [{ pid: Number(m[1]), ppid: Number(m[2]), kb: Number(m[3]), command: m[4] ?? '' }]
      : [];
  });

/**
 * The resident memory of a device's own processes in MB, from the process table: a simulator's `launchd_sim` and every
 * process under it, an emulator's own process by its console port. Shared pages count in each process, so the figure
 * is compared only with itself. Undefined where the table has no such device.
 */
export function deviceMb(table: string, serial: string): number | undefined {
  const rows = rowsOf(table);
  const port = /^emulator-(\d+)$/.exec(serial)?.[1];
  const ported = new RegExp(`\\s-port ${port ?? ''}(\\s|$)`);
  const root = rows.find((r) =>
    port
      ? r.command.includes('qemu-system') && ported.test(r.command)
      : r.command.startsWith('launchd_sim ') && r.command.includes(`/Devices/${serial}/`),
  );
  if (!root) return undefined;
  const under = new Map<number, Row[]>();
  for (const r of rows) under.set(r.ppid, [...(under.get(r.ppid) ?? []), r]);
  let kb = 0;
  const left = [root];
  for (let r = left.pop(); r; r = left.pop()) {
    kb += r.kb;
    left.push(...(under.get(r.pid) ?? []));
  }
  return Math.round(kb / 1024);
}

/** A device's memory over a run, in MB. */
export type Memory = { start: number; peak: number; end: number };

/** Looks at `serial`'s processes every `everyMs` until stopped, which gives what it saw: none where it saw nothing. */
export function watchMemory(serial: string, everyMs: number) {
  const seen: number[] = [];
  const look = () =>
    run('ps', ['-axww', '-o', 'pid=,ppid=,rss=,command='], {
      timeout: 10_000,
      maxBuffer: 16 << 20,
    })
      .then(({ stdout }) => {
        const mb = deviceMb(stdout, serial);
        if (mb !== undefined) seen.push(mb);
      })
      // a look that failed is a look not taken
      .catch(() => undefined);
  let last = look();
  const timer = setInterval(() => {
    last = last.then(look);
  }, everyMs);
  timer.unref();
  return {
    stop: async (): Promise<Memory | undefined> => {
      clearInterval(timer);
      await (last = last.then(look));
      const [start] = seen;
      return start === undefined
        ? undefined
        : { start, peak: Math.max(...seen), end: seen.at(-1) ?? start };
    },
  };
}
