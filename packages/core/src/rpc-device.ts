import {
  DeviceError,
  ERROR_TRAITS,
  Settle,
  type ActParams,
  type ActResult,
  type Hello,
  type Method,
  type Modifier,
  type ParamsOf,
  type Platform,
  type Point,
  type ResultOf,
  type TextResult,
  type Tree,
} from '@appdyno/protocol';
import { agentEnded, agentMet } from './agent-hosts.js';
import { noteOnDevice, throwIfCancelled } from './call.js';
import { must } from './must.js';
import { pastPasscode } from './passcode-span.js';
import { TIMEOUTS, type ActOptions, type TreeOptions } from './device.js';
import { DeviceQueue } from './queue.js';
import type { RpcClient } from './rpc.js';
import { buildScreen, type PlatformScreen, type Screen } from './screen/index.js';
import { afterTimeout } from './stuck.js';

/**
 * Stuck restarts in a row, with no call answered between, before the agent is left as it is, on every platform: a
 * screen that holds every new agent as it held the last made a loop of them (a runner's start, then 15 s of nothing,
 * 13 times).
 */
const STUCK_RESTARTS = 2;
const STUCK_WHY = 'stuck: a call and a quick look after it went unanswered, so it was restarted';

/**
 * How much longer than its own time a call is waited for while its agent answers a ping: on a hosted Mac a read of an
 * app just launched went unanswered past its 15 s, the quick look after it waited behind it, and the runner was
 * restarted as stuck, a start of 40 to 70 s there. A call that runs past both is taken for stuck.
 */
const LATE_MS = TIMEOUTS.read;

/** The failure of an action that left for the device: unless an agent refused it first, it may have come after the touch. */
export function failedAfterSending(e: unknown): never {
  if (e instanceof DeviceError && !e.unsent && ERROR_TRAITS[e.code].touch !== 'refused first')
    e.sent = true;
  throw e;
}

/** Read-only requests every agent takes: each driver adds its own to them. */
export const RETRY_SAFE: readonly Method[] = [
  'tree.get',
  'screenshot',
  'app.foreground',
  'clipboard.get',
];

const closedHere = () => new DeviceError('AGENT_UNAVAILABLE', 'the connection was closed');

/** The touches and keys every device words as one `act`. */
export abstract class DeviceActions {
  abstract act(action: ActParams, opts?: ActOptions): Promise<ActResult>;

  tap(p: Point, opts?: ActOptions) {
    return this.act({ kind: 'tap', x: p.x, y: p.y }, opts);
  }
  longPress(p: Point, durationMs = 800, opts?: ActOptions) {
    return this.act({ kind: 'longPress', x: p.x, y: p.y, durationMs }, opts);
  }
  swipe(from: Point, to: Point, durationMs = 300, opts?: ActOptions) {
    return this.act({ kind: 'swipe', from, to, durationMs }, opts);
  }
  key(key: string, opts?: ActOptions, modifiers: Modifier[] = []): Promise<ActResult> {
    return this.act({ kind: 'key', key, ...(modifiers.length > 0 && { modifiers }) }, opts);
  }
}

/**
 * A device driven through its on-device agent: every command has a timeout, commands never overlap,
 * failures are typed DeviceErrors. A platform's driver says how to connect and how to read.
 */
export abstract class RpcDevice extends DeviceActions {
  abstract readonly platform: Platform;
  abstract readonly serial: string;
  abstract readonly platformScreen: PlatformScreen;
  protected rpc: RpcClient | undefined;
  private connecting: Promise<RpcClient> | undefined;
  protected helloInfo: Hello | undefined;
  protected readonly queue = new DeviceQueue();
  /** Whether the last connect started a new agent (a cold start), for measurements. */
  lastStartWasCold = false;

  get agentUp() {
    return !!this.rpc && !this.rpc.closed;
  }

  /** Read-only requests are retried once on a fresh connection when the agent went away. */
  protected abstract readonly retrySafe: ReadonlySet<Method>;
  /**
   * Starts or finds the agent, ready for the commands of this device. `keptBy`: what the hosts of this Mac keep that agent
   * by, where it is not the serial, as a phone's one agent is on its cable and by the network.
   */
  protected abstract startAgent(): Promise<{
    rpc: RpcClient;
    hello: Hello;
    started: boolean;
    keptBy?: string;
  }>;
  /** What the last start said the agent is kept by. */
  private keptBy: string | undefined;
  /** An agent whose work lane stays stuck: stopped, so the next call starts a new one. */
  /** Ends an agent stuck on a job; what held it up, where the device can tell. */
  protected abstract restartStuck(rpc: RpcClient): Promise<string | undefined>;
  private stuckInARow = 0;
  /** Why the agent was last taken as gone here, for the line that says another took its place. */
  private goneWhy: string | undefined;
  abstract tree(opts?: TreeOptions): Promise<Tree>;

  /** Whether the device can be asked to `wait`; where not, the caller polls. */
  // oxlint-disable-next-line typescript/class-literal-property-style -- a simulator's own reads its state
  protected get waits() {
    return true;
  }

  waitChange = async (since: string | undefined, timeoutMs: number) => {
    if (!this.waits) return undefined;
    const { result } = await this.call(
      'wait',
      { ...(since && { since }), timeoutMs },
      TIMEOUTS.read + timeoutMs,
    );
    return { sig: result.sig, ...(result.tree && { tree: result.tree }) };
  };

  /** Connects (starting the agent when needed); the agent's hello. */
  async open(): Promise<Hello> {
    await this.queue.run(() => this.ensure());
    return must(this.helloInfo, "the agent's hello");
  }

  get hello(): Hello | undefined {
    return this.helloInfo;
  }

  /** The app a first call will launch, on its way while the device opens: each takes about as long. */
  private alongside: { pkg: string; began: Promise<boolean> } | undefined;

  launchAlongside(pkg: string) {
    const began = this.startAlongside(pkg);
    began.catch(() => undefined);
    this.alongside = { pkg, began };
  }

  /** Begins the app's launch, where nothing can go wrong for that; false: `launch` does it. */
  protected startAlongside(_pkg: string): Promise<boolean> {
    return Promise.resolve(false);
  }

  /** Whether the launch that began alongside was this app's; `launch` takes it up once. */
  protected async launchedAlongside(pkg: string): Promise<boolean> {
    const was = this.alongside;
    this.alongside = undefined;
    return was?.pkg === pkg ? was.began : false;
  }

  private closedForGood = false;

  /** Counts `close`: what began before one must not connect, as nothing would then close that connection. */
  private closes = 0;

  private async connect() {
    const closes = this.closes;
    const { rpc, hello, started, keptBy } = await this.startAgent();
    if (closes !== this.closes) {
      rpc.close();
      throw closedHere();
    }
    this.rpc = rpc;
    this.helloInfo = hello;
    this.lastStartWasCold = started;
    this.keptBy = keptBy;
    agentMet(keptBy ?? this.serial, hello.pid, this.goneWhy);
    this.goneWhy = undefined;
    return rpc;
  }

  /** Whether an agent is on its way up. */
  protected get agentStarting() {
    return this.connecting !== undefined;
  }

  protected ensure(): Promise<RpcClient> {
    if (this.rpc && !this.rpc.closed) return Promise.resolve(this.rpc);
    if (this.closedForGood) return Promise.reject(closedHere());
    // one that closed while nothing was asked of it: why the next is another (this process lets go of it by `close`)
    if (this.rpc) this.goneWhy ??= this.rpc.closedWhy;
    this.connecting ??= this.connect().finally(() => (this.connecting = undefined));
    return this.connecting;
  }

  protected async call<M extends Method>(method: M, params: ParamsOf<M>, timeoutMs: number) {
    const closes = this.closes;
    // no read, picture or touch of another call while the saved passcode is typed: its own go by `callNow`
    await pastPasscode(this.serial);
    return this.queue.run(() => this.callNow(method, params, timeoutMs, closes));
  }

  /** As `call`, for the saved passcode's own: they go while every other call waits for its span. */
  protected callInSpan<M extends Method>(
    method: M,
    params: ParamsOf<M>,
    timeoutMs: number = TIMEOUTS.action,
  ) {
    return this.queue.run(() => this.callNow(method, params, timeoutMs));
  }

  /** The agent's method, for one already in the queue. */
  protected async callNow<M extends Method>(
    method: M,
    params: ParamsOf<M>,
    timeoutMs: number,
    closes = this.closes,
  ) {
    await this.beforeCall(method, params);
    let rpc: RpcClient | undefined;
    try {
      if (closes !== this.closes) throw closedHere();
      // an agent takes seconds to start, a runner a minute: none for a call that was ended meanwhile
      throwIfCancelled(method);
      rpc = await this.ensure();
      const answer = await this.ask(rpc, method, params, timeoutMs);
      this.stuckInARow = 0;
      return answer;
    } catch (e) {
      // no connection to lose: a start that failed takes as long again, for the same answer
      if (!this.connectionLost(e, rpc))
        throw await afterTimeout(e, rpc, (stuck) => this.restartOrLeave(stuck));
      // closed here is not lost: a connection that dropped is worth a new one, and this one was let go
      if (closes !== this.closes) throw e;
      this.goneWhy ??= (e as Error).message;
      if (!this.retrySafe.has(method)) throw e;
      this.rpc = undefined;
      const answer = await this.ask(await this.ensure(), method, params, timeoutMs);
      // an agent that answers, on a new connection too, is no longer stuck
      this.stuckInARow = 0;
      return answer;
    }
  }

  /** The agent's answer, waited for `LATE_MS` past its time while the agent lives, and said where it took that. */
  private async ask<M extends Method>(
    rpc: RpcClient,
    method: M,
    params: ParamsOf<M>,
    timeoutMs: number,
  ) {
    const began = Date.now();
    const answer = await rpc.call(method, params, { timeoutMs, lateMs: LATE_MS });
    const ms = Date.now() - began;
    if (ms > timeoutMs) {
      const line = `the device was slow: ${method} took ${(ms / 1000).toFixed(1)} s, past its ${String(timeoutMs / 1000)} s, and was waited for as its agent was still at it`;
      noteOnDevice(this.serial, line);
      process.stderr.write(`${this.serial}: ${line}\n`);
    }
    return answer;
  }

  private restartOrLeave(rpc: RpcClient): Promise<string | undefined | { left: string }> {
    if (this.stuckInARow >= STUCK_RESTARTS)
      return Promise.resolve({
        left: `the last ${this.stuckInARow} restarts in a row each got stuck as well, so this one would too`,
      });
    this.stuckInARow++;
    this.goneWhy = STUCK_WHY;
    // the other hosts of this agent lose it with no word: they read why where they find another in its place
    agentEnded(this.keptBy ?? this.serial, this.helloInfo?.pid, STUCK_WHY);
    return this.restartStuck(rpc);
  }

  private connectionLost(e: unknown, had: RpcClient | undefined) {
    return !!had && e instanceof DeviceError && e.code === 'AGENT_UNAVAILABLE';
  }

  /** What a platform checks of a call before it goes, and may refuse: nothing here. */
  protected beforeCall(_method: Method, _params: unknown): Promise<void> {
    return Promise.resolve();
  }

  /** The screen with stable refs. */
  async read(appId?: string): Promise<Screen> {
    return buildScreen(await this.tree(), { port: this.platformScreen, ...(appId && { appId }) });
  }

  /** The agent's `act`, for one already in the queue; `extraMs` is what the action itself takes. */
  protected async actNow(action: ActParams, opts: ActOptions, extraMs: number): Promise<ActResult> {
    const settle = opts.settle === false ? undefined : Settle.parse(opts.settle ?? {});
    const { result } = await this.callNow(
      'act',
      {
        action,
        ...(settle && { settle }),
        read: opts.read ?? 'none',
        ...(opts.before && { before: opts.before }),
        ...(opts.pidOf && { pidOf: opts.pidOf }),
      },
      TIMEOUTS.action + (settle?.maxMs ?? 0) + extraMs,
    ).catch(failedAfterSending);
    return result;
  }

  /** Types into the focused field (or the field at `at`, tapped first); `replace` sets its whole text. */
  async typeText(
    text: string,
    opts: {
      at?: Point;
      replace?: boolean;
      submit?: boolean;
      secret?: boolean;
      ready?: Promise<unknown>;
      focusTimeoutMs?: number;
    } & ActOptions = {},
  ): Promise<TextResult> {
    // the agent touches the field and types in one call
    await opts.ready;
    const settle = opts.settle === false ? undefined : Settle.parse(opts.settle ?? {});
    const { result } = await this.call(
      'text.set',
      {
        text,
        replace: opts.replace ?? false,
        submit: opts.submit ?? false,
        ...(opts.secret && { secret: true }),
        ...(opts.at && { at: opts.at }),
        ...(opts.focusTimeoutMs !== undefined && { focusTimeoutMs: opts.focusTimeoutMs }),
        ...(settle && { settle }),
        read: opts.read ?? 'none',
        ...(opts.pidOf && { pidOf: opts.pidOf }),
      },
      TIMEOUTS.text + (settle?.maxMs ?? 0),
    ).catch(failedAfterSending);
    return result;
  }

  async screenshot(
    opts: ParamsOf<'screenshot'> = {},
  ): Promise<{ meta: ResultOf<'screenshot'>; data: Buffer }> {
    const r = await this.call('screenshot', opts, TIMEOUTS.screenshot);
    if (!r.binary) throw new DeviceError('INTERNAL', 'the screenshot came without its image');
    return { meta: r.result, data: r.binary };
  }

  async foreground(): Promise<string | undefined> {
    return (await this.call('app.foreground', {}, TIMEOUTS.read)).result.pkg;
  }

  /** Past the queue: an agent answers a ping at once, whatever it is doing, and the time it took is what counts. */
  async wallClock(): Promise<number> {
    const { result } = await (await this.ensure()).call('ping', {}, { timeoutMs: TIMEOUTS.read });
    return result.atMs;
  }

  async setClipboard(text: string) {
    await this.call('clipboard.set', { text }, TIMEOUTS.action);
  }
  async getClipboard(): Promise<string | undefined> {
    return (await this.call('clipboard.get', {}, TIMEOUTS.action)).result.text;
  }

  /** 0 portrait, 1 landscape (90°), 2 upside down, 3 landscape (270°); the rotation stays frozen. */
  async setOrientation(rotation: 0 | 1 | 2 | 3, kept = false) {
    await this.call('orientation.set', { rotation, ...(kept && { kept }) }, TIMEOUTS.action);
  }

  /** Closes the connection; what runs on the device stays for the next host. */
  close(forGood = false) {
    this.closedForGood ||= forGood;
    this.closes++;
    this.rpc?.close();
    this.rpc = undefined;
  }

  /**
   * The connection goes once what was asked of it is done, and the next ask connects again: an agent that no host
   * drives lets go of what it holds, as Android's one UI automation.
   */
  rest() {
    return this.queue.run(() => {
      this.rpc?.close();
      this.rpc = undefined;
      return Promise.resolve();
    });
  }
}

/** A position a device can be told it is at, or a refusal. */
export function assertLatLon(lat: number, lon: number) {
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
    throw new DeviceError('INVALID_ARGUMENT', 'latitude/longitude out of range');
}
