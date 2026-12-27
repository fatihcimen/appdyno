import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DeviceError, type Hello } from '@appdyno/protocol';
import { z } from 'zod';
import {
  exclusively,
  sleep,
  greet,
  inCheckout,
  inPackage,
  pause,
  readStateFile,
  reportProgress,
  safeName,
  agentLeft,
  otherHosts,
  olderThan,
  sharedAgent,
  stateDir,
  must,
  writeStateFile,
  type Owner,
  type RpcClient,
} from '@appdyno/core';
import { type Adb, assertSerial, cableSerial, shq } from './adb.js';
import { conflictHint, holdersIn, PROCESS_LIST, type Holder } from './holders.js';

const AGENT_MAIN = 'dev.appdyno.agent.Main';
export const REMOTE_DIR = '/data/local/tmp/appdyno';
/**
 * How long a fresh agent may take to open its socket while its process is alive: a JVM start on a
 * loaded host took over 20 s (load 85). A process that is gone fails the start at once.
 */
const START_MS = 60_000;
/** How a start leaves the agent running behind its shell: these words are in that shell's command line alone. */
const DETACHED = '2>&1 < /dev/null &';
/** A start that has no process after this long has failed (the process shows within a second). */
const NO_PROCESS_MS = 5_000;
const POLL_MS = 100;
/** How many times a removal looks again for a connection that is closing: one left after it is another host's. */
const REMOVE_LOOKS = 8;
/** How often a host that waits for another's start looks for the agent it starts. */
const ELSEWHERE_POLL_MS = 250;
/** How long a host waits for another's start: as long as the three starts one may make, a retry and a takeover's. */
const ELSEWHERE_MS = 3 * START_MS;
/** One line of `/proc/net/unix`: its state, its inode and its path. */
const CONNECTED_SOCKET = / 03 \d+ @appdyno_/;

const AGENT_BUILD =
  'build it: (cd android && ./gradlew :agent:assembleDebug), or set APPDYNO_ANDROID_AGENT';

/**
 * The agent's `protocol.minor` this host relies on, the agent's `PROTOCOL_MINOR`: 1, `text.set`'s `secret`, which an
 * older agent would paste; 2, a tree node's `z`, without which what a panel covers is read as shown; 3, `passcode.type`,
 * without which a saved passcode would be read and not typed; 4, `person.here`, without which a phone goes dark in a
 * measure, and `keyboard.hide`. One that says less is replaced whoever uses it.
 */
export const AGENT_MINOR = 4;

/** The agent APK the package ships (or a development build), and its sha256. */
export async function agentApk(): Promise<{ path: string; sha256: string }> {
  // a checkout's fresh build wins over a copy packaged earlier
  const path = [
    process.env.APPDYNO_ANDROID_AGENT,
    inCheckout('agent', 'agent-debug.apk'),
    inPackage('agent', 'agent.apk'),
  ].find((p): p is string => !!p && existsSync(p));
  if (!path) throw new DeviceError('UNSUPPORTED', 'the Android agent is not built', AGENT_BUILD);
  const sha256 = createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
  return { path, sha256 };
}

/** How long a recording's folder stands untouched before it is one nobody will take: a segment is written within 180 s. */
const LEFT_MINUTES = 60;

/**
 * Takes away in `dir` what earlier starts left, as each build pushes its own and a host that died leaves its recording:
 * every agent build but `keep` and those an agent still runs from, each recording no file of which was written in the
 * last hour, and each token file as old: an agent reads and deletes its own as it starts, and a start cut short before
 * left one no agent will read.
 */
export const leftovers = (keep: string, dir = REMOTE_DIR) =>
  `cd ${shq(dir)} || exit 0; used=" ${keep} "; ` +
  `for p in $(pgrep -f '[d]ev.appdyno.agent.Main'); do ` +
  `used="$used$(tr '\\0' '\\n' < /proc/$p/environ 2>/dev/null | sed -n 's|^CLASSPATH=.*/||p') "; done; ` +
  `for f in agent-*.apk; do case "$used" in *" $f "*) ;; *) rm -f "$f" ;; esac; done; ` +
  `for d in video-* *.token; do [ -e "$d" ] && [ -z "$(find "$d" -mmin -${String(LEFT_MINUTES)})" ] && rm -rf "$d"; done; true`;

const State = z.object({
  socket: z.string(),
  token: z.string(),
  sha256: z.string(),
  pid: z.number().optional(),
});
type State = z.infer<typeof State>;

/** A client connected to the agent, and whether this host started it. */
type Connected = { rpc: RpcClient; hello: Hello; started: boolean };

/** Another process of this tool starts this device's agent now: it is waited for, and not started twice. */
class StartingElsewhere extends Error {
  constructor(readonly holder: Owner) {
    super(`pid ${holder.pid} starts the Android agent`);
  }
}

/**
 * Starts, finds again and stops the Android agent of one device. The agent outlives the host process
 * (a new host reconnects in one round trip): its socket name and launch token are kept in a state file
 * readable only by this user. A different agent build on the device is replaced once no live host uses it.
 */
export class AndroidAgentLauncher {
  constructor(
    private readonly adb: Adb,
    readonly serial: string,
    /** Stop another tool's helper that holds UI automation (the server's --takeover). */
    private readonly takeover = false,
  ) {
    assertSerial(serial);
  }

  /** One phone has one agent, on its cable or by the network: what is kept goes by the phone. */
  private get phone() {
    return cableSerial(this.serial) ?? this.serial;
  }

  private get statePath() {
    return join(stateDir(), `android-${safeName(this.phone)}.json`);
  }

  /** Held while a process of this tool starts the phone's agent, as two at once would each end the other's. */
  private get startPath() {
    return join(stateDir(), `android-${safeName(this.phone)}.starting`);
  }

  /**
   * A connected client to a running agent of this build: the one already there, else a new one, started by one process
   * at a time. A host that finds another starting it waits for that agent, for as long as a start may take.
   */
  async connect(): Promise<Connected & { keptBy: string }> {
    const apk = await agentApk();
    const foundIn = (state: State | undefined) =>
      sharedAgent(
        this.phone,
        state,
        apk.sha256,
        (s, helloMs) => this.tryConnect(s, helloMs),
        (s) => this.running(s.socket),
        olderThan(AGENT_MINOR),
      );
    let waitEnds: number | undefined;
    for (;;) {
      const running = await foundIn(await this.readState());
      if (running) return { ...running, keptBy: this.phone };
      try {
        const busy = (holder: Owner) => new StartingElsewhere(holder);
        const started = await exclusively(this.startPath, 'an Android agent start', busy, () =>
          this.startHeld(apk, foundIn),
        );
        return { ...started, keptBy: this.phone };
      } catch (e) {
        if (!(e instanceof StartingElsewhere)) throw e;
        if (waitEnds === undefined) {
          reportProgress(`waiting for pid ${e.holder.pid} to start the Android agent`);
          waitEnds = Date.now() + ELSEWHERE_MS;
        }
        if (Date.now() >= waitEnds)
          throw new DeviceError(
            'AGENT_UNAVAILABLE',
            `pid ${e.holder.pid} did not start the Android agent within ${ELSEWHERE_MS} ms`,
            'close that process, or try again',
          );
        await sleep(ELSEWHERE_POLL_MS);
      }
    }
  }

  /**
   * The agent started while this host holds the start: one another host started just before is taken as it is, and
   * only the process of the state that found none is ended, as a state written since is another start's.
   */
  private async startHeld(
    apk: { path: string; sha256: string },
    foundIn: (state: State | undefined) => Promise<Connected | undefined>,
  ): Promise<Connected> {
    const found = async () => foundIn(await this.readState());
    const state = await this.readState();
    const running = await foundIn(state);
    if (running) return running;
    if (state?.pid) await this.kill(state.pid);
    const start = async () => ({ ...(await this.start(apk)), started: true });
    const unlessConflict = (e: unknown): DeviceError => {
      if (e instanceof DeviceError && e.code === 'AGENT_CONFLICT') return e;
      throw e;
    };
    let conflict: DeviceError;
    try {
      return await start();
    } catch (e) {
      conflict = unlessConflict(e);
    }
    // another host of this Mac started first
    const theirs = await found();
    if (theirs) return theirs;
    if (await this.hostConnected())
      throw new DeviceError(
        'AGENT_CONFLICT',
        'another process of this tool drives this device, from a state folder of its own',
        'a test run has one: wait for it to end, or end it, then retry',
      );
    // our own agent from a lost state (a cleared cache) holds the device: it cannot be reached
    // without its token, so it is replaced, once
    if (await this.killOrphans()) {
      try {
        return await start();
      } catch (e) {
        conflict = unlessConflict(e);
      }
    }
    const holders = await this.holders();
    if (!this.takeover || holders.length === 0)
      throw new DeviceError(conflict.code, conflict.message, conflictHint(holders, this.serial));
    for (const h of holders) await this.stopHolder(h);
    return start();
  }

  /** Who holds UI automation, as the device's process list shows it. */
  async holders(): Promise<Holder[]> {
    return holdersIn(await this.adb.exec(this.serial, PROCESS_LIST).catch(() => ''));
  }

  /** Only on --takeover: another tool's helper is stopped when its owner said so. */
  private async stopHolder(h: Holder) {
    await this.adb.exec(this.serial, h.shell).catch(() => undefined);
    await pause(500);
  }

  /** Where a running agent listens, and its token: for a connection of its own, such as a viewer's. */
  async address(): Promise<{ socket: string; token: string } | undefined> {
    return this.readState();
  }

  /** Stops this device's agent (and forgets it). */
  async stop(): Promise<void> {
    agentLeft(this.phone);
    const state = await this.readState();
    if (state?.pid) await this.kill(state.pid);
    await rm(this.statePath, { force: true });
  }

  /**
   * Stops every agent of ours and removes what this tool keeps on the device, its folder and the files it names after
   * itself, where no other host of this Mac uses the agent and none is connected to it: true when it did. A connection
   * just closed takes a moment to leave the device's table of sockets.
   */
  async remove(): Promise<boolean> {
    if (otherHosts(this.phone).length > 0) return false;
    for (let look = 0; await this.hostConnected(); look++) {
      if (look === REMOVE_LOOKS) return false;
      await sleep(POLL_MS * 2);
    }
    await this.stop();
    await this.killOrphans();
    await this.adb.exec(this.serial, `rm -rf ${REMOTE_DIR} ${REMOTE_DIR}-*`);
    return true;
  }

  private async start(apk: { path: string; sha256: string }) {
    reportProgress('starting the Android agent');
    const name = `agent-${apk.sha256.slice(0, 16)}.apk`;
    const remote = `${REMOTE_DIR}/${name}`;
    const have = await this.adb.exec(this.serial, `sha256sum ${shq(remote)} 2>/dev/null`);
    if (!have.startsWith(apk.sha256)) {
      await this.adb.exec(this.serial, `mkdir -p ${REMOTE_DIR}`);
      await this.adb.run(['-s', this.serial, 'push', apk.path, remote]);
    }
    await this.adb.exec(this.serial, leftovers(name)).catch(() => undefined);
    const socket = `appdyno_${randomBytes(8).toString('hex')}`;
    const token = randomBytes(24).toString('hex');
    const log = `${REMOTE_DIR}/agent.log`;
    // a command line is any process's to read: the token goes in a file only the shell user reads, which the agent deletes
    const tokenFile = `${REMOTE_DIR}/${socket}.token`;
    await this.adb.execIn(this.serial, `umask 077; cat > ${tokenFile}`, token);
    const session = await this.adb.startDetached(
      this.serial,
      `cd ${REMOTE_DIR} && CLASSPATH=${shq(remote)} setsid nohup app_process / ${AGENT_MAIN} ` +
        `--socket ${socket} --token-file ${tokenFile} > ${log} ${DETACHED}`,
      START_MS + 2_000,
    );
    try {
      return await this.waitReady({ socket, token, sha256: apk.sha256 }, log);
    } finally {
      session.close();
    }
  }

  private async waitReady(s: State, log: string): Promise<{ rpc: RpcClient; hello: Hello }> {
    const started = Date.now();
    const deadline = started + START_MS;
    let polls = 0;
    for (;;) {
      const c = await this.tryConnect(s).catch((e: unknown) =>
        e instanceof Error ? e : new Error(String(e)),
      );
      if (!(c instanceof Error)) {
        await this.writeState({ ...s, ...(c.hello.pid && { pid: c.hello.pid }) });
        return c;
      }
      if (c instanceof DeviceError && c.code === 'DEVICE_GONE') throw c;
      // it answered: an agent of another version says the same until the time is up
      if (c instanceof DeviceError && c.code === 'AGENT_VERSION_MISMATCH')
        throw new DeviceError(c.code, c.message, AGENT_BUILD);
      const out = await this.adb.exec(this.serial, `cat ${log} 2>/dev/null`).catch(() => '');
      const failed = /^(AGENT_CONFLICT|UNSUPPORTED|INTERNAL|INVALID_ARGUMENT): (.*)$/m.exec(out);
      if (failed) {
        const code = failed[1] as
          'AGENT_CONFLICT' | 'UNSUPPORTED' | 'INTERNAL' | 'INVALID_ARGUMENT';
        throw new DeviceError(
          code,
          `the Android agent could not start: ${must(failed[2], 'the reason')}`,
          code === 'AGENT_CONFLICT'
            ? 'another UI automation server runs on this device: stop it, then retry'
            : undefined,
        );
      }
      // the readiness signal is the socket answering hello; meanwhile the process must be there (every 5th poll)
      if (
        ++polls % 5 === 0 &&
        Date.now() - started > NO_PROCESS_MS &&
        !(await this.running(s.socket))
      )
        throw new DeviceError(
          'AGENT_UNAVAILABLE',
          'the Android agent process ended before it was ready',
          out.trim().slice(-300) || undefined,
        );
      if (Date.now() >= deadline)
        throw new DeviceError(
          'AGENT_UNAVAILABLE',
          `the Android agent did not start within ${START_MS} ms`,
          out.trim().slice(0, 300) || undefined,
        );
      await sleep(POLL_MS);
    }
  }

  /**
   * Our agent process for this socket is running (its command line names the socket). The shell that holds a start's
   * session open names it too, for as long as it holds: it is told by the words that detach the agent, which only a
   * shell's command line has, and is not the agent. A process that cannot be read counts as running.
   */
  private async running(socket: string): Promise<boolean> {
    // [g]etir… never matches this shell's own command line
    const pattern = `[${socket.charAt(0)}]${socket.slice(1)}`;
    const holds = `tr '\\0' ' ' < /proc/$p/cmdline 2>/dev/null | grep -qF ${shq(DETACHED)}`;
    const out = await this.adb
      .exec(
        this.serial,
        `for p in $(pgrep -f '${pattern}'); do ${holds} || { echo yes; break; }; done; true`,
      )
      .catch(() => 'yes');
    return out.includes('yes');
  }

  private async tryConnect(
    state: State,
    helloMs = 3_000,
  ): Promise<{ rpc: RpcClient; hello: Hello }> {
    const { socket, rest } = await this.adb.open(this.serial, `localabstract:${state.socket}`);
    return greet(socket, rest, 'agent', state.token, helloMs);
  }

  /**
   * A host is connected to an agent of ours, as the device's table of sockets shows: each connection is a line of its
   * own in the connected state, beside the one that listens. Where a device keeps that table from a shell, none shows.
   */
  private async hostConnected(): Promise<boolean> {
    const sockets = await this.adb
      .exec(this.serial, 'grep appdyno_ /proc/net/unix')
      .catch(() => '');
    return CONNECTED_SOCKET.test(sockets);
  }

  /** Stops every agent process of ours on the device; true when there was one. */
  private async killOrphans(): Promise<boolean> {
    const out = await this.adb
      .exec(this.serial, `pgrep -f '${AGENT_MAIN.replace(/\./g, '[.]')}'`)
      .catch(() => '');
    const pids = out
      .split(/\s+/)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    for (const pid of pids) await this.kill(pid);
    if (pids.length > 0) await sleep(500);
    return pids.length > 0;
  }

  private async kill(pid: number) {
    // only our own agent (its command line names the agent's main class); gone before this returns
    // (it holds the device's one UI automation connection): 3 s to end, then killed outright
    const ours = `grep -q ${AGENT_MAIN} /proc/${pid}/cmdline 2>/dev/null`;
    await this.adb
      .exec(
        this.serial,
        `${ours} && kill ${pid}; for i in $(seq 1 30); do ${ours} || exit 0; sleep 0.1; done; ${ours} && kill -9 ${pid}; true`,
        { timeoutMs: 15_000 },
      )
      .catch(() => undefined);
  }

  private readState() {
    return readStateFile(this.statePath, State);
  }

  private async writeState(s: State) {
    await mkdir(stateDir(), { recursive: true, mode: 0o700 });
    await writeStateFile(this.statePath, s);
  }
}
