import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Adb, round1 } from './workspace.js';

/**
 * What a long run reads beside its calls: the device agent's memory, the processes the driving process started, and
 * what a closed session left on this Mac and on the device. It reads and counts; it ends nothing.
 */
const exec = promisify(execFile);
const SIMULATOR = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;
/** The agent's class, with a bracket so that the shell that looks for it does not find itself. */
const AGENTS = "pgrep -f '[d]ev.appdyno.agent.Main'";
const HUB = 'DTServiceHub';
const mb = (kb: number) => round1(kb / 1024);

type Proc = { pid: number; ppid: number; rssKb: number; command: string };

async function processes(): Promise<Proc[]> {
  const { stdout } = await exec('ps', ['-axo', 'pid=,ppid=,rss=,command='], {
    maxBuffer: 2 ** 25,
  });
  return stdout.split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    // the listing itself is a child of whoever asks
    return m && !m[4]?.startsWith('ps -axo')
      ? [{ pid: Number(m[1]), ppid: Number(m[2]), rssKb: Number(m[3]), command: m[4] ?? '' }]
      : [];
  });
}

/** What a process started, and what those started. */
function under(all: Proc[], root: number): Proc[] {
  const out: Proc[] = [];
  for (let level = [root]; level.length;) {
    const next = all.filter((p) => level.includes(p.ppid));
    out.push(...next);
    level = next.map((p) => p.pid);
  }
  return out;
}

/** A simulator's runner app, by the simulator's folder in its path. */
const runnersOf = (all: Proc[], device: string) =>
  all.filter((p) => new RegExp(`${device}/.*/Runner-Runner`).test(p.command));

/** Each agent on an Android device, a line `pid kB`: its PSS, as the agent is a class app_process runs and no package. */
async function androidAgents(device: string): Promise<{ pid: number; kb: number }[]> {
  const out = await new Adb()
    .exec(
      device,
      `for p in $(${AGENTS}); do echo $p $(grep ^Pss: /proc/$p/smaps_rollup); done; true`,
    )
    .catch(() => '');
  return [...out.matchAll(/^(\d+) Pss:\s+(\d+) kB/gm)].map((m) => ({
    pid: Number(m[1]),
    kb: Number(m[2]),
  }));
}

export type Sample = {
  rssMb?: number;
  agentMb?: number;
  agentPid?: number;
  children: number;
  childrenMb: number;
};

/** Now: the driving process `root`, what it started, and the device's agent where one runs. */
export async function sample(device: string, root: number): Promise<Sample> {
  const all = await processes();
  const started = under(all, root);
  const agents = SIMULATOR.test(device)
    ? runnersOf(all, device).map((p) => ({ pid: p.pid, kb: p.rssKb }))
    : await androidAgents(device);
  const self = all.find((p) => p.pid === root);
  return {
    ...(self && { rssMb: mb(self.rssKb) }),
    ...(agents[0] && {
      agentPid: agents[0].pid,
      agentMb: mb(agents.reduce((n, a) => n + a.kb, 0)),
    }),
    children: started.length,
    childrenMb: mb(started.reduce((n, p) => n + p.rssKb, 0)),
  };
}

/** What a session may leave: each a line that names it. */
export type Left = string[];

const lines = (out: string) => out.split('\n').filter(Boolean);

/** What is on this Mac and the device now of the kinds a session starts: taken before it and after its close. */
export async function leftNow(device: string, root: number): Promise<Left> {
  const all = await processes();
  const ios = SIMULATOR.test(device);
  const show = (kind: string, p: Proc) => `${kind} ${p.pid} ${p.command.slice(0, 120)}`;
  const listening = await exec('lsof', [
    '-nP',
    '-iTCP',
    '-sTCP:LISTEN',
    '-a',
    '-p',
    String(root),
    '-Fn',
  ])
    .then((r) => lines(r.stdout).filter((l) => l.startsWith('n')))
    // lsof exits 1 where it lists nothing
    .catch(() => []);
  const forwards = ios
    ? []
    : lines(await new Adb().run(['-s', device, 'forward', '--list'], 15_000));
  return [
    ...under(all, root).map((p) => show('process', p)),
    ...(ios
      ? [
          ...runnersOf(all, device),
          ...all.filter((p) => p.command.includes(device) && p.command.includes('testServe')),
        ].map((p) => show('runner', p))
      : (await androidAgents(device)).map((a) => `agent on the device ${a.pid}`)),
    // one launchd holds is one its xcodebuild left
    ...all.filter((p) => p.ppid === 1 && p.command.endsWith(HUB)).map((p) => show('left hub', p)),
    ...listening.map((l) => `listening ${l.slice(1)}`),
    ...forwards.map((l) => `adb forward ${l}`),
  ];
}

/** What is there after a session and was not before it. */
export const leftBehind = (before: Left, after: Left): Left =>
  after.filter((l) => !before.includes(l));
