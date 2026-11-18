import { Duplex, PassThrough } from 'node:stream';
import { RpcClient, sleep, TIMEOUTS, type TreeOptions } from '@appdyno/core';
import {
  DeviceError,
  encodeBinary,
  encodeJson,
  FRAME_JSON,
  FrameDecoder,
  PROTOCOL,
  rpcCode,
  type ErrorCode,
  type Method,
} from '@appdyno/protocol';
import { loadPhoneStream } from './mirror-phone.js';
import { bareAgent, type BareAgent } from './phone-bare-agent.js';
import { RUNNER_HINT } from './phone-keys.js';
import type { BarePhoneLink, PhoneStreamModule } from './phone-stream-port.js';
import { IosPhoneDevice } from './phone.js';
import { HOME_SCREEN_APP } from './platform-screen.js';

/** As long as a phone's lock screen takes to go after a press. */
const WAKE_MS = 1_500;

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

/**
 * An iPhone on iOS 27 driven with nothing installed on it and no signing: what the runner would answer is answered here
 * by the phone's own services, and its words and their places are the screen picture's. What the runner alone does is
 * refused, naming it.
 */
export class IosBarePhone extends IosPhoneDevice {
  private link: BarePhoneLink | undefined;

  constructor(
    serial: string,
    private readonly load: () => Promise<
      Pick<PhoneStreamModule, 'bare'> | undefined
    > = loadPhoneStream,
  ) {
    super(serial);
  }

  protected override async startAgent() {
    const stream = await this.load();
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

  /** The host polls: nothing on the phone waits for a change. */
  protected override get waits() {
    return false;
  }

  /** The home screen app has no read of its own here: what it shows over an app is in the picture already. */
  override systemTree() {
    return Promise.resolve(undefined);
  }

  /** Lets go of the phone's connection: no runner is stopped, as none was started, and another's is not ours. */
  override stopAgent() {
    const rpc = this.rpc;
    this.rpc = undefined;
    rpc?.close();
    this.dropLink();
    return Promise.resolve();
  }

  protected override restartStuck(rpc: RpcClient) {
    if (this.rpc === rpc) this.rpc = undefined;
    rpc.close();
    this.dropLink();
    return Promise.resolve(undefined);
  }

  override close() {
    super.close();
    this.dropLink();
  }

  override xctMetrics(): never {
    throw new DeviceError(
      'UNSUPPORTED',
      'measuring needs the signed runner: this iPhone is driven with nothing installed',
      RUNNER_HINT,
    );
  }

  /**
   * A dark screen is woken, and with no passcode its lock screen opened, before it is read, as the runner's read does:
   * the first press wakes it to the lock screen, the next opens it.
   */
  override async tree(opts: TreeOptions = {}) {
    const read = await super.tree(opts);
    if (opts.asItIs || !read.dark) return read;
    if ((await this.ctl.lockState()).passcodeRequired)
      throw new DeviceError(
        'DEVICE_LOCKED',
        `${this.serial} is locked behind its passcode`,
        'unlock it by hand: no tool can answer a passcode',
      );
    this.link?.freshInput();
    await this.key('home', { settle: false });
    await sleep(WAKE_MS);
    if ((await this.foreground()) === HOME_SCREEN_APP) await this.key('home', { settle: false });
    await sleep(WAKE_MS);
    return super.tree(opts);
  }
}
