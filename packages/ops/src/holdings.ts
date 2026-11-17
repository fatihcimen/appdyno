import { release } from './claims.js';
import type { ServerContext } from './context.js';
import { claimNamed, leasePool, sharedPool } from './pool.js';

/** What a context holds of the devices: each claimed or leased once, each let go once. */
export class Holdings {
  /** The devices this context claimed: each let go once, and one it shares is not its to let go. */
  private readonly claimed = new Set<string>();

  /** How long the lease or claim of each device waited in line, where it did. */
  readonly queued = new Map<string, number>();

  /** The device leased for a pool name, by that name, while it is held: the same one each time it is asked. */
  private readonly leased = new Map<string, string>();

  private readonly leasing = new Map<string, Promise<string>>();

  constructor(private readonly ctx: ServerContext) {}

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

  /** The device of a pool name for this context: leased the first time it is asked, the same one after. */
  pooled(asked: string, share: boolean): Promise<string> {
    if (share) throw sharedPool();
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
    const { serial, queuedMs } = await leasePool(this.ctx, asked, this.waiter(this.ctx.waitsMs));
    this.claimed.add(serial);
    this.ctx.allowAs(serial);
    this.queued.set(serial, queuedMs);
    return serial;
  }

  /** `serial` claimed for a session about to open, unless this server shares it or leased it already. */
  async claim(serial: string, share: boolean) {
    const { claims } = this.ctx.options;
    if (!claims || share || claims.share || this.claimed.has(serial)) return;
    const queuedMs = await claimNamed(serial, this.waiter(this.ctx.options.waitMs ?? 0));
    if (queuedMs !== undefined) this.queued.set(serial, queuedMs);
    this.claimed.add(serial);
  }

  /** What this context held of `serial`, by a claim or a lease, goes. */
  letGo(serial: string) {
    if (this.claimed.delete(serial)) release(serial);
    for (const [asked, leased] of this.leased) if (leased === serial) this.leased.delete(asked);
  }

  letGoAll() {
    for (const serial of [...this.claimed]) this.letGo(serial);
  }
}
