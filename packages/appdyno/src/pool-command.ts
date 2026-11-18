import { parseArgs } from 'node:util';
import { askOnTerminal } from '@appdyno/cli';
import { PLATFORMS, type Platform } from '@appdyno/protocol';
import {
  POOL_PREFIX,
  poolDown,
  poolRemove,
  poolStatus,
  poolUp,
  type PoolStatus,
  type ServerContext,
  type Wanted,
} from '@appdyno/ops';
import { COMMANDS, usage } from './usage.js';

/** `pool up`'s counts, each `--from` taken by the platform named before it. Undefined where the words make no sense. */
export function wantedOf(args: string[]): { want: Wanted; force: boolean } | undefined {
  const { values, tokens } = parseArgs({ args, options: COMMANDS['pool up'].flags, tokens: true });
  const want: Wanted = {};
  let last: Platform | undefined;
  for (const t of tokens) {
    if (t.kind !== 'option') continue;
    const platform = PLATFORMS.find((p) => p === t.name);
    if (platform) {
      const n = Number(t.value);
      if (!Number.isInteger(n) || n < 0 || want[platform]) return undefined;
      want[(last = platform)] = { n };
    } else if (t.name === 'from') {
      const of = last && want[last];
      if (!of || of.from !== undefined) return undefined;
      of.from = t.value;
    }
  }
  return last ? { want, force: values.force === true } : undefined;
}

const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`;

/** `pool status` as a person reads it: a line a device, the line of waiters, and this Mac's room. */
export function statusText({ devices, waiting, host }: PoolStatus) {
  return [
    ...(devices.length === 0 ? ['the pool has no device: appdyno pool up makes them'] : []),
    ...devices.map(
      (d) =>
        `${d.name} ${d.serial} ${d.platform} ${d.state}${d.heldBy ? `, held by pid ${String(d.heldBy.pid)} (${d.heldBy.tool}) since ${d.heldBy.since}` : ', free'}; from ${d.from}`,
    ),
    ...waiting.map(
      (w, i) =>
        `waiting ${String(i + 1)}: for ${w.for}, pid ${String(w.pid)} (${w.tool}) since ${w.since}`,
    ),
    `this Mac: ${gb(host.freeMb)} free, load ${host.load.toFixed(1)}, ${String(host.mostUp)} devices up at most for its ${String(host.cores)} cores`,
    ...(devices.length > 0
      ? [`a simulator of the pool shows in Xcode and in xcrun simctl list as ${POOL_PREFIX}N`]
      : []),
  ];
}

/** `pool up|status|down|remove`: appdyno's own simulators and emulators for lanes. Exit 2 on words that make no sense. */
export async function poolCommand(
  [word, ...args]: string[],
  open: () => ServerContext,
  err: (line: string) => void,
) {
  const flags = (n: 'pool status' | 'pool down' | 'pool remove') =>
    parseArgs({ args, options: { ...COMMANDS[n].flags } }).values as {
      json?: boolean;
      yes?: boolean;
    };
  const up = word === 'up' ? wantedOf(args) : undefined;
  if (word === 'up' ? !up : !['status', 'down', 'remove'].includes(word ?? '')) {
    err(usage(word === 'up' ? 'pool up' : 'pool '));
    return 2;
  }
  const said = word === 'up' ? {} : flags(`pool ${word as 'status' | 'down' | 'remove'}`);
  // only what appdyno made is deleted, and only with a person's yes: words piped in are no person
  if (word === 'remove' && !said.yes) {
    const yes =
      process.stdin.isTTY &&
      (await askOnTerminal("delete the pool's devices, and what their apps hold?"));
    if (!yes) {
      err('nothing removed: a yes at the terminal or --yes removes them');
      return 1;
    }
  }
  const ctx = open();
  try {
    if (up) for (const line of await poolUp(ctx, up.want, up.force)) console.log(line);
    else if (word === 'down') console.log(await poolDown(ctx));
    else if (word === 'remove') console.log(await poolRemove(ctx));
    else {
      const status = await poolStatus(ctx);
      if (said.json) console.log(JSON.stringify(status, null, 2));
      else for (const line of statusText(status)) console.log(line);
    }
    return 0;
  } finally {
    ctx.close();
  }
}
