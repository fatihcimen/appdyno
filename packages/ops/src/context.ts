import { join } from 'node:path';
import {
  DeviceQueue,
  kindOf,
  must,
  readState,
  reportProgress,
  stateDir,
  thisOwner,
  writeState,
  NEEDS,
  type Device,
  type DeviceProvider,
  type ScreenElement,
} from '@appdyno/core';
import { DEFAULT_TRACE_LIMIT_GB } from '@appdyno/perf';
import { z } from 'zod';
import { holder, release } from './claims.js';
import { endSession, leftHere, sweep, type Taken } from './leftovers.js';
import { inputGuard } from './apps-guard.js';
import { WAIT_MS, type ContextOptions, type Person } from './context-options.js';
import { DeviceOpener } from './device-open.js';
import { noticePerson } from './mirror/notice.js';
import { APP_ID, byPerson, checkApp, checkLaunch, type Policy } from './policy.js';
import { claimNamed, isPoolName, leasePool } from './pool.js';
import { Session } from './session.js';
import { refused, ToolError } from './tool.js';

const Saved = z.object({
  serial: z.string(),
  app: z.string().optional(),
  shown: z.array(z.custom<ScreenElement>()).optional(),
  lastActionAt: z.number().optional(),
});

/** The server's devices: the sessions opened so far and which one tools act on by default. */
/** What makes a launch start the app itself, a running one stopped first. */
const FRESH_STARTS = ['restart', 'args', 'env', 'language', 'probe'] as const;
type FreshStart = (typeof FRESH_STARTS)[number];

export class ServerContext {
  private readonly sessions = new Map<string, Session>();
  currentSerial: string | undefined;
  /** This client's calls that act, one at a time: two sent at once both aimed at the screen before either. */
  readonly acting = new DeviceQueue();

  /** Its own copy: a replay's secrets join the list for as long as it runs. */
  readonly policy: Policy;

  readonly person: Person;

  constructor(
    policy: Policy,
    /** Listed in this order; of those that handle a serial, the last one opens it. */
    readonly providers: DeviceProvider[],
    readonly options: ContextOptions = {},
  ) {
    this.policy = { ...policy, secrets: [...policy.secrets] };
    this.person = options.person ?? {};
    const remember = options.storage?.remember;
    this.saved = remember ? readState(remember, Saved) : undefined;
  }

  /** These texts are not shown back until the returned function is called. */
  hide(values: string[]) {
    const added = values.filter((v) => !this.policy.secrets.includes(v));
    this.policy.secrets.push(...added);
    return () => {
      for (const v of added) this.policy.secrets.splice(this.policy.secrets.indexOf(v), 1);
    };
  }

  private readonly saved: z.infer<typeof Saved> | undefined;

  /** What traces and heap dumps may take on this Mac, in GB. */
  get traceLimitGb(): number {
    return this.options.storage?.traceLimitGb ?? DEFAULT_TRACE_LIMIT_GB;
  }

  /** Where measurements and their raw outputs are stored (this machine only), read when asked as the state folder is. */
  get measurementsDir(): string {
    return this.options.storage?.measurements ?? join(stateDir(), 'measurements');
  }

  /** Baselines and budgets, under the project (committable). */
  get perfDir(): string {
    return (
      this.options.storage?.perf ??
      process.env.APPDYNO_PERF_DIR ??
      join(process.cwd(), '.appdyno/perf')
    );
  }

  allowed(serial: string) {
    return !this.policy.devices || this.policy.devices.test(serial) || this.allowedAs.has(serial);
  }

  /** Devices the allow list names by another name than their serial: a simulator's or an AVD's, or a model. */
  private readonly allowedAs = new Set<string>();

  /** A device the allow list lets in by one of its names, which its serial is then let in as. */
  allowAs(serial: string) {
    this.allowedAs.add(serial);
  }

  /** The one check of the allow list: a device let in by another of its names passes by its serial. */
  checkDevice(serial: string) {
    if (!this.allowed(serial))
      throw new ToolError(
        `${serial} is not allowed on this server`,
        'POLICY_DENIED',
        byPerson('by --allow-devices'),
      );
  }

  /** The devices of every provider. */
  async devices() {
    return (await Promise.all(this.providers.map((p) => p.list()))).flat();
  }

  /** What stands in the way of driving a listed device, and its fix; a read that fails says nothing. */
  async blockOf(d: { serial: string; state: string }) {
    const provider = this.providers.findLast((p) => p.handles(d.serial));
    const need = await provider?.need?.(d).catch(() => undefined);
    return need && { need, ...NEEDS[need] };
  }

  /** Driver objects on their way to a session. */
  private readonly opener = new DeviceOpener((serial) => this.deviceFor(serial));

  /**
   * What a first call on a selected device needs, started in the background: a simulator's helpers took about 400 ms of a
   * server's first read and 200 of its first touch, and its runner seconds of what needs it. A device this server may not
   * drive is left for its call to refuse.
   */
  warm(serial: string) {
    if (this.sessions.has(serial) || !this.allowed(serial)) return;
    // what another process holds, its runner with it, is left to it until a call here says otherwise
    const other = this.heldBy(serial);
    if (other && other.pid !== process.pid) return;
    this.opener.warm(serial, this.options.app ?? this.saved?.app);
  }

  /** Whether `app` runs before a launch of it, asked before the launch that began alongside a start; unknown: undefined. */
  ranBeforeLaunch(s: Session, app: string): Promise<boolean | undefined> {
    return this.opener.ranBeforeLaunch(s, app);
  }

  /**
   * The session a launch runs on; when it is the first call, the app starts alongside the agent. A launch in a
   * language, a restart or one with arguments starts the app itself: what began alongside would be left for the next
   * launch, which took it for its own and started nothing. An app named as a person calls it is looked up on the device
   * first, and starts after.
   */
  async sessionToLaunch(app: string | undefined, how: Partial<Record<FreshStart, unknown>> = {}) {
    if (app !== undefined && !APP_ID.test(app)) return this.session();
    const wanted = app ?? this.options.app ?? this.saved?.app;
    const itself = FRESH_STARTS.some((k) => how[k] !== undefined && how[k] !== false);
    return this.session(
      undefined,
      itself ? undefined : wanted && checkLaunch(this.policy, checkApp(this.policy, wanted)),
    );
  }

  /**
   * Opens `asked` (starting its agent) and makes it the default device: a serial, or a pool name, which is a free device
   * of the pool leased for this context. `launching`: the app a first call goes on to launch.
   */
  async use(asked: string, app?: string, share = false, launching?: string): Promise<Session> {
    const serial = isPoolName(asked) ? await this.pooled(asked, share) : asked;
    this.checkDevice(serial);
    if (app) checkApp(this.policy, app);
    let s = this.sessions.get(serial);
    if (!s) {
      // calls come in parallel: the first opens the device, the others wait for it
      const start =
        this.opening.get(serial) ??
        this.start(serial, app, share, launching).finally(() => this.opening.delete(serial));
      this.opening.set(serial, start);
      s = await start;
    }
    if (app) s.select(app);
    this.currentSerial = serial;
    return s;
  }

  private readonly opening = new Map<string, Promise<Session>>();

  /** The devices this context holds: each let go once, and one it shares is not its to let go. */
  private readonly held = new Set<string>();

  private letGo(serial: string) {
    if (this.held.delete(serial)) release(serial);
    for (const [asked, leased] of this.leased) if (leased === serial) this.leased.delete(asked);
  }

  /** What a wait for a device says: in a call's progress, and to a person on the command line. */
  readonly say = (line: string) => {
    reportProgress(line);
    this.options.say?.(line);
  };

  /** How long a wait for a free pool device, or for the host to measure on, lasts. */
  get waitsMs(): number {
    return this.options.waitMs ?? this.options.defaultWaitMs ?? WAIT_MS;
  }

  /** How long the lease of each device waited in line, where it did. */
  readonly queued = new Map<string, number>();

  /** The device leased for a pool name, by that name, while it is held: the same one each time it is asked. */
  private readonly leased = new Map<string, string>();

  private readonly leasing = new Map<string, Promise<string>>();

  private pooled(asked: string, share: boolean): Promise<string> {
    if (share)
      throw new ToolError(
        'share is for a device named by its serial: a pool name leases a free one',
        'INVALID_ARGUMENT',
        'leave out share',
      );
    const had = this.leased.get(asked);
    if (had) return Promise.resolve(had);
    // calls come in parallel: the first leases, the others wait for it
    const leasing =
      this.leasing.get(asked) ??
      this.lease(asked)
        .then((serial) => {
          this.leased.set(asked, serial);
          return serial;
        })
        .finally(() => this.leasing.delete(asked));
    this.leasing.set(asked, leasing);
    return leasing;
  }

  /** A free device of the pool name `asked`, held for this context: a device of its own each time, waited for in line. */
  async lease(asked: string): Promise<string> {
    const { serial, queuedMs } = await leasePool(this, asked, {
      tool: this.options.tool ?? 'appdyno',
      how: this.options.claims?.how,
      waitMs: this.waitsMs,
      say: this.say,
    });
    this.held.add(serial);
    this.allowAs(serial);
    this.queued.set(serial, queuedMs);
    return serial;
  }

  private async start(
    serial: string,
    app: string | undefined,
    share: boolean,
    launching: string | undefined,
  ) {
    const saved = this.saved?.serial === serial ? this.saved : undefined;
    // a leased device is held already
    const holds =
      this.options.claims && !share && !this.options.claims.share && !this.held.has(serial);
    const tool = this.options.tool ?? 'appdyno';
    if (holds) {
      const queuedMs = await claimNamed(serial, {
        tool,
        how: this.options.claims?.how,
        waitMs: this.options.waitMs ?? 0,
        say: this.say,
      });
      if (queuedMs !== undefined) this.queued.set(serial, queuedMs);
      this.held.add(serial);
    }
    const owner = this.options.storage?.remember ? undefined : thisOwner(tool);
    const s = new Session(
      // a replay, a test run and a survey ask for a session outside any op
      await this.opener
        .open(serial, launching, app ?? this.options.app ?? saved?.app)
        .catch((e: unknown) => {
          // what this context held for it, by a claim or a lease, goes with it
          this.letGo(serial);
          return refused(e);
        }),
      app ?? this.options.app ?? saved?.app,
      owner,
      inputGuard(this.policy),
      (what) => noticePerson(this, s.device, what),
    );
    if (saved) s.carryOver(saved);
    this.sessions.set(serial, s);
    if (owner) this.leftovers.set(serial, await sweep(this, s));
    return s;
  }

  /** What the start of a session put back or could not, by device. */
  readonly leftovers = new Map<string, Taken>();

  /** Who holds a device, when this server keeps to claims. */
  heldBy(serial: string) {
    return this.options.claims ? holder(serial) : undefined;
  }

  /**
   * The end of a session: conditions it changed go back (a command line's stay until asked). Of the devices in
   * `handedOff`, another process puts back what is kept on disk once this one has gone.
   */
  async end(handedOff: string[] = []): Promise<string[]> {
    if (this.options.storage?.remember) return [];
    const failed: string[] = [];
    for (const [serial, s] of this.sessions)
      failed.push(...(await endSession(this, s, handedOff.includes(serial))).failed);
    return failed;
  }

  /** The devices on which this process left what outlives it, as a session's end would put back. */
  leftBehind(): string[] {
    if (this.options.storage?.remember) return [];
    return [...this.sessions].flatMap(([serial, s]) => (leftHere(s) ? [serial] : []));
  }

  /**
   * Its device is going away: what its session changed goes back while the device still answers, as at the session's
   * end, and its agent stops, as a runner left alive would boot a simulator again. What went back, or could not.
   */
  async forget(serial: string): Promise<Taken | undefined> {
    this.opener.drop(serial);
    const s = this.sessions.get(serial);
    if (!s) return undefined;
    const taken = this.options.storage?.remember ? undefined : await endSession(this, s);
    await s.device.stopAgent().catch(() => undefined);
    s.device.close();
    this.sessions.delete(serial);
    this.letGo(serial);
    if (this.currentSerial === serial) this.currentSerial = undefined;
    return taken;
  }

  /** The device in use or named, known with nothing opened: a pool name is none until it is leased. */
  get selected(): string | undefined {
    const named = this.options.device;
    if (this.currentSerial || !isPoolName(named))
      return this.currentSerial ?? named ?? this.saved?.serial;
    return this.leased.get(named);
  }

  /** A device's driver object, cold: nothing on the device has started. */
  deviceFor(serial: string): Device {
    this.checkDevice(serial);
    const provider = this.providers.findLast((p) => p.handles(serial));
    if (!provider)
      throw new ToolError(
        `no driver takes the device ${serial}`,
        'NOT_FOUND',
        'list_devices names the devices',
      );
    return provider.open(serial);
  }

  /** The session of `serial`, else the default device (the configured one, or the only allowed one). */
  async session(serial?: string, launching?: string): Promise<Session> {
    if (serial) return this.sessions.get(serial) ?? this.use(serial, undefined, false, launching);
    if (this.currentSerial)
      return must(this.sessions.get(this.currentSerial), 'the selected session');
    return this.use(await this.defaultSerial(), undefined, false, launching);
  }

  /** The device a call means when it names none. Opens nothing, but for a pool name's lease. */
  async defaultSerial(): Promise<string> {
    if (this.selected) return this.selected;
    if (isPoolName(this.options.device)) return this.pooled(this.options.device, false);
    const ready = (await this.devices().catch(refused)).filter(
      (d) => d.ready && this.allowed(d.serial),
    );
    const [only, other] = ready;
    if (only && !other) return only.serial;
    if (!only)
      throw new ToolError(
        'no connected device this server may drive (list_devices)',
        'DEVICE_GONE',
        'manage_simulator list names the simulators and emulators it can start, and boot starts one; a phone is joined by its cable',
      );
    throw new ToolError(
      `more than one device this server may drive: ${ready.map((d) => `${d.serial} (${[kindOf(d), d.model].filter(Boolean).join(', ')})`).join('; ')}`,
      'INVALID_ARGUMENT',
      `pick one with use_device: ${ready.map((d) => `device "${d.serial}"`).join(' or ')}`,
    );
  }

  /** The session tools act on by default, where one is open: nothing is opened to tell. */
  get openSession(): Session | undefined {
    return this.currentSerial ? this.sessions.get(this.currentSerial) : undefined;
  }

  close() {
    const s = this.openSession;
    const remember = this.options.storage?.remember;
    if (s && remember) {
      writeState(remember, {
        serial: s.device.serial,
        ...(s.appId && { app: s.appId }),
        ...(s.shown && { shown: s.shown }),
        ...(s.lastActionAt && { lastActionAt: s.lastActionAt }),
      });
    }
    for (const x of this.sessions.values()) x.device.close();
    this.opener.close();
    for (const serial of [...this.held]) this.letGo(serial);
  }
}
