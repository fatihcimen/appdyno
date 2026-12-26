import {
  Adb,
  androidProvider,
  androidScreen,
  apkId,
  type InstallAnswers,
} from '@appdyno/driver-android';
import {
  iosScreen,
  iosSerial,
  ipaId,
  iphoneProvider,
  simulatorProvider,
  type GivenSigning,
} from '@appdyno/driver-apple';
import { cloudProvider } from '@appdyno/driver-cloud';
import { hostCan, needsMac, type DeviceProvider } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

/** Elsewhere than a Mac an iOS device is listed by nothing, and refused by its serial in one sentence, not left to adb. */
const iosElsewhere: DeviceProvider = {
  list: () => Promise.resolve([]),
  handles: iosSerial,
  open: () => {
    throw new DeviceError('UNSUPPORTED', needsMac('iOS'));
  },
};

/** What this host reaches devices by: of those that take a serial, the last one opens it. */
export const deviceProviders = (
  takeover = false,
  animations?: 'on' | 'off',
  installAnswers?: InstallAnswers,
  simulator: { behind?: boolean } = {},
  signing?: GivenSigning,
) => [
  androidProvider(new Adb(), {
    takeover,
    ...(animations && { animations }),
    ...(installAnswers && { installAnswers }),
  }),
  ...(hostCan('iOS')
    ? [simulatorProvider(undefined, simulator), iphoneProvider(undefined, signing)]
    : [iosElsewhere]),
  // after them, as its names are no other's: a phone of a device service needs no Mac
  cloudProvider({
    screens: { android: androidScreen, ios: iosScreen },
    idOf: (path, platform) => (platform === 'ios' ? ipaId(path) : apkId(path)),
  }),
];
