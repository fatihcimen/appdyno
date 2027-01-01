import { homedir } from 'node:os';
import { join, parse } from 'node:path';
import {
  DeviceQueue,
  kindOf,
  listAll,
  noneListed,
  readState,
  reportProgress,
  stateDir,
  thisOwner,
  writeState,
  NEEDS,
  type Device,
  type DeviceProvider,
  type ScreenElement,
  nextStep,
} from '@appdyno/core';
import { DEFAULT_TRACE_LIMIT_GB } from '@appdyno/perf';
import { z } from 'zod';
import { endSession, endSessions, leftHere, sweep, type Taken } from './leftovers.js';
import { anotherDevice, letGo } from './replaced.js';
import { inputGuard, mayTouch } from './apps-guard.js';
import { checkCloud } from './cloud.js';
import { WAIT_MS, WINDOW, type ContextOptions, type Person } from './context-options.js';
import { DeviceOpener } from './device-open.js';
import { noticePerson } from './mirror/notice.js';
import { unlockInCall } from './passcode.js';
import { APP_ID, checkApp, checkLaunch, hiding, notAllowed, type Policy } from './policy.js';
import { Holdings } from './holdings.js';
import { isPoolName } from './pool.js';
import { Session } from './session.js';
import { refused, ToolError } from './tool.js';

const Saved = z.object({
  serial: z.string(),
  app: z.string().optional(),
  shown: z.array(z.custom<ScreenElement>()).optional(),
  lastActionAt: z.number().optional(),
  /** The app a command launched or installed with none selected, which the next command means. */
  last: z.object({ app: z.string(), launched: z.boolean() }).optional(),
});

/** What makes a launch start the app itself, a running one stopped first. */
const FRESH_STARTS = ['restart', 'args', 'env', 'language', 'probe'] as const;
type FreshStart = (typeof FRESH_STARTS)[number];

/** The server's devices: the sessions opened so far and which one tools act on by default. */
export class ServerContext {
  private readonly sessions = new Map<string, Session>();

  /** The device use_device selected: what a call that names none acts on. */
  private chosen: string | undefined;

  /** The device the call being served acts on: the one it named, else the selected one. Set, it selects. */
  get currentSerial(): string | undefined {
    return this.holdings.callDevice ?? this.chosen;
  }

  set currentSerial(serial: string | undefined) {
    this.chosen = serial;
  }

  /** The device use_device selected, whatever device the call being served named. */
  get selection(): string | undefined {
    return this.chosen;
  }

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
    this.hide = hiding(this.policy.secrets);
    this.person = options.person ?? {};
    const remember = options.storage?.remember;
    this.saved = remember ? readState(remember, Saved) : undefined;
  }

  /** These texts are not shown back until the returned function is called. */
  readonly hide: (values: string[]) => () => void;

  private readonly saved: z.infer<typeof Saved> | undefined;

  /** What traces and heap dumps may take on this Mac, in GB. */
  get traceLimitGb(): number {
    return this.options.storage?.traceLimitGb ?? DEFAULT_TRACE_LIMIT_GB;
  }

  /** Where measurements and their raw outputs are stored (this machine only), read when asked as the state folder is. */
  get measurementsDir(): string {
    return this.options.storage?.measurements ?? join(stateDir(), 'measurements');
  }

  /**
   * Baselines and budgets, under the project (committable). A server at the disk's root, as the hub opened from the Dock,
   * has no project there, and the root takes no folder: the home folder's, as a server started there keeps them.
   */
  get perfDir(): string {
    const cwd = process.cwd();
    return (
      this.options.storage?.perf ??
      process.env.APPDYNO_PERF_DIR ??
      join(cwd === parse(cwd).root ? homedir() : cwd, '.appdyno/perf')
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

  /** The one check of what may be driven: a device let in by another of its names passes by its serial. */
  checkDevice(serial: string) {
    if (!this.allowed(serial)) throw notAllowed(serial);
    checkCloud(this.policy, this.providers, serial);
  }

  /** The devices of every driver that could list them: a refusal only where none is listed and a driver could not say. */
  async devices() {
    const { listed, failed } = await listAll(this.providers);
    if (!listed.length && failed.length) throw noneListed(failed);
    return listed;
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
    const saved = this.saved?.serial === this.selected ? this.saved?.app : undefined;
    const wanted = app ?? this.options.app ?? saved;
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
    const [serial, s] = await this.open(asked, app, share, launching);
    this.currentSerial = serial;
    this.holdings.mark();
    return s;
  }

  /**
   * Opens `asked` beside the default device and holds it by the name `as`, which a call's `device` takes; the first
   * device held is the default, where the server was started on none. With no name it is held by its serial alone, as a
   * call's `device` holds one at its first use, and selects nothing: a call's device does not change the default.
   */
  async hold(as: string | undefined, asked: string, app?: string, share = false): Promise<Session> {
    const [serial, s] = await this.open(
      as ? this.holdings.nameable(as, asked) : asked,
      app,
      share,
      undefined,
      as,
    );
    if (as) this.holdings.name(as, asked, serial);
    if (as && !this.chosen && !this.options.device) this.chosen = serial;
    this.holdings.mark();
    return s;
  }

  /** The serial and session of `asked`, opened where none is; `key`: what a pool name's lease is kept by. */
  private async open(
    asked: string,
    app: string | undefined,
    share: boolean,
    launching: string | undefined,
    key = asked,
  ) {
    const serial = isPoolName(asked) ? await this.holdings.pooled(asked, share, key) : asked;
    const was = await this.openOn(serial);
    this.checkDevice(serial);
    app ??= was.app;
    if (app) checkApp(this.policy, app);
    let s = was.s;
    if (!s) {
      // calls come in parallel: the first opens the device, the others wait for it
      const start =
        this.opening.get(serial) ??
        this.start(serial, app, share, launching).finally(() => this.opening.delete(serial));
      this.opening.set(serial, start);
      s = await start;
    }
    if (app) s.select(app);
    return [serial, s] as const;
  }

  private readonly opening = new Map<string, Promise<Session>>();

  /** What this context holds of the devices: claims, leases and names. */
  readonly holdings = new Holdings(this, this.sessions);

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
  get queued(): ReadonlyMap<string, number> {
    return this.holdings.queued;
  }

  /** A free device of the pool name `asked`, held for this context: a device of its own each time, waited for in line. */
  lease(asked: string): Promise<string> {
    return this.holdings.lease(asked);
  }

  private async start(
    serial: string,
    app: string | undefined,
    share: boolean,
    launching: string | undefined,
  ) {
    const saved = this.saved?.serial === serial ? this.saved : undefined;
    await this.holdings.claim(serial, share);
    const tool = this.options.tool ?? 'appdyno';
    // a holder's first call, once it holds the device: one that never says it made a call keeps none
    if (this.options.claims) this.holdings.called(serial);
    const owner = this.options.storage?.remember ? undefined : thisOwner(tool);
    const s: Session = new Session(
      // a replay, a test run and a survey ask for a session outside any op
      await this.opener
        .open(serial, launching, app ?? this.options.app ?? saved?.app)
        .catch((e: unknown) => {
          // what this context held for it, by a claim or a lease, goes with it
          this.holdings.letGo(serial);
          return refused(e);
        }),
      app ?? this.options.app ?? saved?.app,
      owner,
      inputGuard(this.policy),
      (what) => noticePerson(this, s.device, what),
      () =>
        unlockInCall(this.policy, s.device, tool === WINDOW).catch((e: unknown) => {
          // the saved one did not open it: the person is who can
          noticePerson(this, s.device, 'a passcode');
          throw e;
        }),
      mayTouch(this.policy),
    );
    if (saved) s.carryOver(saved);
    this.identities.set(serial, await s.device.identity?.().catch(() => undefined));
    this.sessions.set(serial, s);
    if (owner) this.leftovers.set(serial, await sweep(this, s));
    return s;
  }

  /** What the start of a session put back or could not, by device. */
  readonly leftovers = new Map<string, Taken>();

  /** The device each session opened on, as `Device.identity` says it. */
  private readonly identities = new Map<string, string | undefined>();

  /**
   * The session of `serial`, while the device behind the serial is the one it opened on. Another one's session goes, as
   * an AVD's booted on the port of one that ended: nothing of it is this device's, and its app is the next one's.
   */
  private async openOn(serial: string): Promise<{ s?: Session; app?: string; anew?: true }> {
    const s = this.sessions.get(serial);
    if (s && this.options.claims) this.holdings.called(serial);
    const was = this.identities.get(serial);
    const now = s && (await anotherDevice(s, was));
    if (!s || !now || was === undefined) return { s };
    this.sessions.delete(serial);
    this.leftovers.delete(serial);
    // let in by an AVD's name, which the device behind the serial no longer has
    this.allowedAs.delete(serial);
    await letGo(this, s, was, now);
    return { anew: true, ...(s.appId && { app: s.appId }) };
  }

  /** Who holds a device, when this server keeps to claims. */
  heldBy(serial: string) {
    return this.options.claims ? this.holdings.holderOf(serial) : undefined;
  }

  /**
   * The end of a session: conditions it changed go back (a command line's stay until asked). Of the devices in
   * `handedOff`, another process puts back what is kept on disk once this one has gone.
   */
  async end(handedOff: string[] = []): Promise<string[]> {
    if (this.options.storage?.remember) return [];
    return endSessions(this, [...this.sessions.values()], handedOff);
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
    s.device.close(true);
    this.sessions.delete(serial);
    this.holdings.letGo(serial);
    if (this.chosen === serial) this.chosen = undefined;
    return taken;
  }

  /** The device in use or named, known with nothing opened: a pool name is none until it is leased. */
  get selected(): string | undefined {
    const named = this.options.device;
    if (this.currentSerial || !isPoolName(named))
      return this.currentSerial ?? named ?? this.saved?.serial;
    return this.holdings.leasedFor(named);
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
    const on = serial ?? this.currentSerial;
    if (on === undefined) return this.use(await this.defaultSerial(), undefined, false, launching);
    const { s, app, anew } = await this.openOn(on);
    if (s) return s;
    if (serial) return this.use(serial, app, false, launching);
    // a device the call named may have gone since it was named; another behind its serial, or a selected one whose
    // start failed, opens again
    if (!anew && on === this.holdings.callDevice) throw this.holdings.notHeld(on);
    return (await this.open(on, app, false, launching))[1];
  }

  /** The device a call means when it names none. Opens nothing, but for a pool name's lease. */
  async defaultSerial(): Promise<string> {
    if (this.selected) return this.holdings.given(this.selected, this.saved?.serial);
    if (isPoolName(this.options.device)) return this.holdings.pooled(this.options.device, false);
    const { listed, failed } = await listAll(this.providers).catch(refused);
    // a phone of a device service is driven only by its name
    const ready = listed.filter((d) => d.ready && d.state !== 'cloud' && this.allowed(d.serial));
    const [only, other] = ready;
    if (only && !other) return only.serial;
    if (failed.length && !listed.some((d) => this.allowed(d.serial)))
      return refused(noneListed(failed));
    if (!only)
      throw new ToolError(
        `no connected device this server may drive (${nextStep('list_devices', {}, 'appdyno devices')})`,
        'DEVICE_GONE',
        'manage_simulator list names the simulators and emulators it can start, and boot starts one; a phone is joined by its cable',
      );
    throw new ToolError(
      `more than one device this server may drive: ${ready.map((d) => `${d.serial} (${[kindOf(d), d.model].filter(Boolean).join(', ')})`).join('; ')}`,
      'INVALID_ARGUMENT',
      `pick one: ${ready.map((d) => nextStep('use_device', { device: d.serial }, `--device ${d.serial}`)).join(' or ')}`,
    );
  }

  /** The session tools act on by default, where one is open: nothing is opened to tell. */
  get openSession(): Session | undefined {
    return this.currentSerial ? this.sessions.get(this.currentSerial) : undefined;
  }

  close() {
    const s = this.chosen ? this.sessions.get(this.chosen) : undefined;
    const remember = this.options.storage?.remember;
    if (s && remember) {
      writeState(remember, {
        serial: s.device.serial,
        ...(s.appId && { app: s.appId }),
        ...(s.lastApp && { last: s.lastApp }),
        ...(s.shown && { shown: s.shown }),
        ...(s.lastActionAt && { lastActionAt: s.lastActionAt }),
      });
    }
    for (const x of this.sessions.values()) x.device.close(true);
    this.opener.close();
    this.holdings.letGoAll();
  }
}
