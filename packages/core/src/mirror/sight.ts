import type { Mirror } from './port.js';

/** Whether a person can see a session's window, and what that means for its device's screen. */
export class MirrorSight {
  /** `dark`: no one can see the window, and the screen went dark meanwhile. */
  private at: 'seen' | 'unseen' | 'dark' = 'seen';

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

  wentDark() {
    if (this.at === 'unseen') this.at = 'dark';
  }
}
