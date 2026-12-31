import type { InputEvent, Mirror, MirrorOptions } from './port.js';
import type { MirrorClock, MirrorStatus } from './state.js';
import type { ViewerStart } from './viewer.js';
import type { WindowControl } from './viewer-handlers.js';

export type MirrorSessionOptions = {
  mirror: Mirror;
  viewer: ViewerStart;
  options: MirrorOptions;
  title: string;
  /** The person's input is not passed on, and the viewer sends none. */
  noInput?: boolean;
  /** The keyboard, at the first attach and no other: a reconnect or a new viewer never takes it. */
  focus?: boolean;
  /** What a person does goes nowhere until they click it: a window an agent opened. */
  inputOnClick?: boolean;
  clock?: MirrorClock;
  onChange?: (s: MirrorStatus) => void;
  /** A person answered a request, with `cannot` that they could not and why, or with `allow` the app's question. */
  onDone?: (id: string, allow?: boolean, cannot?: string) => void;
  /** How the window draws this device; a viewer that has none draws its own plain frame. */
  look?: Record<string, unknown>;
  /** A press of what is more than one key to the device; `false` leaves it to the device. */
  press?: (name: string) => boolean;
  /** A person's input, before it is the device's: `true` when a pair of windows sends it on itself. */
  takeInput?: (e: InputEvent) => boolean;
  /** A control of the window that is no input: a capture, the Apps pane. */
  onWindow?: (m: WindowControl) => void;
  /** A person's input, once it has left for the device: what watches it is beside a touch, and never in front of one. */
  onInput?: (e: InputEvent) => void;
};
