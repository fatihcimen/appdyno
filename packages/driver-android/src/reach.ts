import { DeviceError } from '@appdyno/protocol';
import { sleep } from '@appdyno/core';
import type { Adb } from './adb.js';
import type { AndroidAgentLauncher } from './agent.js';

/** How often a device briefly gone is looked for again: adb's reconnect leaves one for about 110 ms. */
const POLL_MS = 250;

/**
 * The agent of a device that may be briefly gone (an unplugged cable, a reboot, adb's reconnect): the agent may still
 * run there, and its state file finds it. Every way to the agent starts here, and calls at once share one start, so a
 * drop is waited for once, at most `waitMs`, up to the first connect that does not find the device gone. A device still
 * gone then is marked so: each later call looks at adb's list once, and is refused at once, or finds it listed again
 * and goes on.
 */
export class AgentReach {
  /** When a wait for the device ran out with it still gone. */
  private goneSince: number | undefined;

  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
    private readonly launcher: AndroidAgentLauncher,
    private readonly waitMs: number,
  ) {}

  async connect() {
    if (this.goneSince !== undefined) {
      if (!(await this.listed()))
        throw new DeviceError(
          'DEVICE_GONE',
          `${this.serial} is gone: adb has not listed it since ${new Date(this.goneSince).toISOString().slice(11, 19)} UTC, when ${String(this.waitMs / 1000)} s of waiting for it ran out`,
          'connect or start it again until adb devices lists it: the next call reaches it',
        );
      this.goneSince = undefined;
    }
    const end = Date.now() + this.waitMs;
    for (;;) {
      try {
        return await this.launcher.connect();
      } catch (e) {
        if (!(e instanceof DeviceError && e.code === 'DEVICE_GONE')) throw e;
        if (Date.now() >= end) {
          if (this.waitMs > 0) this.goneSince = Date.now();
          throw e;
        }
        // a moment, then until adb lists it again: one it lists may still be connecting
        do await sleep(Math.min(POLL_MS, end - Date.now()));
        while (Date.now() < end && !(await this.listed()));
      }
    }
  }

  private async listed() {
    const all = await this.adb.devices().catch(() => []);
    return all.some((d) => d.serial === this.serial && d.state === 'device');
  }
}
