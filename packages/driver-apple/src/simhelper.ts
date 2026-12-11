import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { keyboardRecord } from './sim-keyboard.js';
import { assertUdid, isWatch, xcodeEnv } from './simctl.js';
import { jsonLines, nativeBinary, nativeFile } from '@appdyno/core';

const inside = (sdk: string, oldest: string) => [
  '--sdk',
  sdk,
  'clang',
  '-fobjc-arc',
  '-arch',
  'arm64',
  oldest,
  '-framework',
  'Foundation',
];

const IN_A_SIMULATOR = inside('iphonesimulator', '-mios-simulator-version-min=17.0');
/** A watch simulator runs its own platform's binaries. */
const IN_A_WATCH = inside('watchsimulator', '-mwatchos-simulator-version-min=10.0');

const SDK_FLAGS = {
  // SimHID, SimPresents and SimEnergy run on the Mac, SimAX, SimOpen and SimAccess inside the simulator
  SimHID: [
    'clang',
    '-fobjc-arc',
    '-framework',
    'Foundation',
    '-framework',
    'IOKit',
    '-framework',
    'Carbon',
  ],
  SimPresents: ['clang', '-fobjc-arc', '-framework', 'Foundation'],
  SimEnergy: ['clang'],
  SimAX: [...IN_A_SIMULATOR, '-framework', 'CoreGraphics'],
  SimAXWatch: [...IN_A_WATCH, '-framework', 'CoreGraphics'],
  SimOpen: IN_A_SIMULATOR,
  SimAccess: IN_A_SIMULATOR,
  // libraries, injected into a simulator app when it is launched
  SimProbe: [
    '--sdk',
    'iphonesimulator',
    'clang',
    '-fobjc-arc',
    '-arch',
    'arm64',
    '-mios-simulator-version-min=17.0',
    '-dynamiclib',
    '-framework',
    'Foundation',
    '-framework',
    'QuartzCore',
    '-framework',
    'UIKit',
  ],
  NetProbe: [
    '--sdk',
    'iphonesimulator',
    'clang',
    '-fobjc-arc',
    '-dynamiclib',
    '-arch',
    'arm64',
    '-mios-simulator-version-min=17.0',
    '-framework',
    'Foundation',
    '-framework',
    'Network',
    '-framework',
    'Security',
  ],
  ViewProbe: [...IN_A_SIMULATOR, '-dynamiclib', '-framework', 'UIKit'],
};

/** A helper built from another's source, for another platform. */
const SOURCE_OF: Partial<Record<keyof typeof SDK_FLAGS, string>> = { SimAXWatch: 'SimAX' };

/** The helper's binary, compiled once per source (a Mac without Xcode's tools has no simulator either). */
export async function helperBinary(name: keyof typeof SDK_FLAGS): Promise<string> {
  const own = SOURCE_OF[name] ?? name;
  const source = nativeFile('ios', `SimHelper/${own}.m`);
  // what SimOpen may do, in the section a simulator reads
  const allowed = source.replace(/\.m$/, '.plist');
  const linked = existsSync(allowed);
  // what a helper reads into itself, where it is too long for one file: each header named after it
  const folder = dirname(source);
  const parts = readdirSync(folder)
    .filter((f) => f.startsWith(own) && f.endsWith('.h'))
    .map((f) => join(folder, f));
  const headers = [...(linked ? [allowed] : []), ...parts];
  return nativeBinary({
    name,
    sources: [source],
    ...(headers.length > 0 && { headers }),
    flags: [
      ...SDK_FLAGS[name],
      ...(linked ? [`-Wl,-sectcreate,__TEXT,__entitlements,${allowed}`] : []),
    ],
    env: xcodeEnv(),
  });
}

export type HelperAnswer = { ok: boolean; refused?: string; error?: string; ms?: number } & Record<
  string,
  unknown
>;

/**
 * One helper process: JSON lines each way, one answer per request, in order; ends with its stdin. `firstMs`: what its
 * first answer may take whatever a request gives, as one that has just started is not one that hangs.
 */
export class HelperProcess {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting = new Map<number, (a: HelperAnswer) => void>();
  private next = 1;
  closed = false;
  /** What it wrote of itself last, which says why it ended: nothing else does. */
  private said = '';
  private answered = false;

  constructor(
    command: string,
    args: string[],
    private readonly firstMs = 0,
  ) {
    this.child = spawn(command, args, { env: xcodeEnv() });
    this.child.stdout.on(
      'data',
      jsonLines((m) => {
        const a = m as (HelperAnswer & { id?: number }) | null;
        if (!a) return;
        this.answered = true;
        this.waiting.get(a.id ?? 0)?.(a);
        this.waiting.delete(a.id ?? 0);
      }),
    );
    this.child.stderr.on('data', (d: Buffer) => (this.said = (this.said + String(d)).slice(-500)));
    this.child.stdin.on('error', () => undefined);
    this.child.on('error', () => this.end());
    // not at its exit: its last words may still be on their way
    this.child.on('close', () => this.end());
    // a helper must not keep the host alive
    this.child.unref();
    (this.child.stdout as unknown as { unref?: () => void }).unref?.();
    (this.child.stderr as unknown as { unref?: () => void }).unref?.();
    (this.child.stdin as unknown as { unref?: () => void }).unref?.();
  }

  /** The answer of a helper that has ended, with its own reason where it gave one. */
  private gone(): HelperAnswer {
    const error = this.said.trim().split('\n').at(-1);
    return { ok: false, refused: 'helper-gone', ...(error && { error }) };
  }

  private end() {
    this.closed = true;
    for (const w of this.waiting.values()) w(this.gone());
    this.waiting.clear();
  }

  call(request: Record<string, unknown>, timeoutMs: number): Promise<HelperAnswer> {
    if (this.closed) return Promise.resolve(this.gone());
    const id = this.next++;
    return new Promise((resolve) => {
      const timer = setTimeout(
        () => {
          // a late answer would belong to no request: this helper is done
          this.close();
          resolve({ ok: false, refused: 'timeout' });
        },
        this.answered ? timeoutMs : Math.max(timeoutMs, this.firstMs),
      );
      this.waiting.set(id, (a) => {
        clearTimeout(timer);
        resolve(a);
      });
      this.child.stdin.write(`${JSON.stringify({ ...request, id })}\n`);
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.child.stdin.end();
    this.child.kill('SIGTERM');
  }
}

/**
 * What the input helper waits for a new connection's first answer, its kFirstAnswerMs: the daemon opens its services
 * only after that message, and took longer while another helper of the simulator ended. A first ask waits longer still.
 */
export const HID_FIRST_ANSWER_MS = 10_000;

/** The helper that sends a simulator's touches and keys from the Mac, and gives its keyboard a language. */
export const startSimHid = async (udid: string) =>
  new HelperProcess(await helperBinary('SimHID'), [assertUdid(udid), keyboardRecord(udid)]);

/**
 * What the read helper's first answer may take: 4.5 s for its first `front` just after a boot at load 58, where that
 * request gave it 5 s and a timeout ends the helper, and 15 s on a more loaded Mac. A window's first look at the app in
 * front, before any hello, was that request.
 */
export const FIRST_ANSWER_MS = 30_000;

/** The helper that reads a simulator's screen from inside it, built for a watch's own platform where it is one. */
export const startSimAx = async (udid: string) =>
  new HelperProcess(
    'xcrun',
    [
      'simctl',
      'spawn',
      assertUdid(udid),
      await helperBinary(isWatch(udid) ? 'SimAXWatch' : 'SimAX'),
    ],
    FIRST_ANSWER_MS,
  );
