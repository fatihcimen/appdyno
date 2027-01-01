import { DeviceError } from '@appdyno/protocol';
import { sleep } from '@appdyno/core';
import type { Adb } from './adb.js';
import type { AndroidAgentLauncher } from './agent.js';

/** How often a device briefly gone is looked for again: adb's reconnect leaves one for about 110 ms. */
const POLL_MS = 250;

/**
 * How long one never reached is waited for while adb lists it in no state: a cable put back takes 1 to 3 s, and a serial
 * written wrong was waited for all of `waitMs`, 30 s of an agent's turn.
 */
const NEVER_LISTED_MS = 3_000;

/**
 * The agent of a device that may be briefly gone (an unplugged cable, a reboot, adb's reconnect): the agent may still
 * run there, and its state file finds it. Every way to the agent starts here, and calls at once share one start, so a
 * drop is waited for once, at most `waitMs`, up to the first connect that does not find the device gone; one neither
 * reached nor listed since this began, `NEVER_LISTED_MS`. A device still gone then is marked so: each later call looks at adb's list once, and is refused at once, or finds it listed again
 * and goes on.
 */
export class AgentReach {
  /** When a wait for the device ran out with it still gone. */
  private goneSince: number | undefined;
  /** When the wait began that ran out. */
  private waited = 0;
  /** Whether it was reached, or adb listed it in any state: one that joins is listed as offline first. */
  private known = false;

  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
    private readonly launcher: AndroidAgentLauncher,
    private readonly waitMs: number,
  ) {}

  async connect() {
    if (this.goneSince !== undefined) {
      if (!(await this.look()).ready)
        throw new DeviceError(
          'DEVICE_GONE',
          `${this.serial} is gone: adb has not listed it since ${new Date(this.goneSince).toISOString().slice(11, 19)} UTC, when ${String(this.waited / 1000)} s of waiting for it ran out`,
          'connect or start it again until adb devices lists it: the next call reaches it',
        );
      this.goneSince = undefined;
    }
    const start = Date.now();
    const waits = () => (this.known ? this.waitMs : Math.min(this.waitMs, NEVER_LISTED_MS));
    const left = () => start + waits() - Date.now();
    for (;;) {
      try {
        const agent = await this.launcher.connect();
        this.known = true;
        return agent;
      } catch (e) {
        if (!(e instanceof DeviceError && e.code === 'DEVICE_GONE')) throw e;
        // a refusal may take longer than one never listed is waited for: what adb lists is asked before that is judged
        if (!this.known) await this.look();
        if (left() <= 0) {
          if (this.waitMs === 0) throw e;
          this.goneSince = Date.now();
          this.waited = waits();
          throw this.known ? e : await this.neverListed(e);
        }
        // a moment, then until adb lists it again: one it lists may still be connecting
        do await sleep(Math.min(POLL_MS, left()));
        while (left() > 0 && !(await this.look()).ready);
      }
    }
  }

  /** What adb lists, and whether this device is among it ready for a call. */
  private async look() {
    const all = await this.adb.devices().catch(() => []);
    const own = all.find((d) => d.serial === this.serial);
    if (own) this.known = true;
    return { all, ready: own?.state === 'device' };
  }

  /** The refusal with what adb lists in its place, as the one asked for may be a serial written wrong. */
  private async neverListed(e: DeviceError) {
    const others = (await this.look()).all.map((d) => d.serial);
    const lists = others.length > 0 ? `adb lists ${others.join(', ')}` : 'adb lists no device';
    const then = others.length > 0 ? 'name one that is connected, or connect' : 'connect';
    return new DeviceError(e.code, e.message, `${lists}: ${then} this one and try again`);
  }
}
