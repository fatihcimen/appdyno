import type { InstallAnswers } from './install-consent.js';
import type { OnCable } from './unheard.js';

export type AndroidOptions = {
  /**
   * How long the first call after a drop waits for an unplugged or rebooting device to come back before it reaches the
   * agent (0: not at all); later calls are refused at once until adb lists it again. Only a read is sent again on a
   * connection that dropped under it: an action may have happened.
   */
  reconnectWaitMs?: number;
  takeover?: boolean | undefined;
  /** Off: the device's animations are off while this host is connected (docs/reference/protocol.md "Animations"). */
  animations?: 'on' | 'off' | undefined;
  /** What an install may answer on the phone (docs/reference/protocol.md "A phone's install prompts"). */
  installAnswers?: InstallAnswers | undefined;
  /** What this Mac's USB bus shows, for a phone that adb does not list. */
  usb?: OnCable | undefined;
};
