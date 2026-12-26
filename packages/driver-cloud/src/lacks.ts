import {
  cannot,
  PUSH_TYPES,
  type CannotWhy,
  type DeviceEvents,
  type DeviceSettings,
  type MeasureSource,
  type Mirror,
  type ScreenRecorder,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

const WHY =
  'a phone in the cloud is reached by its touches, its page source and its pictures alone';
const LOCAL = 'use a simulator, an emulator or a phone joined to this machine for it';

/** What a device of a service has no way of, in one voice. */
export const lacks = (what: string, hint = LOCAL) =>
  new DeviceError('UNSUPPORTED', `${what}: ${WHY}`, hint);

const never = (what: string, hint?: string) => (): Promise<never> =>
  Promise.reject(lacks(what, hint));

const unmeasured = (what: string) => cannot(what, { reason: WHY, hint: LOCAL } satisfies CannotWhy);

export const cloudMeasures: MeasureSource = {
  slowReads: [],
  framesByProbe: false,
  symbolFiles: false,
  cpu: unmeasured('CPU'),
  memory: unmeasured('memory'),
  anonMemory: unmeasured('anonymous memory by process state'),
  surfaceFrames: unmeasured("a surface's frames"),
  frames: unmeasured('frames'),
  frameMarks: unmeasured('frames'),
  framesDuring: unmeasured('frames'),
  resetFrames: unmeasured('frames'),
  vitals: unmeasured('the device state'),
  launch: unmeasured('launch time'),
  buildType: unmeasured('the build type'),
  baselineProfile: unmeasured('a Baseline Profile'),
  attachProbe: unmeasured('through a frame probe'),
  threads: unmeasured('per-thread CPU'),
  network: unmeasured('network bytes'),
  energy: unmeasured('energy'),
  battery: unmeasured('wake locks, wakeups and jobs'),
  exits: unmeasured('crash and ANR exits'),
  startInfo: unmeasured('start info'),
  size: unmeasured('app size'),
  heapProfile: unmeasured('a heap profile'),
  hangs: unmeasured('hangs'),
  xctMetrics: unmeasured("XCTest's metrics"),
  cpuProfile: unmeasured('a CPU profile'),
  heap: unmeasured('a heap dump'),
  frameTrace: unmeasured('a frame trace'),
};

/** The turn of the screen, as WebDriver reads and sets it, is the one condition there. */
export const cloudSettings = (turn: {
  get(): Promise<string>;
  set(value: string): Promise<unknown>;
}): DeviceSettings => {
  const no = (name: string) => Promise.reject(lacks(`${name} is not read or set there`));
  return {
    get: (name) => (name === 'orientation' ? turn.get() : no(name)),
    set: (name, value) =>
      name === 'orientation' ? turn.set(value).then(() => undefined) : no(name),
  };
};

const PUSH = 'no push is sent there from this machine';

export const cloudEvents: DeviceEvents = {
  pushRoutes: () => Promise.resolve(PUSH_TYPES.map((type) => ({ type, why: PUSH }))),
  push: never(PUSH),
  biometric: never('no biometric answer is given there'),
  resetKeychain: never('its keychain is not emptied from here'),
  call: never('no call comes in there'),
  sms: never('no message comes in there'),
  cannot: () => WHY,
};

/** Every session is filmed by its service, which is where its video is. */
export const FILMED = 'the service films each session: its page has the video';

export const cloudRecorder: ScreenRecorder = {
  extension: 'mp4',
  start: never('the screen is not recorded from here', FILMED),
  stop: never('the screen is not recorded from here', FILMED),
};

const NO_WINDOW = 'there is no live window of it';

export const cloudMirror: Mirror = {
  check: () =>
    Promise.resolve({ ok: false, need: 'not-supported', detail: `${NO_WINDOW}: ${WHY}` }),
  open: never(NO_WINDOW, FILMED),
  keyframe: never(NO_WINDOW, FILMED),
  input: never(NO_WINDOW, FILMED),
  keyOf: () => undefined,
  close: () => Promise.resolve(),
  watch: () => () => undefined,
};
