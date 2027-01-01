import { AsyncLocalStorage } from 'node:async_hooks';
import { callClient, listAll } from '@appdyno/core';
import { calledOn, holder, markClaim, release } from './claims.js';
import { servicesOf } from './cloud.js';
import type { ServerContext } from './context.js';
import { deviceNamed } from './device-names.js';
import { claimNamed, isPoolName, leasePool, sharedPool } from './pool.js';
import { wakePooled } from './pool-make.js';
import type { Session } from './session.js';
import { refused, ToolError } from './tool.js';

/** The most devices a session holds: each is a device another agent cannot have. */
export const MOST_HELD = 4;

/** What a context holds of the devices: each claimed or leased once, each let go once, and the names they were given. */
export class Holdings {
  /** The devices this context claimed: each let go once, and one it shares is not its to let go. */
  private readonly claimed = new Set<string>();

  /** How long the lease or claim of each device waited in line, where it did. */
  readonly queued = new Map<string, number>();

  /** How long each device a lease booted took, from asking until it could be driven. */
  readonly booted = new Map<string, number>();

  /**
   * The device leased for a pool name, by the name given with `as`, else by the pool name, while it is held: the same one
   * each time it is asked.
   */
  private readonly leased = new Map<string, string>();

  /** The names given with `as`, one a device: the device each holds, and what was asked for it. */
  private readonly names = new Map<string, { serial: string; asked: string }>();

  private readonly leasing = new Map<string, Promise<string>>();

  /** The device the call being served named with `device`, by its serial. */
  private readonly call = new AsyncLocalStorage<string>();

  constructor(
    private readonly ctx: ServerContext,
    /** The context's sessions, by serial: the devices it holds. */
    private readonly sessions: ReadonlyMap<string, Session>,
  ) {}

  private waiter(waitMs: number) {
    return {
      tool: this.ctx.options.tool ?? 'appdyno',
      how: this.ctx.options.claims?.how,
      waitMs,
      say: this.ctx.say,
    };
  }

  /** The device leased for a pool name, where one is. */
  leasedFor(asked: string): string | undefined {
    return this.leased.get(asked);
  }

  /** The device of a pool name for this context, by `key`: leased the first time it is asked, the same one after. */
  pooled(asked: string, share: boolean, key = asked): Promise<string> {
    if (share) throw sharedPool();
    const had = this.leased.get(key);
    if (had) return Promise.resolve(had);
    // calls come in parallel: the first leases, the others wait for it
    const leasing =
      this.leasing.get(key) ??
      this.lease(asked)
        .then((serial) => {
          this.leased.set(key, serial);
          return serial;
        })
        .finally(() => this.leasing.delete(key));
    this.leasing.set(key, leasing);
    return leasing;
  }

  /** The device a name given with `as` holds, and what was asked for it. */
  named(as: string) {
    return this.names.get(as);
  }

  /** The name given to `serial` with `as`, where it has one. */
  nameOf(serial: string): string | undefined {
    for (const [as, n] of this.names) if (n.serial === serial) return as;
    return undefined;
  }

  /** What a line of an answer about `serial` leads with where this context holds several devices: its name, else it. */
  readonly lineName = (serial: string) =>
    this.sessions.size > 1 ? (this.nameOf(serial) ?? serial) : undefined;

  /**
   * What `as` may hold, asked for `asked`: a name holds one device, the same one asked again, and is no pool name nor
   * another held device's serial.
   */
  nameable(as: string, asked: string): string {
    const had = this.names.get(as);
    if (
      had ? asked === had.asked || asked === had.serial : !this.sessions.has(as) && !isPoolName(as)
    )
      return had?.serial ?? asked;
    throw new ToolError(
      had
        ? `${as} holds ${had.serial} already`
        : `${as} is a ${isPoolName(as) ? 'pool name' : "held device's serial"}`,
      'INVALID_ARGUMENT',
      'give it another name',
    );
  }

  /** Refuses a device past the most a session holds, naming those held: one held already is asked again freely. */
  roomFor(asked: string, as?: string) {
    if (this.sessions.size < MOST_HELD || this.sessions.has(asked)) return;
    if (as ? this.names.has(as) : this.leased.has(asked)) return;
    throw new ToolError(
      `this session holds ${MOST_HELD} devices, the most it may: ${this.list()}`,
      'INVALID_ARGUMENT',
      "a tool's device acts on one of those",
    );
  }

  /** The serial of a device this context holds, by its serial or the name it was given with `as`. */
  heldSerial(said: string): string | undefined {
    const serial = this.sessions.has(said) ? said : this.names.get(said)?.serial;
    return serial && this.sessions.has(serial) ? serial : undefined;
  }

  /** The device the call being served named, where it named one. */
  get callDevice(): string | undefined {
    return this.call.getStore();
  }

  /**
   * The device use_device is asked for, as it takes one: by any name it answers to where it is not held, let in by the
   * allow list, and with room for it in this session.
   */
  async asked(device: string, as?: string): Promise<string> {
    const asked =
      this.heldSerial(device) ??
      (isPoolName(device) ? device : await deviceNamed(this.ctx, device));
    this.roomFor(asked, as);
    return asked;
  }

  /**
   * The serial of the `selected` device: one the server or the command line was started with is found by any name
   * use_device takes, and goes by its serial from then on. What the last command `saved` is a serial already, and so is
   * one that is listed; where no driver can list, it is taken for one, as its own driver says what is wrong.
   */
  async given(selected: string, saved: string | undefined): Promise<string> {
    const { options } = this.ctx;
    if (selected !== options.device || selected === saved || this.sessions.has(selected))
      return selected;
    const listed = await this.ctx.devices().catch(() => undefined);
    if (!listed) return selected;
    if (this.ctx.policy.devices || !listed.some((d) => d.serial === selected))
      options.device = await deviceNamed(this.ctx, selected);
    return options.device;
  }

  /**
   * The serial a call's `device` names: a held device's, by its serial or the name it was held by, else a connected
   * device's by its serial. Any other is refused, naming those held. Opens nothing.
   */
  async reach(said: string): Promise<string> {
    const serial = this.heldSerial(said);
    if (serial) return serial;
    const { listed, unread } = await listAll(this.ctx.providers).catch(refused);
    // a phone of a device service is listed by nothing until it is in use
    if (listed.some((d) => d.serial === said) || servicesOf(this.ctx.providers, said)) return said;
    const why = unread(said);
    if (why) return refused(why);
    throw this.notHeld(said);
  }

  /** First uses one after another: two sent at once are counted against the most a session holds one at a time. */
  private firstUses: Promise<unknown> = Promise.resolve();

  /**
   * `serial`, which `reach` gave, held: one not held yet is held from its first use on, as use_device holds one with
   * as, and refused as use_device refuses it. It selects nothing: the selected device, or none, stays so.
   */
  async holdOn(serial: string): Promise<void> {
    if (this.sessions.has(serial)) return;
    const held = this.firstUses.then(async () => {
      if (!this.sessions.has(serial)) await this.ctx.hold(undefined, await this.asked(serial));
    });
    this.firstUses = held.catch(() => undefined);
    await held;
  }

  /**
   * `fn` on the device a call's `device` names, by its serial or the name it was held by: what `fn` calls, deep as it
   * goes, finds that device's session. A connected one not held is held on this first use; any other is refused, naming
   * those held, and nothing is opened.
   */
  async onDevice<T>(said: string, fn: () => Promise<T>): Promise<T> {
    const serial = await this.reach(said);
    await this.holdOn(serial);
    this.ctx.checkDevice(serial);
    return this.call.run(serial, fn);
  }

  /** The refusal of a device this context does not hold. */
  notHeld(said: string) {
    return new ToolError(
      `no device here is held as ${said}; held: ${this.list()}`,
      'NOT_FOUND',
      'list_devices gives the serials of those connected; use_device holds one, and as names it',
    );
  }

  /** Whether this context holds `serial`, with the name it was given with `as`. */
  held(serial: string): { as?: string } | undefined {
    if (!this.sessions.has(serial)) return undefined;
    const as = this.nameOf(serial);
    return as ? { as } : {};
  }

  /** The devices this context holds, by name and serial, the default one marked. */
  list() {
    const named = (serial: string) => {
      const as = this.nameOf(serial);
      return `${as ? `${as}: ${serial}` : serial}${serial === this.ctx.selection ? ' (default)' : ''}`;
    };
    return [...this.sessions.keys()].map(named).join('; ') || 'none';
  }

  /** `serial` held by the name `as`, its earlier name gone. */
  name(as: string, asked: string, serial: string) {
    this.unname(serial);
    this.names.set(as, { serial, asked });
  }

  private unname(serial: string) {
    for (const [as, n] of this.names) if (n.serial === serial) this.names.delete(as);
  }

  /** A free device of the pool name `asked`, held for this context: a device of its own each time, waited for in line. */
  async lease(asked: string): Promise<string> {
    const { serial, queuedMs, bootMs } = await leasePool(
      this.ctx,
      asked,
      this.waiter(this.ctx.waitsMs),
    );
    this.claimed.add(serial);
    this.ctx.allowAs(serial);
    this.queued.set(serial, queuedMs);
    if (bootMs !== undefined) this.booted.set(serial, bootMs);
    return serial;
  }

  /** The serials a device is claimed by: a phone reached by the network is claimed by the one it has on its cable too. */
  private claimedAs(serial: string) {
    const cable = this.ctx.providers.findLast((p) => p.handles(serial))?.onCable?.(serial);
    return cable ? [cable, serial] : [serial];
  }

  /** Who holds a device, by either of a phone's serials. */
  holderOf(serial: string) {
    const [first, ...rest] = this.claimedAs(serial).map((name) => holder(name));
    return first ?? rest.find((h) => h !== undefined);
  }

  /** A call was made on a device: its claim says when. */
  called(serial: string) {
    for (const name of this.claimedAs(serial)) calledOn(name);
  }

  /** `serial` claimed for a session about to open, unless this server shares it or leased it already. */
  async claim(serial: string, share: boolean) {
    const { claims } = this.ctx.options;
    if (!claims || share || claims.share || this.claimed.has(serial)) return;
    const taken: string[] = [];
    const waited: number[] = [];
    for (const name of this.claimedAs(serial)) {
      const w = this.waiter(this.ctx.options.waitMs ?? 0);
      const queuedMs = await claimNamed(name, w).catch((e: unknown) => {
        for (const had of taken) release(had);
        throw e;
      });
      taken.push(name);
      if (queuedMs !== undefined) waited.push(queuedMs);
    }
    if (waited.length > 0)
      this.queued.set(
        serial,
        waited.reduce((a, b) => a + b),
      );
    this.claimed.add(serial);
    // claimed first, so that two who name it boot it once
    const bootMs = await wakePooled(this.ctx, serial).catch((e: unknown) => {
      this.letGo(serial);
      throw e;
    });
    if (bootMs !== undefined) this.booted.set(serial, bootMs);
  }

  /** Each device this context claimed says on its claim the name it is held by, that it is the selected one, and by whom. */
  mark() {
    const said = callClient();
    const client = said && (this.ctx.person.clientNamed?.(said) ?? said);
    for (const serial of this.claimed)
      for (const name of this.claimedAs(serial))
        markClaim(name, {
          as: this.nameOf(serial),
          selected: serial === this.ctx.selection,
          client,
        });
  }

  /** What this context held of `serial`, by a claim, a lease or a name, goes. */
  letGo(serial: string) {
    if (this.claimed.delete(serial)) for (const name of this.claimedAs(serial)) release(name);
    for (const [key, leased] of this.leased) if (leased === serial) this.leased.delete(key);
    this.unname(serial);
  }

  letGoAll() {
    for (const serial of [...this.claimed]) this.letGo(serial);
  }
}
