import { DeviceError } from '@appdyno/protocol';
import { notAttached, shakeHands, stopIn } from './attach.js';
import { Breakpoints, isLine } from './breakpoints.js';
import {
  framesOf,
  ownFrame,
  type DapFrame,
  type DebugFrame,
  type DebugModule,
  type DebugThread,
} from './frames.js';
import { lineBefore } from './line-before.js';
import { isPause, stopOf, unreadBy, type StopBody } from './stops.js';
import type {
  DebugAt,
  DebugBreakpoint,
  DebugLimits,
  DebugLook,
  DebugStacks,
  DebugStep,
  DebugStop,
  DebugTarget,
} from './types.js';
import { typeText, valueText, type DapVariable, type FieldsOf } from './value.js';
import type { DebugEvent } from './wire.js';

const LIMITS = { firstMs: 5_000, holdMs: 10 * 60_000, answerMs: 20_000, stepMs: 10_000 };
/** As many calls of a stack as say where it is, and variables as one reads. */
const FRAMES = 64;
const VARIABLES = 40;

const STEPS: Record<DebugStep, string> = { over: 'next', into: 'stepIn', out: 'stepOut' };

/**
 * One app with a debugger on it, whichever its adapter: attached once and kept, as the attach is what takes seconds.
 * Every way out lets the app run on. One ask at a time, as an answer may stop the app and let it go.
 */
export class Debugger {
  /** Where the app stands: none while it runs. */
  stop: DebugStop | undefined;
  /** Why it is no longer debugged, once it is not. */
  over: string | undefined;
  private readonly breaks: Breakpoints;
  private readonly modules = new Map<string, DebugModule>();
  private readonly listeners = new Set<() => void>();
  /** Told of the next stop, a pause's among them. */
  private waiting: (() => void)[] = [];
  /** Why the condition of the breakpoint just met could not be evaluated, as the debugger says beside the stop. */
  private unread = '';
  /** The app stands still, at a stop of its own or one asked for. */
  private still = false;
  /** Its last stop being read, which says only at its end whether the app stays there. */
  private meeting: Promise<void> = Promise.resolve();
  private last: Promise<unknown> = Promise.resolve();
  private hold: NodeJS.Timeout | undefined;
  /** Set while the app stands still from the attach: nobody may be left to ask, as the command that wanted it ended. */
  private first: NodeJS.Timeout | undefined;
  private ending: Promise<void> | undefined;

  private constructor(
    private readonly target: DebugTarget,
    private readonly limits: Required<DebugLimits>,
  ) {
    this.breaks = new Breakpoints(
      (command, args) => this.request(command, args),
      Object.keys(target.throws),
    );
  }

  get app() {
    return this.target.app;
  }
  get pid() {
    return this.target.pid;
  }
  get breakpoints(): DebugBreakpoint[] {
    return this.breaks.list;
  }

  /** Attaches: the app stands still from here to its first ask, which lets it run on. */
  static async attach(target: DebugTarget, limits: DebugLimits = {}) {
    const d = new Debugger(target, { ...LIMITS, ...limits });
    try {
      await d.start();
      d.first = setTimeout(() => void d.begin().catch(() => undefined), d.limits.firstMs).unref();
      return d;
    } catch (e) {
      await d.end('it never attached');
      throw notAttached(e, target);
    }
  }

  private async start() {
    const { adapter } = this.target;
    adapter.listen((e) => this.told(e));
    void adapter.ended.then(() => this.end('the debugger ended by itself', false));
    await shakeHands(this.target, this.nextStop(), this.limits.answerMs);
  }

  /** Lets an app just attached to run on, where no ask has. */
  private async begin() {
    if (this.first) await this.asked(async () => this.first && this.runOn(1));
  }

  /** Told of each stop, and of the end. What it returns stops that. */
  onChange(heard: () => void) {
    this.listeners.add(heard);
    return () => this.listeners.delete(heard);
  }

  /** Every thread's stack, the main one first: the app is stopped for the moment that takes. */
  stacks(): Promise<DebugStacks> {
    return this.asked(() =>
      this.stood(async () => {
        const { threads } = (await this.request('threads')) as {
          threads: { id: number; name: string }[];
        };
        // the debugger numbers the main thread first, whatever its name says
        const read = threads.map(async ({ id, name }, i): Promise<DebugThread> => {
          const main = i === 0;
          return { id, name: main ? 'main' : name, main, frames: await this.framesFor(id) };
        });
        return { threads: await Promise.all(read) };
      }),
    );
  }

  breakAt(b: DebugAt): Promise<DebugBreakpoint> {
    return this.asked(async () => {
      const placed = await this.stood(() => this.breaks.add(b));
      if (placed) return placed;
      // a breakpoint that no code will meet would be waited for in vain
      throw new DeviceError(
        'NOT_FOUND',
        `no code of ${this.app} at ${b.at}`,
        isLine(b.at)
          ? 'give the file by its name alone and a line that does something, of the source this app was built from'
          : 'give a function by its bare name, as total or Cart.total, or a file and line, as Cart.swift:31',
      );
    });
  }

  /** Takes one away, by the words it was set by, or all. */
  clear(at?: string): Promise<void> {
    return this.asked(async () => {
      const there = this.breakpoints.map((b) => b.at);
      if (at !== undefined && !there.includes(at))
        throw new DeviceError(
          'NOT_FOUND',
          `no breakpoint at ${at}`,
          there.length > 0 ? `there are: ${there.join(', ')}` : undefined,
        );
      if (there.length > 0) await this.stood(() => this.breaks.remove(at));
    });
  }

  /** The app's stop, now or within `ms`: none where it runs on. */
  async waitStop(ms: number): Promise<DebugStop | undefined> {
    this.touch();
    await this.begin();
    const end = Date.now() + ms;
    while (!this.stop && !this.over && Date.now() < end) {
      let late: NodeJS.Timeout | undefined;
      const stopListening: (() => void)[] = [];
      await Promise.race([
        new Promise<void>((go) => stopListening.push(this.onChange(go))),
        new Promise((go) => (late = setTimeout(go, end - Date.now()))),
      ]);
      clearTimeout(late);
      for (const stop of stopListening) stop();
    }
    return this.stop;
  }

  /** What a call of the stopped thread holds: the nearest of the app's own, unless `index` names one. */
  look(index?: number): Promise<DebugLook> {
    return this.asked(async () => {
      const frame = this.frameAt(index);
      const { scopes } = (await this.request('scopes', { frameId: frame.id })) as {
        scopes: { name: string; presentationHint?: string; variablesReference: number }[];
      };
      const local = scopes.filter((s) =>
        /^(locals|arguments)$/i.test(s.presentationHint ?? s.name),
      );
      const held = await Promise.all(
        local.map((s) => this.fields(s.variablesReference, VARIABLES)),
      );
      const variables = await Promise.all(
        held.flat().map(async (v) => ({
          name: v.name,
          ...(v.type && { type: typeText(v.type) }),
          value: await valueText(v, this.fields),
        })),
      );
      return { frame, variables };
    });
  }

  /** An expression's value, by the app's own code run in it: what it changes stays changed. */
  evaluate(expression: string, index?: number) {
    return this.asked(async () => {
      const { result, type, variablesReference } = (await this.request('evaluate', {
        expression,
        frameId: this.frameAt(index).id,
        // never `repl`: lldb takes its own commands there, one of which runs a shell on this Mac
        context: 'watch',
      })) as { result: string; type?: string; variablesReference: number };
      const v: DapVariable = { name: '', value: result, variablesReference, ...(type && { type }) };
      return { ...(type && { type: typeText(type) }), value: await valueText(v, this.fields) };
    });
  }

  /** The next stop, a line on or elsewhere: none where the step has not ended in its time, as over a call that waits. */
  step(how: DebugStep): Promise<DebugStop | undefined> {
    return this.asked(async () => {
      const { thread } = this.stopped();
      const moved = this.moves(STEPS[how], thread);
      const next = this.waitStop(this.limits.stepMs);
      await moved;
      return next;
    });
  }

  /** Lets the app run on. From a crash that is without its debugger: with it, it would stop there again for ever. */
  async go(): Promise<{ letGo: boolean }> {
    const crash = await this.asked(async () => {
      const { why, thread } = this.stopped();
      if (why !== 'fatal') await this.runOn(thread);
      return why === 'fatal';
    });
    if (crash) await this.detach();
    return { letGo: crash };
  }

  detach() {
    return this.end('let go');
  }

  private stopped() {
    if (this.stop) return this.stop;
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `${this.app} runs: it stands at no breakpoint`,
      'set one, and drive the app to it',
    );
  }

  private frameAt(index?: number): DebugFrame {
    const { frames } = this.stopped();
    const frame = index === undefined ? (ownFrame(frames) ?? frames[0]) : frames[index];
    if (frame) return frame;
    throw new DeviceError('NOT_FOUND', `no frame ${index ?? 0}: the stack has ${frames.length}`);
  }

  private readonly fields: FieldsOf = async (variablesReference, count) => {
    const { variables } = (await this.request('variables', {
      variablesReference,
      start: 0,
      count,
    })) as { variables: DapVariable[] };
    return variables.slice(0, count);
  };

  private async framesFor(threadId: number) {
    const { stackFrames } = (await this.request('stackTrace', { threadId, levels: FRAMES })) as {
      stackFrames: DapFrame[];
    };
    return Promise.all(
      framesOf(stackFrames, this.modules).map(async (f, i) => {
        const given = stackFrames[i];
        if (!given || !f.own || f.bare || f.line !== undefined) return f;
        return { ...f, ...(await lineBefore(given, i, (c, args) => this.request(c, args))) };
      }),
    );
  }

  /** One ask after another, and the time a stop may last anew from each. */
  private asked<T>(ask: () => Promise<T>): Promise<T> {
    const mine = this.last.then(() => {
      if (this.over)
        throw new DeviceError(
          this.over === 'the app ended' ? 'APP_NOT_RUNNING' : 'CANCELLED',
          `${this.app} is no longer debugged: ${this.over}`,
          'ask again: that attaches anew, once it runs',
        );
      this.touch();
      return ask();
    });
    this.last = mine.catch(() => undefined);
    return mine;
  }

  private request(command: string, args: object = {}) {
    return this.answered(command, this.target.adapter.request(command, args, this.limits.answerMs));
  }

  /** A debugger that does not answer is ended: what it holds the app for will not come. */
  private async answered<T>(command: string, answer: Promise<T>) {
    try {
      return await answer;
    } catch (e) {
      // one already ending waits for this very answer
      if (!this.over && e instanceof DeviceError && e.code === 'TIMEOUT')
        await this.end(`the debugger did not answer ${command}, and was ended`, false);
      throw e;
    }
  }

  /** `ask` with the app standing still, and running after where it ran before. */
  private async stood<T>(ask: () => Promise<T>): Promise<T> {
    await this.meeting;
    if (!this.still) {
      const still = this.nextStop();
      await this.request('pause', { threadId: 1 });
      await this.answered('pause', stopIn(this.limits.answerMs, still));
    }
    try {
      return await ask();
    } finally {
      // a breakpoint may have been met as it was paused: the app stays at that one
      if (!this.stop && !this.over) await this.runOn(1);
    }
  }

  private nextStop() {
    return new Promise<void>((go) => this.waiting.push(go));
  }

  private runsOn() {
    clearTimeout(this.first);
    this.first = undefined;
    // the time a stop may last is over with the stop, and no reason to let a running app go
    clearTimeout(this.hold);
    this.still = false;
    this.stop = undefined;
  }

  private runOn(threadId: number) {
    return this.moves('continue', threadId);
  }

  /** Lets the app go from where it stands, where it still does if the debugger refuses that. */
  private async moves(command: string, threadId: number) {
    const { still, stop } = this;
    this.runsOn();
    try {
      await this.request(command, { threadId });
    } catch (e) {
      if (!this.over && !this.still) {
        this.still = still;
        this.stop = stop;
        this.touch();
        this.changed();
      }
      throw e;
    }
  }

  private told({ event, body }: DebugEvent) {
    if (event === 'module') this.loaded(body as { module?: Record<string, string> });
    else if (event === 'stopped') this.meeting = this.met(body as StopBody).catch(() => undefined);
    else if (event === 'output') this.unread = unreadBy(this.unread, body as { output?: string });
    else if (event === 'exited' || event === 'terminated') void this.end('the app ended');
  }

  private loaded({ module: m }: { module?: Record<string, string> }) {
    if (!m?.id) return;
    this.modules.set(m.id, {
      name: m.name ?? '?',
      own: this.target.own(m.path ?? ''),
      symbols: m.symbolStatus === 'Symbols loaded.',
    });
  }

  /** The app stopped: where it was asked to, for whoever asked, or of its own, which is told once its stack is read. */
  private async met(b: StopBody) {
    this.still = true;
    this.unread = '';
    if (!isPause(b)) {
      const thread = b.threadId ?? 1;
      const frames = await this.framesFor(thread);
      const stop = await stopOf(
        b,
        frames,
        this.breaks.hit(b.hitBreakpointIds),
        this.target.throws,
        () => this.thrown(thread),
      );
      if (!stop) {
        // a pause under way has its stop in this one, and lets the app run on itself
        if (this.waiting.length === 0) return this.runOn(thread);
      } else this.stop = { ...stop, what: stop.what + this.unread };
    }
    for (const go of this.waiting.splice(0)) go();
    if (!this.stop) return;
    this.touch();
    this.changed();
  }

  /** What an exception said, where the adapter tells. */
  private async thrown(threadId: number) {
    const info = (await this.request('exceptionInfo', { threadId }).catch(() => ({}))) as {
      details?: { message?: string };
    };
    return info.details?.message;
  }

  /** A stop's time begins anew, as somebody asks about it. */
  private touch() {
    clearTimeout(this.hold);
    if (!this.stop) return;
    const { holdMs } = this.limits;
    this.hold = setTimeout(() => {
      void this.end(`nobody asked about the stop for ${Math.round(holdMs / 60_000)} min`);
    }, holdMs);
    this.hold.unref();
  }

  private changed() {
    for (const heard of [...this.listeners]) heard();
  }

  /** The end, once: the breakpoints out and the app running before the debugger goes, as one leaving it stopped may. */
  private end(why: string, answers = true): Promise<void> {
    return (this.ending ??= this.ended(why, answers));
  }

  private async ended(why: string, answers: boolean) {
    this.over = why;
    clearTimeout(this.hold);
    const { adapter } = this.target;
    const thread = this.stop?.thread ?? 1;
    const crashed = this.stop?.why === 'fatal';
    const gone = why === 'the app ended' || why === 'it never attached';
    if (answers && !gone)
      try {
        if (this.breakpoints.length > 0) await this.breaks.remove();
        if (this.still && !crashed) await this.request('continue', { threadId: thread });
        await this.request('disconnect');
      } catch {
        // one that no longer answers is ended by the close below, which lets the app run on too
      }
    this.runsOn();
    await adapter.close();
    for (const go of this.waiting.splice(0)) go();
    this.changed();
  }
}
