import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { jsonLines } from '../json-lines.js';
import { nativeBinary, nativeFile, type NativeBuild } from '../native.js';
import { NeedError } from './need.js';
import type { ViewerMessage, ViewerOrder } from './viewer-wire.js';

const VIEWER_FLAGS = [
  'clang',
  '-fobjc-arc',
  '-O2',
  '-framework',
  'AppKit',
  '-framework',
  'AVFoundation',
  '-framework',
  'CoreMedia',
  '-framework',
  'CoreVideo',
  '-framework',
  'VideoToolbox',
  '-framework',
  'IOSurface',
  '-framework',
  'QuartzCore',
  '-framework',
  'Accelerate',
  '-framework',
  'Carbon',
  // the run page shows a test run's own page
  '-framework',
  'WebKit',
  // the Views pane draws the app's views in 3D
  '-framework',
  'SceneKit',
];

/** What tests the viewer: in no build a person runs, and not in the published package. */
export const VIEWER_TEST_FILES = /^(SelfTest|Fixtures|fixtures)/;

/** The oldest macOS the viewer runs on, which its Swift is compiled for whatever this Mac's own is. */
const FLOOR = '13.5';

const buildOf = (withTest: boolean): NativeBuild => {
  const dir = dirname(nativeFile('viewer', 'main.m'));
  const inDir = (ext: string) =>
    readdirSync(dir)
      .filter((f) => f.endsWith(ext) && (withTest || !VIEWER_TEST_FILES.test(f)))
      .sort()
      .map((f) => join(dir, f));
  return {
    name: withTest ? 'appdyno-viewer-test' : 'appdyno-viewer',
    sources: [...inDir('.m'), ...inDir('.swift')],
    headers: inDir('.h'),
    swift: { bridge: join(dir, 'Viewer-Bridging.h'), floor: FLOOR },
    flags: withTest ? [...VIEWER_FLAGS, '-DMV_SELFTEST'] : VIEWER_FLAGS,
  };
};

const compiled = (build: NativeBuild) =>
  nativeBinary(build).catch((e: unknown) => {
    if (e instanceof NeedError) throw e;
    const said = e instanceof Error ? e.message : String(e);
    throw new Error(`the viewer did not compile: ${said.slice(0, 500)}`, { cause: e });
  });

/** What the viewer is built from, and how. */
export const viewerBuild = () => buildOf(false);

/** The one the app or the package carries, else compiled on first use: with no compiler there is none then, and it is said. */
export const viewerBinary = (env?: NodeJS.ProcessEnv) =>
  compiled({ ...viewerBuild(), ...(env && { env }) });

/** The viewer with its self test in, for what tests it. */
export const viewerTestBinary = () => compiled(buildOf(true));

/** The viewer as a session sees it, a process or a test's stand-in. */
export type ViewerLink = {
  send(message: ViewerOrder): void;
  onMessage(listener: (m: ViewerMessage) => void): void;
  /** Once, however it ended; what it last said on stderr. */
  onExit(listener: (tail: string) => void): void;
  kill(): void;
};

/** What a viewer told to go has to end a movie in, which it waits 30 s for: past it, it is wedged and hears no signal. */
const KILL_MS = 35_000;

/** What is kept of what a viewer says on stderr, for a stop's reason. */
const STDERR_TAIL = 2_000;

/** One viewer process: JSON lines each way, and it ends with its stdin. */
export class ViewerProcess implements ViewerLink {
  private readonly listeners: ((m: ViewerMessage) => void)[] = [];
  private readonly exits: ((tail: string) => void)[] = [];
  private tail = '';
  private ended = false;
  private readonly child;

  constructor(
    binary: string,
    args: string[],
    env?: NodeJS.ProcessEnv,
    private readonly killMs = KILL_MS,
  ) {
    this.child = spawn(binary, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      ...(env && { env }),
    });
    this.child.stdin.on('error', () => undefined);
    this.child.stdout.on(
      'data',
      jsonLines((m) => {
        if (m && typeof (m as ViewerMessage).op === 'string')
          for (const l of this.listeners) l(m as ViewerMessage);
      }),
    );
    this.child.stderr.setEncoding('utf8').on('data', (s: string) => {
      this.tail = (this.tail + s).slice(-STDERR_TAIL);
    });
    this.child.on('error', (e) => this.end(e.message));
    this.child.on('close', () => this.end());
  }

  get pid() {
    return this.child.pid;
  }

  private end(extra?: string) {
    if (this.ended) return;
    this.ended = true;
    for (const l of this.exits) l([this.tail, extra].filter(Boolean).join('\n').trim());
  }

  send(message: ViewerOrder) {
    if (!this.ended) this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  onMessage(listener: (m: ViewerMessage) => void) {
    this.listeners.push(listener);
  }

  onExit(listener: (tail: string) => void) {
    if (this.ended) listener(this.tail);
    else this.exits.push(listener);
  }

  /** It ends what movie it makes and goes; one that has not by its time is killed, and holds no process up meanwhile. */
  kill() {
    this.child.stdin.end();
    this.child.kill('SIGTERM');
    if (this.ended) return;
    setTimeout(() => {
      if (!this.ended) this.child.kill('SIGKILL');
    }, this.killMs).unref();
  }
}

export type ViewerStart = () => Promise<ViewerLink>;

/** Starts viewers for a session. */
export const startViewer =
  (headless: boolean, env?: NodeJS.ProcessEnv, behind = false): ViewerStart =>
  async () =>
    new ViewerProcess(
      await viewerBinary(env),
      [
        ...(headless ? ['--headless'] : behind ? ['--behind'] : []),
        '--tile',
        nativeFile('viewer', 'tile.png'),
      ],
      env,
    );
