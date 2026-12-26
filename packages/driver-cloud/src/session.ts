import { callSignal, cancelled } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { mayHaveGone, refusalOf, saidIn, type CloudHttp } from './http.js';
import { textAt, type Wanted } from './service.js';
import { SessionOver, valueOf } from './webdriver.js';

/** Without a call this long the session is ended: its minutes are billed whether anything drives it or not. */
const IDLE_MS = 4 * 60_000;
/** A device is given in under a minute as a rule; `fetch` waits no longer than 300 s for an answer to begin. */
const START_MS = 280_000;
/** A command's own time and the way there and back: a full page source of a long screen takes seconds. */
const COMMAND_MS = 60_000;
/** An end and what it waits for before it fit in the 20 s a server's own end has. */
const END_MS = 8_000;
const MADE_MS = 10_000;

export type Running = {
  id: string;
  /** The app under test, as the session's own capabilities name it. */
  app: string | undefined;
  /** Its page at the service, with the video and the logs; the page of all sessions where the service tells none of one. */
  page: string;
};

/** A start with no answer: a session may run for it that nobody here knows the id of; `left` says where to end it. */
class Unheard extends DeviceError {
  constructor(
    e: DeviceError,
    readonly left: string,
  ) {
    super(e.code, `${e.message}; ${left}`, e.hint);
  }
}

/**
 * One device's session at its service, which is what costs money: none until a build is installed, one at a time, ended
 * after `idleMs` without a request, and never begun again by itself.
 */
export class CloudSession {
  private up: Running | undefined;
  private starting: Promise<Running> | undefined;
  /** A start asked for and not sent yet: an end that comes by then is its end too. */
  private asking: { ended?: string } | undefined;
  /** One being made as its end came: ended as soon as it is there, whether or not a call still waits for that. */
  private late: { made: Promise<unknown>; ended: Promise<string | undefined> } | undefined;
  private why = 'has no session yet';
  private inFlight = 0;
  private idle: NodeJS.Timeout | undefined;

  constructor(
    private readonly http: CloudHttp,
    private readonly device: Wanted,
    private readonly idleMs = IDLE_MS,
    private readonly madeMs = MADE_MS,
    private readonly startMs = START_MS,
  ) {}

  /** The session that runs now; the last one's page stays readable in `last`. */
  get running() {
    return this.up;
  }
  last: Running | undefined;

  get idleMinutes() {
    return Math.round(this.idleMs / 60_000);
  }

  /** A session with the uploaded `app` on it, the one before ended first. */
  async start(app: string): Promise<Running> {
    await this.end('was ended for a new one');
    const asking: { ended?: string } = {};
    this.asking = asking;
    await this.room();
    if (asking.ended) throw this.none(asking.ended);
    const starting = this.make(app);
    starting.catch(() => undefined);
    this.starting = starting;
    try {
      const made = await orCancelled(starting);
      if (this.starting !== starting) throw this.none();
      this.up = made;
      this.last = made;
      this.rest();
      return made;
    } catch (e) {
      // a client that stopped waiting does not stop the service, whose session would then run for nobody
      if (this.starting === starting) await this.end('was ended as it was starting');
      throw e;
    } finally {
      if (this.starting === starting) this.starting = undefined;
    }
  }

  /** Refuses at once where the plan has no room: the service would keep the call waiting in its queue. */
  private async room() {
    const { service } = this.http;
    const room = await this.http
      .rest('GET', service.room.url, { ms: END_MS })
      .then((a) => service.room.read(a))
      .catch((e: unknown) => {
        // a client that stopped waiting wants no session either
        if (
          e instanceof DeviceError &&
          ['PERMISSION_REQUIRED', 'OFFLINE', 'CANCELLED'].includes(e.code)
        )
          throw e;
        return undefined; // the start itself says what is wrong
      });
    if (room && room.allowed > 0 && room.running >= room.allowed)
      throw new DeviceError(
        'DEVICE_CLAIMED',
        `${service.name}: all ${room.allowed} parallel sessions of this account are in use`,
        `end one at ${service.dashboard}, or try again once one has ended`,
      );
  }

  private async make(app: string): Promise<Running> {
    const { service, account } = this.http;
    const unheard = (e: DeviceError) => new Unheard(e, this.mayRun('a session may run there'));
    const answer = await this.http
      .send('POST', `${service.hub}/session`, {
        body: {
          capabilities: {
            alwaysMatch: service.capabilities(this.device, app, account),
            firstMatch: [{}],
          },
        },
        ms: this.startMs,
        own: true,
      })
      .catch((e: unknown) => {
        throw mayHaveGone(e) ? unheard(e) : e;
      });
    const id = textAt(answer.body, 'value', 'sessionId');
    if (!id) {
      const e = refusalOf(service, answer.status, saidIn(answer.body) ?? 'no session came back');
      // a gateway's word that it waited no longer, and none of the service's
      throw [502, 504].includes(answer.status) ? unheard(e) : e;
    }
    const caps = ['value', 'capabilities'];
    const own = ['appPackage', 'bundleId', 'CFBundleIdentifier'].flatMap((n) => [n, `appium:${n}`]);
    return {
      id,
      app: own.map((name) => textAt(answer.body, ...caps, name)).find((v) => v !== undefined),
      page: (await this.pageOf(id)) ?? service.dashboard,
    };
  }

  private async pageOf(id: string) {
    const { page } = this.http.service;
    if (!page) return undefined;
    return this.http
      .rest('GET', page.url(id), { ms: END_MS, own: true })
      .then((a) => page.read(a))
      .catch(() => undefined);
  }

  /** A WebDriver command to the session, and its value. */
  async send(method: 'GET' | 'POST', path: string, body?: unknown, ms = COMMAND_MS) {
    const { up } = this;
    if (!up) throw this.none();
    clearTimeout(this.idle);
    this.inFlight++;
    try {
      return valueOf(
        await this.http.send(method, `${this.http.service.hub}/session/${up.id}/${path}`, {
          ...(body !== undefined && { body }),
          ms,
        }),
      );
    } catch (e) {
      if (!(e instanceof SessionOver)) throw e;
      if (this.up === up) {
        this.over(`was ended by ${this.http.service.name}: ${e.message}`);
        // the server on the phone says so in Appium's own words, and Appium's session may run on without it
        const ended = this.close(up);
        this.leaves({ made: ended, ended });
      }
      throw this.none();
    } finally {
      this.inFlight--;
      this.rest();
    }
  }

  /** A `mobile:` command of Appium's, or a script of the service's. */
  execute(script: string, args?: Record<string, unknown>) {
    return this.send('POST', 'execute/sync', { script, args: args ? [args] : [] });
  }

  /** Begins the wait after which nobody is taken to use the device. */
  private rest() {
    clearTimeout(this.idle);
    if (!this.up || this.inFlight > 0) return;
    this.idle = setTimeout(() => {
      void this.end(
        `was ended after ${this.idleMinutes} min without a call, so that it costs no more`,
      );
    }, this.idleMs);
    this.idle.unref();
  }

  private over(why: string) {
    clearTimeout(this.idle);
    this.up = undefined;
    this.why = why;
  }

  /** No session to ask: nothing was sent, and nothing that costs money begins by itself. */
  private none(why = this.why) {
    const e = new DeviceError(
      'DEVICE_GONE',
      `the session of ${this.device.id} ${why}`.replace(
        /the session of (.*) has no session/,
        '$1 has no session',
      ),
      'installing the build, as `appdyno test --install` does, starts one on a clean device: its minutes are billed',
      { retryable: false },
    );
    e.unsent = true;
    return e;
  }

  /** Ends the session, one being made too; what could not be told ended is said, or nothing where all is over. */
  async end(why: string): Promise<string | undefined> {
    if (this.asking) this.asking.ended = why;
    const { starting, up } = this;
    if (starting) {
      this.starting = undefined;
      this.why = why;
      const made = starting.catch((e: unknown) => (e instanceof Unheard ? e : undefined));
      const ended = made.then((m) => (m instanceof Unheard ? m.left : m && this.close(m)));
      this.leaves({ made, ended });
    }
    if (up) this.over(why);
    const [left, still] = await Promise.all([up && this.close(up), this.lateEnd()]);
    return left ?? still;
  }

  private leaves(late: NonNullable<CloudSession['late']>) {
    this.late = late;
    void late.ended.then(() => {
      if (this.late === late) this.late = undefined;
    });
  }

  /** What the end of one still being made came to, which is waited for as long as an end can. */
  private async lateEnd() {
    const { late } = this;
    if (!late) return undefined;
    const made = await Promise.race([
      late.made,
      new Promise<'late'>((r) => setTimeout(r, this.madeMs, 'late').unref()),
    ]);
    return made === 'late' ? this.mayRun('a session was still being made') : late.ended;
  }

  private async close({ id }: Running) {
    const { service } = this.http;
    const ended = await this.http
      .send('DELETE', `${service.hub}/session/${id}`, { ms: END_MS, own: true })
      .then(valueOf)
      .then(
        () => true,
        // one the service ended before is as over
        (e: unknown) => e instanceof SessionOver,
      );
    return ended ? undefined : this.mayRun(`${service.name} did not say session ${id} ended`);
  }

  private mayRun(what: string) {
    const { service } = this.http;
    return `${what}: end it at ${service.dashboard}, else it ends by itself after 5 min without a call`;
  }
}

/** `made`, or the client's cancel, whichever comes first. */
function orCancelled<T>(made: Promise<T>): Promise<T> {
  const signal = callSignal();
  if (!signal) return made;
  let stop: (() => void) | undefined;
  const stopped = new Promise<never>((_, reject) => {
    stop = () => reject(cancelled('the start of a session'));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
  return Promise.race([made, stopped]).finally(
    () => stop && signal.removeEventListener('abort', stop),
  );
}
