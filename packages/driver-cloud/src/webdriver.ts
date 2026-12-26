import { DeviceError, type ErrorCode } from '@appdyno/protocol';
import { saidIn, type Answer } from './http.js';
import { textAt } from './service.js';

/** The failures a caller can act on: https://www.w3.org/TR/webdriver2/#errors */
const CODES: Record<string, ErrorCode> = {
  'no such element': 'NOT_FOUND',
  'stale element reference': 'STALE',
  'invalid argument': 'INVALID_ARGUMENT',
  'invalid selector': 'INVALID_ARGUMENT',
  'unknown command': 'UNSUPPORTED',
  'unknown method': 'UNSUPPORTED',
  'unsupported operation': 'UNSUPPORTED',
  timeout: 'TIMEOUT',
  'script timeout': 'TIMEOUT',
};

/** What says that the session is over, and not this one command: the hub's word for it, or a service's own. */
const OVER =
  /invalid session id|IDLE_TIMEOUT|SESSION_LIMIT|SO_TIMEOUT|session.{0,40}(terminated|not started|timed out)|terminated because/i;

/** The device's session has ended at the service: `DEVICE_GONE`, which no second try mends. */
export class SessionOver extends DeviceError {
  constructor(said: string) {
    super('DEVICE_GONE', said, undefined, { retryable: false });
  }
}

/** The `value` of a WebDriver answer, or its failure. */
export function valueOf({ status, body }: Answer): unknown {
  const error = textAt(body, 'value', 'error');
  if (!error && status < 400)
    return typeof body === 'object' && body !== null
      ? (body as { value?: unknown }).value
      : undefined;
  const said = (saidIn(body) ?? `HTTP ${status}`).split('\n')[0] ?? '';
  if (OVER.test(`${error ?? ''} ${said}`)) throw new SessionOver(said);
  throw new DeviceError(
    CODES[error ?? ''] ?? 'INTERNAL',
    `the device refused: ${said.slice(0, 400)}`,
  );
}
