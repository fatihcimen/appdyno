import { spawn } from 'node:child_process';
import { launchdOf, Simctl } from './simctl.js';

/**
 * What waits on a simulator for its runner, left behind by the host that started it: the runner's xcodebuild ($1), the
 * simulator's launchd_sim ($2), the simulator ($3) and the runner's test ($4). It ends with that xcodebuild, and once the
 * simulator is gone it ends that xcodebuild, known by its command line, by SIGTERM: one that booted its simulator again
 * shuts it down as it ends so, and a kill would leave it up. A second a look, as the boot again came 1 to 3 s after; ps
 * says it is gone where a signal may not be sent to it.
 */
const WATCH = `ours() { case $(ps -ww -o command= -p "$1") in *"$3"*"$4"*) return 0 ;; esac; return 1; }
while kill -0 "$1" 2>/dev/null; do
  if ! kill -0 "$2" 2>/dev/null && ! ps -p "$2" >/dev/null; then
    ours "$@" || exit 0
    kill -TERM "$1"
    for _ in 1 2 3 4 5; do
      kill -0 "$1" 2>/dev/null || exit 0
      sleep 1
    done
    ours "$@" && kill -KILL "$1"
    exit 0
  fi
  sleep 1
done`;

/** The watch on one runner, by its xcodebuild's pid, its simulator's launchd_sim's and the test it runs. */
export function watchRunner(pid: number, launchd: number, udid: string, test: string) {
  const args = ['-c', WATCH, 'appdyno-runner-watch', String(pid), String(launchd), udid, test];
  spawn('/bin/sh', args, { detached: true, stdio: 'ignore' }).unref();
}

/**
 * A simulator's runner ends when its simulator goes down, whatever became of the host that started it: a runner stays
 * after a session, and its xcodebuild boots again a simulator a person shut down. None is watched where the simulator
 * has no launchd_sim, as it is not up.
 */
export async function watchSimulator(pid: number, udid: string, test: string) {
  const launchd = launchdOf(await new Simctl().processes(true), udid);
  if (launchd) watchRunner(pid, launchd, udid, test);
}
