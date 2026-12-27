/** How long a host an iPhone refused the certificate for passes through before it is tried again, at first and at most. */
const WAIT_MS = 5_000;
const MOST_MS = 60_000;

/**
 * Hosts whose app took no certificate of the capture's: their connections pass through, read by their host alone. For
 * good, where the app that refused is what it is. A paired iPhone refuses every host till its person turns on the full
 * trust of the certificate, which they do while the capture runs: so till a first request is read (`trusted`) each host
 * is tried again after a wait, twice as long each time, and from then on every one is, once more.
 */
export class Passing {
  private readonly hosts = new Map<string, { until: number; waitMs: number }>();

  constructor(
    private trusted: boolean,
    private readonly waitMs = WAIT_MS,
    private readonly now = Date.now,
  ) {}

  has(host: string) {
    const h = this.hosts.get(host);
    return h !== undefined && (this.trusted || this.now() < h.until);
  }

  /** The app refused the certificate for that host; the connections it had opened at once are refused as one. */
  refused(host: string) {
    const was = this.hosts.get(host);
    const now = this.now();
    if (was && now < was.until) return;
    const waitMs = was ? Math.min(was.waitMs * 2, MOST_MS) : this.waitMs;
    this.hosts.set(host, { until: now + waitMs, waitMs });
  }

  /** A request came inside a TLS connection that ended here: the certificate is trusted. */
  taken() {
    if (this.trusted) return;
    this.trusted = true;
    this.hosts.clear();
  }
}
