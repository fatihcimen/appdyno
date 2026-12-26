import { callSignal, cancelled } from '@appdyno/core';
import { DeviceError, type ErrorCode } from '@appdyno/protocol';
import { textAt, type CloudKeys, type CloudService } from './service.js';

export type Answer = { status: number; body: unknown };

type Ask = {
  body?: unknown;
  ms: number;
  /** The client's cancel does not reach it. */
  own?: boolean;
};

/** A service's requests, with the account's keys on each and in nothing that comes back. */
export class CloudHttp {
  private readonly auth: string;

  constructor(
    readonly service: CloudService,
    private readonly keys: CloudKeys,
  ) {
    this.auth = Buffer.from(`${keys.user}:${keys.key}`).toString('base64');
  }

  get account(): CloudKeys {
    return this.keys;
  }

  /** `text` with neither the user name nor the key in it, whatever a service repeats in an error. */
  hide(text: string) {
    return [this.auth, this.keys.key, this.keys.user].reduce(
      (said, secret) => (secret ? said.replaceAll(secret, '•••') : said),
      text,
    );
  }

  async send(method: string, url: string, { body, ms, own }: Ask): Promise<Answer> {
    const { name } = this.service;
    const over = AbortSignal.timeout(ms);
    const client = own ? undefined : callSignal();
    const form = body instanceof FormData;
    try {
      const res = await fetch(url, {
        method,
        headers: {
          authorization: `Basic ${this.auth}`,
          accept: 'application/json',
          ...(body !== undefined && !form && { 'content-type': 'application/json; charset=utf-8' }),
        },
        ...(body !== undefined && { body: form ? body : JSON.stringify(body) }),
        signal: AbortSignal.any([over, ...(client ? [client] : [])]),
      });
      const text = await res.text();
      if (res.status === 401) throw this.wrongKeys();
      // a refusal's words reach an answer; what a device shows is given as it is
      return { status: res.status, body: parsed(res.status >= 400 ? this.hide(text) : text) };
    } catch (e) {
      if (e instanceof DeviceError) throw e;
      if (client?.aborted) throw cancelled(name);
      if (over.aborted)
        throw new DeviceError(
          'TIMEOUT',
          `${name} did not answer within ${Math.round(ms / 1000)} s`,
        );
      throw new DeviceError(
        'OFFLINE',
        `${name} cannot be reached: ${this.hide(causeOf(e))}`,
        `it is at ${new URL(url).host}: check this machine's network and its proxy`,
        { cause: e },
      );
    }
  }

  /** A REST call's answer, or its refusal in the service's words. */
  async rest(method: string, url: string, ask: Ask) {
    const { status, body } = await this.send(method, url, ask);
    if (status >= 400) throw refusalOf(this.service, status, saidIn(body) ?? `HTTP ${status}`);
    return body;
  }

  private wrongKeys() {
    const { name, env } = this.service;
    return new DeviceError(
      'PERMISSION_REQUIRED',
      `${name} refused the user name and key in ${env.join(' and ')}`,
      `set both to what ${name}'s account page shows, in the environment appdyno starts in`,
    );
  }
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** Whether a request without an answer may have reached the service: it timed out, or its connection dropped. */
export const mayHaveGone = (e: unknown): e is DeviceError =>
  e instanceof DeviceError &&
  (e.code === 'TIMEOUT' ||
    /^(ECONNRESET|EPIPE|ETIMEDOUT|UND_ERR_(SOCKET|HEADERS_TIMEOUT|BODY_TIMEOUT))$/.test(
      String((e.cause as { cause?: { code?: string } } | undefined)?.cause?.code),
    ));

/** What a failed fetch says of its cause, as `ENOTFOUND`: its own message is only "fetch failed". */
function causeOf(e: unknown) {
  if (!(e instanceof Error)) return String(e);
  const { cause } = e;
  return cause instanceof Error
    ? cause.message || String((cause as { code?: string }).code)
    : e.message;
}

/** The words of a refusal, wherever a service puts them. */
export const saidIn = (body: unknown) =>
  textAt(body, 'value', 'message') ??
  textAt(body, 'message') ??
  textAt(body, 'error') ??
  (typeof body === 'string' && body.trim() ? body.trim().slice(0, 300) : undefined);

/**
 * What a refusal of either service means here, by its words. BrowserStack's carry a code of its own:
 * https://www.browserstack.com/docs/app-automate/appium/error-codes
 */
const MEANINGS: { said: RegExp; code: ErrorCode; hint: (s: CloudService) => string }[] = [
  {
    said: /UI_STOPPED/,
    code: 'CANCELLED',
    hint: (s) => `someone stopped it at ${s.dashboard}: install the build again for a new one`,
  },
  {
    said: /PARALLELS_IN_USE|QUEUE_(SIZE|TIME)|parallel|concurrency|queue/i,
    code: 'DEVICE_CLAIMED',
    hint: (s) => `end a session at ${s.dashboard}, or try again once one has ended`,
  },
  {
    said: /INVALID_DEVICE|DEPRECATED_DEVICE|NO_DEVICE|OS_VERSION|device.{0,40}not (available|found)|platformVersion/i,
    code: 'NOT_FOUND',
    hint: () =>
      'the list of devices with `cloud`, as `appdyno devices --cloud` prints it, names those offered',
  },
  {
    said: /_APP_|APP_(CAP|URL)|LAUNCH_APP|install|lt:\/\/|bs:\/\//i,
    code: 'INVALID_ARGUMENT',
    hint: () =>
      'the build must be for a real phone: a signed .ipa, or an .apk with the libraries of an ARM phone',
  },
  {
    said: /NOT_AVAILABLE_IN_CURRENT_PLAN|upgrade|expired/i,
    code: 'PERMISSION_REQUIRED',
    hint: (s) => `see what the account's plan has at ${s.dashboard}`,
  },
];

export function refusalOf(service: CloudService, status: number, said: string) {
  const line = said.split('\n')[0]?.trim() ?? said;
  const meaning = MEANINGS.find((m) => m.said.test(line));
  return new DeviceError(
    meaning?.code ?? 'INTERNAL',
    `${service.name} refused: ${line.slice(0, 400)}${meaning ? '' : ` (${status})`}`,
    meaning?.hint(service),
  );
}
