/** How long after a mirror gave up its device is opened anew, longer each time in a row, and the last from then on. */
const WAITS_MS = [30_000, 60_000, 120_000, 300_000];
/** A picture that stood this long ended the row: a device that shows one and loses it each time still waits longer. */
const STOOD_MS = 60_000;

/**
 * Brings back the device that stands in the hub's window after its mirror gave up: a mirror tries ten times in half a
 * minute and then stops, and whoever comes back to the window an hour later found it so. As the device is listed again,
 * or a person looks at its window again, at once; else after a while.
 */
export class RoomReturns {
  private readonly waits = new Map<string, NodeJS.Timeout>();
  /** The times in a row each gave up. */
  private readonly row = new Map<string, number>();
  private readonly liveSince = new Map<string, number>();
  private ready = new Set<string>();

  /** `stands`: whether the window shows a device alone; `open`: opens it anew, as its Try Again does. */
  constructor(
    private readonly stands: (serial: string) => boolean,
    private readonly open: (serial: string) => void,
  ) {}

  gaveUp(serial: string) {
    if (!this.stands(serial)) return;
    const live = this.liveSince.get(serial);
    this.liveSince.delete(serial);
    if (live !== undefined && Date.now() - live >= STOOD_MS) this.row.delete(serial);
    const times = this.row.get(serial) ?? 0;
    this.row.set(serial, times + 1);
    clearTimeout(this.waits.get(serial));
    const ms = WAITS_MS[Math.min(times, WAITS_MS.length - 1)];
    const timer = setTimeout(() => this.again(serial), ms);
    timer.unref();
    this.waits.set(serial, timer);
  }

  live(serial: string) {
    this.stopWaiting(serial);
    if (!this.liveSince.has(serial)) this.liveSince.set(serial, Date.now());
  }

  /** The devices that are ready now: one that was not at the last list has come back. */
  listed(ready: string[]) {
    const before = this.ready;
    this.ready = new Set(ready);
    for (const serial of this.waits.keys())
      if (this.ready.has(serial) && !before.has(serial)) this.again(serial);
  }

  /** A person looks at the window of a device again. */
  looked(serial: string) {
    if (this.waits.has(serial)) this.again(serial);
  }

  end() {
    for (const serial of this.waits.keys()) this.stopWaiting(serial);
  }

  private stopWaiting(serial: string) {
    clearTimeout(this.waits.get(serial));
    this.waits.delete(serial);
  }

  private again(serial: string) {
    this.stopWaiting(serial);
    if (this.stands(serial)) this.open(serial);
  }
}
