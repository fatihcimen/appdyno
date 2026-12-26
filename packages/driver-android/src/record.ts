import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  inCall,
  must,
  joinVideos,
  moveFile,
  pause,
  readVideo,
  stateDir,
  type RecordingFiles,
  type RecordingHandle,
  type ScreenRecorder,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { endedAgo, shq, type Adb } from './adb.js';
import { REMOTE_DIR } from './agent.js';

/** What `screenrecord` takes at most in one run. */
const SEGMENT_S = 180;
/** A tenth of its default: a long recording must fit the device, and a screen of UI needs no more. */
const BIT_RATE = 4_000_000;
/** Text stays legible on a phone's screen at this rate, and a segment stays a few MB. */
const LIGHT_BIT_RATE = 1_000_000;
const START_MS = 15_000;
/** A file made and still empty after this is a device with nothing to draw yet, not one that refused. */
const FIRST_FRAME_MS = 2_000;
const PULL_MS = 600_000;

/** A recording's folder on the device, as `start` names it. */
const VIDEO_DIR = new RegExp(`^${REMOTE_DIR}/video-[0-9a-f]{8}$`);

const segmentSeconds = () => Number(process.env.APPDYNO_RECORD_SEGMENT_S ?? SEGMENT_S);

/** A handle's folder, which goes into the device's shell from a state file: only the form `start` writes. */
function folderOf(h: RecordingHandle) {
  const dir = String(h.dir);
  if (!VIDEO_DIR.test(dir))
    throw new DeviceError('INVALID_ARGUMENT', `not a recording's folder: ${dir}`);
  return dir;
}

/** A hole a hold left in a recording: the segment before it, and when it began and ended, in ns of the device's clock. */
const HOLE = /^hole (seg\d+\.mp4) (\d+) (\d+)$/;

/** The holes after each segment, in ms, by the segment's name. */
function holesIn(lines: string[]) {
  const after = new Map<string, number>();
  for (const l of lines) {
    const m = HOLE.exec(l.trim());
    if (m?.[1]) after.set(m[1], (after.get(m[1]) ?? 0) + (Number(m[3]) - Number(m[2])) / 1e6);
  }
  return after;
}

/** Each recording's folder on the device that still records. */
const RECORDING = `for d in ${REMOTE_DIR}/video-*; do [ -d "$d" ] && [ ! -e "$d/done" ] || continue; `;

/**
 * Every recording on the device held between two of its segments, whichever host started it: its `screenrecord` ends
 * now, its file whole, and none starts again until `FREE_RECORDINGS`. Says `held` once no `screenrecord` runs on the
 * device at all, else `still`: what records the screen then is another's, and nothing is to be shown to it.
 */
export const HOLD_RECORDINGS =
  `${RECORDING}date +%s%N > "$d/hold"; p=$(cat "$d/pid" 2>/dev/null); ` +
  `[ -n "$p" ] && grep -q screenrecord /proc/$p/cmdline 2>/dev/null && kill -INT $p; done; ` +
  'n=0; while pgrep -x screenrecord >/dev/null && [ $n -lt 50 ]; do sleep 0.1; n=$((n+1)); done; ' +
  'pgrep -x screenrecord >/dev/null && echo still || echo held';

/** A recording that nobody will ask for, ended and taken off the device: its loop too, where that only begins now. */
const discard = (dir: string) =>
  `mkdir -p ${dir} && cd ${dir}; touch stop; n=0; while [ ! -e done ] && [ $n -lt 25 ]; do ` +
  `p=$(cat pid 2>/dev/null); [ -n "$p" ] && grep -q screenrecord /proc/$p/cmdline 2>/dev/null && kill -INT $p; ` +
  `sleep 0.2; n=$((n+1)); done; cd /; rm -rf ${dir}`;

/** Every held recording let go, the hole it leaves written down after its last segment. */
export const FREE_RECORDINGS =
  `for d in ${REMOTE_DIR}/video-*; do [ -e "$d/hold" ] || continue; ` +
  `echo "hole seg$(ls "$d" | grep -c '^seg[0-9]*[.]mp4$').mp4 $(cat "$d/hold") $(date +%s%N)" >> "$d/holes"; ` +
  'rm -f "$d/hold"; done';

/**
 * `screenrecord` runs on the device, one segment after another, in a shell that needs no host: a command
 * line's `stop` is another process. A file ends properly only on the first SIGINT its process gets: the
 * second kills it, leaving no index.
 */
export class AndroidRecorder implements ScreenRecorder {
  readonly extension = 'mp4';

  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
  ) {}

  private sh = (c: string, timeoutMs = 30_000) => this.adb.exec(this.serial, c, { timeoutMs });

  async start(
    file: string,
    { maxSeconds, light }: { maxSeconds: number; light?: boolean },
  ): Promise<RecordingHandle> {
    const dir = `${REMOTE_DIR}/video-${randomBytes(4).toString('hex')}`;
    const segment = segmentSeconds();
    const bitRate = light ? LIGHT_BIT_RATE : BIT_RATE;
    // a held recording (`HOLD_RECORDINGS`) starts no segment until it is let go, and counts only the time it recorded
    const loop =
      `cd ${dir}; i=0; left=${maxSeconds}; while [ ! -e stop ] && [ $left -gt 0 ]; do ` +
      `while [ -e hold ] && [ ! -e stop ]; do sleep 0.2; done; [ -e stop ] && break; i=$((i+1)); ` +
      `t=${segment}; [ $left -lt $t ] && t=$left; s=$(date +%s); ` +
      `screenrecord --time-limit $t --bit-rate ${bitRate} seg$i.mp4 >>log 2>&1 & echo $! > pid; wait $!; ` +
      `c=$?; [ $c -eq 0 ] || { echo "screenrecord exited with $c" >> log; break; }; ` +
      `e=$(($(date +%s)-s)); [ $e -lt 1 ] && e=1; left=$((left-e)); done; touch done`;
    const session = await this.adb.startDetached(
      this.serial,
      `mkdir -p ${dir} && setsid nohup sh -c ${shq(loop)} > /dev/null 2>&1 < /dev/null &`,
      START_MS + 2_000,
    );
    try {
      const end = Date.now() + START_MS;
      let madeAt: number | undefined;
      for (;;) {
        // the file appears after screenrecord has set its signal handler, and fills at the first frame: a Samsung A52 runs
        // one encoder, so a second recording, or one under a stream, makes its file and dies there
        const out = await this.sh(
          `cd ${dir} 2>/dev/null && { [ -s seg1.mp4 ] && echo up; [ -e done ] && cat log; [ -e seg1.mp4 ] && echo made; }`,
        );
        if (out.startsWith('up')) return { dir, file };
        const said = out.replace(/made\s*$/, '');
        if (out.trim() && !said.trim()) {
          madeAt ??= Date.now();
          if (Date.now() - madeAt >= FIRST_FRAME_MS) return { dir, file };
        }
        if (said.trim() || Date.now() > end)
          throw new DeviceError(
            'UNSUPPORTED',
            `screenrecord did not start: ${said.trim().slice(0, 300) || `no file after ${START_MS} ms`}`,
          );
        await pause(150);
      }
    } catch (e) {
      // nobody holds what a start cut short began: it is stopped, though the call was cancelled, and not left to record
      // to its limit
      await inCall({}, () => this.sh(discard(dir))).catch(() => undefined);
      throw e;
    } finally {
      session.close();
    }
  }

  /**
   * Ended: its loop wrote `done`, at its limit or as screenrecord failed; or its folder is gone; or no screenrecord runs
   * at two reads a second apart, as between two segments none may for a moment. Its age is the device's own, from what
   * the recording last wrote, so the device's clock need not be this Mac's.
   */
  async endedAt(h: RecordingHandle): Promise<number | undefined> {
    const dir = folderOf(h);
    // a held one records again once let go
    const live =
      '{ [ -e hold ] || grep -q screenrecord /proc/$(cat pid 2>/dev/null)/cmdline 2>/dev/null; }';
    const out = await this.sh(
      `cd ${dir} 2>/dev/null || { echo gone; exit; }; ` +
        `if [ ! -e done ]; then ${live} && exit; sleep 1; [ ! -e done ] && ${live} && exit; fi; ` +
        'last=$(stat -c %Y done seg*.mp4 log 2>/dev/null | sort -n | tail -1); ' +
        // a loop its device ended, as by a restart, wrote none: `stop` would wait a minute for it
        '[ -e done ] || touch done; [ -n "$last" ] && echo $(($(date +%s) - last)) || echo gone',
    );
    return endedAgo(out);
  }

  async stop(h: RecordingHandle): Promise<RecordingFiles> {
    const dir = folderOf(h);
    const file = String(h.file);
    // one signal per process; a second only if it is still there 20 s on, as a signal that came before
    // it had its handler is lost
    const out = await this.sh(
      `cd ${dir} || { echo no-dir; exit; }; touch stop; last=; n=0; while [ ! -e done ] && [ $n -lt 300 ]; do ` +
        `p=$(cat pid 2>/dev/null); if [ -n "$p" ] && [ "$p" != "$last" ] && grep -q screenrecord /proc/$p/cmdline 2>/dev/null; then ` +
        `kill -INT $p; last=$p; fi; sleep 0.2; n=$((n+1)); [ $n -eq 100 ] && last=; done; ` +
        `[ -e done ] && echo stopped; echo; cat log 2>/dev/null; echo; cat holes 2>/dev/null; ls -1 seg*.mp4 2>/dev/null`,
      90_000,
    );
    if (out.startsWith('no-dir'))
      throw new DeviceError('NOT_FOUND', `the recording's folder is gone from ${this.serial}`);
    const lines = out.split('\n');
    const stopped = lines[0] === 'stopped';
    const names = lines
      .filter((l) => /^seg\d+\.mp4$/.test(l.trim()))
      .map((l) => l.trim())
      .sort((a, b) => parseInt(a.slice(3), 10) - parseInt(b.slice(3), 10));
    const holes = holesIn(lines);
    const log = lines
      .filter(
        (l) => l.trim() && l !== 'stopped' && !/^seg\d+\.mp4$/.test(l.trim()) && !HOLE.test(l),
      )
      .join(' ')
      .slice(0, 300);
    // not beside the video: a session's end may be cut short while this copies, and leaves it
    await mkdir(join(stateDir(), 'video'), { recursive: true, mode: 0o700 });
    const here = await mkdtemp(join(stateDir(), 'video', 'pull-'));
    try {
      const good: string[] = [];
      const torn: string[] = [];
      for (const name of names) {
        const local = join(here, name);
        await this.adb.run(['-s', this.serial, 'pull', `${dir}/${name}`, local], PULL_MS);
        await readVideo(local).then(
          () => good.push(local),
          (e: unknown) =>
            torn.push(
              `${name}: ${(e instanceof Error ? e.message : String(e)).replace(`${local} `, '')}`,
            ),
        );
      }
      if (good.length === 0) {
        await this.sh(`rm -rf ${dir}`);
        throw new DeviceError(
          'INTERNAL',
          `the recording failed: ${torn.join('; ') || 'screenrecord wrote no file'}${log ? ` (${log})` : ''}`,
        );
      }
      const notes = [
        ...(torn.length > 0 ? [`left out as torn: ${torn.join('; ')}`] : []),
        ...(stopped ? [] : ['screenrecord did not stop when asked, so the last part may be lost']),
      ];
      const held = good.map((g) => holes.get(basename(g)) ?? 0);
      const heldMs = held.reduce((a, b) => a + b, 0);
      if (heldMs > 0)
        notes.push(
          `no frame of ${(heldMs / 1000).toFixed(1)} s in which the saved passcode was typed: the frame before it stays on screen there`,
        );
      const files = await this.finish(good, file, notes, held);
      await this.sh(`rm -rf ${dir}`);
      return { files, ...(notes.length > 0 && { note: notes.join('; ') }) };
    } finally {
      await rm(here, { recursive: true, force: true });
    }
  }

  /** One file: the only segment, or all of them joined; else the segments, next to it, in order. */
  private async finish(good: string[], file: string, notes: string[], held: number[]) {
    if (good.length === 1) {
      await moveFile(must(good[0], 'a file'), file);
      return [file];
    }
    try {
      await joinVideos(good, file, held);
      notes.push(`${good.length} segments joined: a moment is lost at each join`);
      return [file];
    } catch (e) {
      notes.push(`${good.length} segments kept apart: ${(e as Error).message}`);
      return Promise.all(
        good.map(async (g, i) => {
          const to = file.replace(/(\.\w+)?$/, `-${i + 1}$1`);
          await moveFile(g, to);
          return to;
        }),
      );
    }
  }
}
