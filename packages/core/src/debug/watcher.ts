import { spawn } from 'node:child_process';

export type Debugged = {
  /** The debugger's process. */
  adapter: number;
  /** The app's, where it is one of this Mac's, as a simulator's is. */
  pid?: number;
  /** What lets it run on where it is not: a command for its device. */
  wake?: readonly string[];
  /** How long the debugger has to go by itself. */
  graceMs: number;
};

/**
 * What the watcher does, in the system's shell: `$1` the debugger, `$2` the tenths of a second it has to go, `$3` the
 * app's pid or none, then a command that wakes an app elsewhere. An app is awake once it was seen running, with no
 * debugger on it (X), three times in a row: the debug server's own stop may come after its detach.
 */
const WATCH = `
cat > /dev/null
n=0
while kill -0 "$1" 2> /dev/null && [ $n -lt "$2" ]; do sleep 0.1; n=$((n + 1)); done
kill -9 "$1" 2> /dev/null
app=$3
shift 3
[ $# -gt 0 ] && "$@"
[ -n "$app" ] || exit 0
n=0
awake=0
while [ $n -lt 80 ] && [ $awake -lt 3 ]; do
  state=$(ps -o stat= -p "$app") || exit 0
  case $state in
    *X*) awake=0 ;;
    T*) awake=0; kill -CONT "$app" ;;
    *) awake=$((awake + 1)) ;;
  esac
  sleep 0.1
  n=$((n + 1))
done
`;

/**
 * Watches over an app in a debugger, from a process of its own that no kill of this one's group reaches: when this
 * process closes it, or has gone however it went, it sees the debugger gone and the app running. Xcode's debugger lets
 * go of an app when its client dies, yet left it stopped 7 times in 12, its detach racing its own stop.
 */
export function watchDebugged({ adapter, pid, wake = [], graceMs }: Debugged) {
  const child = spawn(
    '/bin/sh',
    [
      '-c',
      WATCH,
      'appdyno-debug',
      ...[adapter, Math.ceil(graceMs / 100), pid ?? ''].map(String),
      ...wake,
    ],
    { detached: true, stdio: ['pipe', 'ignore', 'ignore'] },
  );
  const done = new Promise<void>((resolve) => {
    child.once('error', () => resolve());
    child.once('exit', () => resolve());
  });
  // it holds nothing of this process open: the pipe closes with it
  child.stdin.on('error', () => undefined);
  child.unref();
  return {
    /** Answers when the debugger has gone and the app runs. */
    close: () => {
      // a process that does nothing else waits for it all the same
      child.ref();
      child.stdin.end();
      return done;
    },
  };
}
