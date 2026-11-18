import { Adb, androidProvider, type InstallAnswers } from '@appdyno/driver-android';
import {
  iosSerial,
  iphoneProvider,
  simulatorProvider,
  type PhoneSigning,
} from '@appdyno/driver-apple';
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
  signing?: PhoneSigning,
) => [
  androidProvider(new Adb(), {
    takeover,
    ...(animations && { animations }),
    ...(installAnswers && { installAnswers }),
  }),
  ...(hostCan('iOS')
    ? [simulatorProvider(undefined, simulator), iphoneProvider(undefined, signing)]
    : [iosElsewhere]),
];
