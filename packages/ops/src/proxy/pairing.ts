import { randomBytes, timingSafeEqual } from 'node:crypto';
import { plainAddress } from './reach.js';

/** How long the code a QR gives is good for. */
export const CODE_MS = 10 * 60_000;
/** 128 bits, as 22 characters of a URL. */
const CODE_BYTES = 16;

/**
 * Whom appdyno's proxy takes on a network address for one iPhone, in place of `--proxy-client`: none at first, then the
 * address of the first request that brings the one-time code the Mac app's QR gives. A code is good once, for
 * `CODE_MS`, and the next one made takes its place. A scan from another address pairs that one instead.
 */
export class Pairing {
  private code: { value: string; until: number } | undefined;

  constructor(
    public client?: string,
    private readonly now = Date.now,
  ) {}

  /** A new code, the last one good no more: as a URL carries it, and until when it is good. */
  fresh() {
    this.code = {
      value: randomBytes(CODE_BYTES).toString('base64url'),
      until: this.now() + CODE_MS,
    };
    return { ...this.code };
  }

  /** Until when the code made last is good, while it is unused. */
  get until() {
    return this.code?.until;
  }

  /** Whether `code` is the good one: then it is used, and `from` is the one address taken. */
  take(code: string | null | undefined, from: string | undefined) {
    const at = plainAddress(from);
    const held = this.code;
    if (!held || !code || !at || this.now() > held.until) return false;
    const given = Buffer.from(code);
    const kept = Buffer.from(held.value);
    if (given.length !== kept.length || !timingSafeEqual(given, kept)) return false;
    this.code = undefined;
    this.client = at;
    return true;
  }

  /** Whether a connection from `from` is the paired iPhone's. */
  allows(from: string | undefined) {
    const at = plainAddress(from);
    return at !== undefined && at === this.client;
  }

  unpair() {
    this.client = undefined;
  }
}
