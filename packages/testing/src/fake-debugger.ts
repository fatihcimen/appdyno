import type { DapFrame, DapVariable, DebugAdapter, DebugEvent, DebugTarget } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

/** The app's own module, and one of the system's, as an adapter tells them once it has attached. */
const MODULES = [
  {
    id: 'app',
    name: 'Shop.debug.dylib',
    path: '/A/Shop.app/Shop.debug.dylib',
    symbolStatus: 'Symbols loaded.',
  },
  { id: 'swift', name: 'libswiftCore.dylib', path: '/usr/lib/libswiftCore.dylib' },
  { id: 'cf', name: 'CoreFoundation', path: '/System/CoreFoundation' },
];

export const libFrame = (name: string, moduleId = 'cf', id = 90): DapFrame => ({
  id,
  name,
  line: 55,
  moduleId,
  source: { path: `/usr/lib/${moduleId}\`${name}` },
});
export const ownFrameAt = (name: string, file: string, line: number, id = 1): DapFrame => ({
  id,
  name,
  line,
  moduleId: 'app',
  source: { path: `/src/Shop/${file}` },
});

const IDLE = [libFrame('mach_msg2_trap'), libFrame('__CFRunLoopRun')];

/** What `Cart.swift:31` and `total` are to this app: the rest of its lines hold no code. */
const CODE: Record<string, { file: string; line: number }> = {
  'Cart.swift:31': { file: 'Cart.swift', line: 31 },
  total: { file: 'Cart.swift', line: 28 },
};

/**
 * A debugger with a small app in it, that answers as Xcode 27.2's lldb-dap was recorded to: `initialized` amid the
 * attach, the attach's answer after `configurationDone`, a stop at SIGSTOP on the attach and on each pause.
 * https://microsoft.github.io/debug-adapter-protocol/specification
 */
export class FakeDebugger implements DebugAdapter {
  asked: { command: string; args: Record<string, unknown> }[] = [];
  frames: DapFrame[] = IDLE;
  variables: DapVariable[] = [];
  /** What a command answers in place of its own, or how it fails. */
  answers: Record<string, (args: Record<string, unknown>) => unknown> = {};
  running = true;
  private heard = new Set<(e: DebugEvent) => void>();
  private ids = 0;
  private go: (() => void) | undefined;
  private over: () => void = () => undefined;
  readonly ended = new Promise<void>((done) => {
    this.over = done;
  });
  closed = 0;

  /** The commands asked, in order. */
  get commands() {
    return this.asked.map((a) => a.command);
  }
  last(command: string) {
    return this.asked.findLast((a) => a.command === command)?.args;
  }

  tell(event: string, body: object = {}) {
    for (const heard of [...this.heard]) heard({ event, body });
  }
  /** The app stops, with these calls on its main thread. */
  stop(body: object, frames: DapFrame[] = [ownFrameAt('total(_:)', 'Cart.swift', 31)]) {
    this.running = false;
    this.frames = frames;
    this.tell('stopped', { threadId: 1, allThreadsStopped: true, ...body });
  }
  /** The app's process ends. */
  exit() {
    this.tell('exited', { exitCode: 0 });
    this.tell('terminated');
    this.over();
  }
  /** The debugger's own process ends, with no word of the app. */
  die() {
    this.over();
  }

  listen(heard: (e: DebugEvent) => void) {
    this.heard.add(heard);
    return () => this.heard.delete(heard);
  }

  async request(command: string, args: object = {}, timeoutMs = 1_000): Promise<unknown> {
    const given = args as Record<string, unknown>;
    this.asked.push({ command, args: given });
    const own = this.answers[command];
    const late = new Promise((_, no) =>
      setTimeout(
        () => no(new DeviceError('TIMEOUT', `no answer to ${command}`)),
        timeoutMs,
      ).unref(),
    );
    return Promise.race([own ? own(given) : this.answer(command, given), late]);
  }

  private async answer(command: string, args: Record<string, unknown>): Promise<unknown> {
    switch (command) {
      case 'attach': {
        for (const module of MODULES) this.tell('module', { reason: 'new', module });
        const configured = new Promise<void>((go) => {
          this.go = go;
        });
        this.tell('initialized');
        await configured;
        this.running = false;
        this.tell('stopped', { threadId: 1, reason: 'exception', description: 'signal SIGSTOP' });
        return undefined;
      }
      case 'configurationDone':
        this.go?.();
        return undefined;
      case 'pause':
        // asynchronous, as the app stops when its threads have
        setTimeout(() => {
          this.running = false;
          this.tell('stopped', { threadId: 1, reason: 'exception', description: 'signal SIGSTOP' });
        }, 1);
        return undefined;
      case 'continue':
        this.running = true;
        this.frames = IDLE;
        return { allThreadsContinued: true };
      case 'next':
      case 'stepIn':
      case 'stepOut':
        setTimeout(() => this.stop({ reason: 'step', description: 'step over' }), 1);
        return undefined;
      case 'threads':
        return {
          threads: [
            { id: 1, name: 'Thread 1 Queue: com.apple.main-thread (serial)' },
            { id: 2, name: 'com.apple.uikit.eventfetch-thread' },
          ],
        };
      case 'stackTrace':
        return { stackFrames: args.threadId === 1 ? this.frames : IDLE };
      case 'scopes':
        return {
          scopes: [
            { name: 'Locals', presentationHint: 'locals', variablesReference: 1 },
            { name: 'Globals', variablesReference: 2 },
          ],
        };
      case 'variables':
        return { variables: args.variablesReference === 1 ? this.variables : [] };
      case 'setBreakpoints':
        return this.placed(
          args,
          (b) => `${(args.source as { name: string }).name}:${b.line as number}`,
        );
      case 'setFunctionBreakpoints':
        return this.placed(args, (b) => b.name as string);
      case 'disconnect':
        this.over();
        return undefined;
      default:
        return {};
    }
  }

  private placed(args: Record<string, unknown>, named: (b: Record<string, unknown>) => string) {
    return {
      breakpoints: (args.breakpoints as Record<string, unknown>[]).map((b) => {
        const at = CODE[named(b)];
        const id = ++this.ids;
        return at
          ? {
              id,
              verified: true,
              line: at.line,
              source: { name: at.file, path: `/src/Shop/${at.file}` },
            }
          : { id, verified: false };
      }),
    };
  }

  close() {
    this.closed++;
    this.over();
    return Promise.resolve();
  }
}

export const fakeTarget = (adapter: DebugAdapter): DebugTarget => ({
  app: 'com.example.shop',
  pid: 4_242,
  adapter,
  attach: { pid: 4_242 },
  attachMs: 1_000,
  own: (path) => path.includes('/Shop.app/'),
  throws: { swift_throw: 1, objc_throw: 8 },
});
