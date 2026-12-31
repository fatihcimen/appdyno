import type { Mirror } from './port.js';

/** Whether a person can see a session's window, and what that means for its device's screen. */
export class MirrorSight {
  /** `dark`: no one can see the window, and the screen went dark meanwhile. */
  private at: 'seen' | 'unseen' | 'dark' = 'seen';
  /** Its window shows another device. */
  private left = false;

  constructor(
    private readonly mirror: Mirror,
    private readonly wakeIfDark: () => unknown,
  ) {}

  /** A screen that went dark while no one could see it is lit for the person back at it; one they locked stays so. */
  seen(on: boolean) {
    this.mirror.keepLit?.(on);
    if (on && this.at === 'dark') this.wakeIfDark();
    this.at = on ? 'seen' : 'unseen';
  }

  /**
   * Left for another device, a screen goes by its own timeout: shown again it may be dark, and is lit as at a start.
   * Resolved with whether its window shows it still.
   */
  async shown(on: boolean) {
    this.mirror.inSight?.(on);
    const back = on && this.left;
    this.left = !on;
    if (back) await this.mirror.wake?.().catch(() => undefined);
    return !this.left;
  }

  wentDark() {
    if (this.at === 'unseen') this.at = 'dark';
  }
}
