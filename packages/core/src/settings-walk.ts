import { DeviceError } from '@appdyno/protocol';

/**
 * The device asks for its own passcode on the way, which a person types on the device and no tool does: what was done
 * stays as it is, and the same call again goes on from there.
 */
export class PasscodeWanted extends DeviceError {
  constructor(serial: string, what: string) {
    super(
      'PERMISSION_REQUIRED',
      `${serial} asks for its passcode ${what}: a person types it on the device`,
      'ask the person to type it on the device, and never for the passcode itself; then the same call again goes on from there',
    );
  }
}

/**
 * An alert, or another app's page, stands over Settings that no touch of this tool's brought: whatever it asks is a
 * person's to answer. `what`: its words in quotes, and whose it is where that is known.
 */
export class AlertOver extends DeviceError {
  constructor(what: string | undefined, buttons: string[]) {
    super(
      'PERMISSION_REQUIRED',
      `an alert is over Settings that appdyno did not ask for, ${what || 'whose words only a screenshot shows'}, with ${buttons.join(' and ') || 'no button read'}: it was not touched`,
      'the person answers it, never an agent: tell them what it says, and make the same call again once it is gone. It may ask about an account, a payment or an update, and Allow or OK there is their word',
    );
  }
}

/**
 * `run`, and Settings left after it, whatever it ended in: but the page that asks a person for the passcode stays, and
 * so does an alert that is theirs to answer.
 */
export async function leavingAfter<T>(run: () => Promise<T>, leave: () => Promise<unknown>) {
  let asks = false;
  try {
    return await run();
  } catch (e) {
    asks = e instanceof PasscodeWanted || e instanceof AlertOver;
    throw e;
  } finally {
    if (!asks) await leave();
  }
}
