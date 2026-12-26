import { Duplex, PassThrough } from 'node:stream';
import { noteOnDevice, RpcClient, sleep, TIMEOUTS, type TreeOptions } from '@appdyno/core';
import {
  DeviceError,
  LOCKED_HINT,
  encodeBinary,
  encodeJson,
  FRAME_JSON,
  FrameDecoder,
  PROTOCOL,
  rpcCode,
  type ErrorCode,
  type Method,
  type Tree,
} from '@appdyno/protocol';
import { loadPhoneStream } from './mirror-phone.js';
import { bareAgent, type BareAgent } from './phone-bare-agent.js';
import { BARE_SAID, driveOf, phoneOs, runnerAtHand, type Drive } from './phone-drive.js';
import { RUNNER_HINT } from './phone-keys.js';
import type { SettingsHands } from './settings-app.js';
import type { BarePhoneLink, PhoneStreamModule } from './phone-stream-port.js';
import { IosPhoneDevice } from './phone.js';
import { HOME_SCREEN_APP } from './platform-screen.js';
import type { GivenSigning } from './signing.js';

/** As long as a phone's lock screen takes to go after a press. */
const WAKE_MS = 1_500;
/**
 * What the phone's list of processes marks in front on its lit lock screen, behind a passcode, on iOS 27.2: a read then
 * holds one text. shortcut: seen once, by that id alone; the passcode check judges, so another screen it marks costs one
 * check. Upgrade if a lit lock screen is seen marked otherwise.
 */
const LOCK_FRONT = 'com.apple.AccessibilityUIServer';

type Call = { id: number; method: string; params: Record<string, unknown> };

/**
 * An agent in this process, spoken to as the runner is: each call answered by `agent`, or refused as a runner's alone.
 * Once the phone's connection has ended every call says the agent is gone, and the device opens it again.
 */
function inProcess(agent: BareAgent, link: BarePhoneLink): RpcClient {
  const [toAgent, toHost] = [new PassThrough(), new PassThrough()];
  const decoder = new FrameDecoder();
  const reply = (id: number, body: object) =>
    toHost.write(encodeJson({ jsonrpc: '2.0', id, ...body }));
  const answer = async ({ id, method, params }: Call) => {
    try {
      const ended = link.ended();
      if (ended)
        throw new DeviceError('AGENT_UNAVAILABLE', `the phone's connection ended: ${ended}`);
      const handler = agent[method as Method] as
        ((p: unknown) => ReturnType<NonNullable<BareAgent['act']>>) | undefined;
      if (!handler)
        throw new DeviceError(
          'UNSUPPORTED',
          `${method} needs the signed runner: this iPhone is driven with nothing installed`,
          RUNNER_HINT,
        );
      const { result, binary } = await handler(params);
      if (binary) toHost.write(encodeBinary(id, binary));
      reply(id, { result });
    } catch (e) {
      const code: ErrorCode = e instanceof DeviceError ? e.code : 'INTERNAL';
      const hint = e instanceof DeviceError ? e.hint : undefined;
      const message = e instanceof Error ? e.message : String(e);
      reply(id, { error: { code: rpcCode(code), message, data: { code, ...(hint && { hint }) } } });
    }
  };
  toAgent.on('data', (b: Buffer) => {
    for (const f of decoder.push(b))
      // a cancel stops nothing here: the work runs to its end, and its answer is dropped
      if (f.type === FRAME_JSON && (f.message as Call).method !== 'cancel')
        void answer(f.message as Call);
  });
  return new RpcClient(Duplex.from({ readable: toHost, writable: toAgent }));
}

/** How an iPhone opened by its provider chooses its drive, at its first start. */
export type DriveChoice = {
  signing?: GivenSigning;
  /** The phone's iOS: lockdown's, by the cable. */
  osVersion?: (udid: string) => Promise<string | undefined>;
};

/**
 * An iPhone on iOS 27 driven with nothing installed on it and no signing: what the runner would answer is answered here
 * by the phone's own services, and its words and their places are the screen picture's. What the runner alone does is
 * refused, naming it. Given a choice, it chooses at its first start: the runner where one is at hand or the phone is on
 * an older iOS, else bare, said once; given none, it is bare.
 */
export class IosBarePhone extends IosPhoneDevice {
  private link: BarePhoneLink | undefined;
  /** How it is driven: by the runner, or with nothing installed. Undefined until a choice is made at its first start. */
  drive: Drive | undefined;

  constructor(
    serial: string,
    private readonly load: () => Promise<
      Pick<PhoneStreamModule, 'bare'> | undefined
    > = loadPhoneStream,
    private readonly choice?: DriveChoice,
  ) {
    super(serial, choice?.signing);
    if (!choice) this.drive = 'bare';
  }

  private get byRunner() {
    return this.drive === 'runner';
  }

  /** The runner where one is at hand, the phone is older than iOS 27, or nothing in this build reaches it bare. */
  private async choose(reaches: boolean): Promise<Drive> {
    const { signing, osVersion = phoneOs } = this.choice ?? {};
    if (!reaches || runnerAtHand(this.serial, signing)) return 'runner';
    const drive = driveOf(false, await osVersion(this.serial).catch(() => undefined));
    if (drive === 'bare') noteOnDevice(this.serial, BARE_SAID);
    return drive;
  }

  protected override async startAgent() {
    const stream = this.byRunner ? undefined : await this.load();
    this.drive ??= await this.choose(stream !== undefined);
    if (this.byRunner) return super.startAgent();
    if (!stream)
      throw new DeviceError(
        'UNSUPPORTED',
        'this build holds no way to reach an iPhone with nothing installed',
        RUNNER_HINT,
      );
    this.dropLink();
    const link = (this.link = await stream.bare(this.serial));
    const rpc = inProcess(
      bareAgent(link, (format, maxPx) => this.mirror.screenshot(format, maxPx)),
      link,
    );
    const { result } = await rpc.call(
      'hello',
      { token: '', protocol: PROTOCOL.major },
      { timeoutMs: TIMEOUTS.hello },
    );
    return { rpc, hello: result, started: false };
  }

  private dropLink() {
    this.link?.close();
    this.link = undefined;
  }

  /** Bare, the host polls: nothing on the phone waits for a change. */
  protected override get waits() {
    return this.byRunner && super.waits;
  }

  /** The home screen app has no read of its own bare: what it shows over an app is in the picture already. */
  override systemTree() {
    return this.byRunner ? super.systemTree() : Promise.resolve(undefined);
  }

  /** Lets go of the phone's connection: no runner is stopped, as none was started, and another's is not ours. */
  override stopAgent() {
    if (this.byRunner) return super.stopAgent();
    const rpc = this.rpc;
    this.rpc = undefined;
    rpc?.close();
    this.dropLink();
    return Promise.resolve();
  }

  protected override restartStuck(rpc: RpcClient) {
    if (this.byRunner) return super.restartStuck(rpc);
    if (this.rpc === rpc) this.rpc = undefined;
    rpc.close();
    this.dropLink();
    return Promise.resolve(undefined);
  }

  override close(forGood = false) {
    super.close(forGood);
    this.dropLink();
  }

  override xctMetrics(bundle: string, test: 'launch' | 'hitches') {
    if (this.byRunner) return super.xctMetrics(bundle, test);
    throw new DeviceError(
      'UNSUPPORTED',
      'measuring needs the signed runner: this iPhone is driven with nothing installed',
      RUNNER_HINT,
    );
  }

  /** Settings is driven by the runner's touches, found by ids the screen picture has none of. */
  protected override async inSettings<T>(run: (h: SettingsHands) => Promise<T>): Promise<T> {
    await this.open();
    if (this.byRunner) return super.inSettings(run);
    throw new DeviceError(
      'UNSUPPORTED',
      "this is set in the phone's Settings app by the signed runner: this iPhone is driven with nothing installed",
      RUNNER_HINT,
    );
  }

  /**
   * The runner types a saved passcode; with nothing installed none is typed, as the phone's key service was not seen to
   * reach its lock screen. Refused before the passcode is read, so nothing is counted.
   */
  override async typePasscode(secret: () => Promise<string>) {
    if (this.byRunner) return super.typePasscode(secret);
    const wanted = await this.ctl.passcodeWanted();
    if (wanted === false) return 'not locked';
    throw new DeviceError(
      'DEVICE_LOCKED',
      `${this.serial} is driven with nothing installed, where a saved passcode is not typed: the signed runner types it`,
      LOCKED_HINT,
    );
  }

  /**
   * With nothing installed the lock screen is the picture's: a dark screen, or the lock screen's own process in front.
   * Its read wakes a dark one and opens it; a lit one it leaves, and that stays refused by name.
   */
  override async openLock() {
    if (this.byRunner) return super.openLock();
    const up = (t: Tree) => t.dark === true || t.windows[0]?.pkg === LOCK_FRONT;
    if (!up(await this.tree({ asItIs: true }))) return 'not locked' as const;
    if ((await this.ctl.lockState()).passcodeRequired) return 'passcode' as const;
    await this.tree();
    if (up(await this.tree({ asItIs: true })))
      throw new DeviceError(
        'DEVICE_LOCKED',
        `${this.serial} stays on its lock screen`,
        LOCKED_HINT,
      );
    return 'opened' as const;
  }

  /**
   * A dark screen is woken, and with no passcode its lock screen opened, before it is read, as the runner's read does:
   * the first press wakes it to the lock screen, the next opens it. A lit lock screen behind a passcode is refused alike.
   */
  override async tree(opts: TreeOptions = {}) {
    const read = await super.tree(opts);
    const onLock = read.dark === true || read.windows[0]?.pkg === LOCK_FRONT;
    if (opts.asItIs || !onLock) return read;
    if ((await this.ctl.lockState()).passcodeRequired)
      throw new DeviceError(
        'DEVICE_LOCKED',
        `${this.serial} is locked behind its passcode`,
        LOCKED_HINT,
      );
    if (!read.dark) return read;
    this.link?.freshInput();
    await this.key('home', { settle: false });
    await sleep(WAKE_MS);
    if ((await this.foreground()) === HOME_SCREEN_APP) await this.key('home', { settle: false });
    await sleep(WAKE_MS);
    return super.tree(opts);
  }
}
