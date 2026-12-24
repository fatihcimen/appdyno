/** The devices a run names, and which kind each is by the shape of its id. */
export const SIMULATOR = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;
export const IPHONE = /^[0-9A-F]{8}-[0-9A-F]{16}$|^[0-9a-f]{40}$/i;

/** Where a suite is told of a device: some name several. */
const NAMED = [
  'APPDYNO_ANDROID_SERIAL',
  'APPDYNO_IOS_UDID',
  // the hub's room between two simulators: a wait that ran out names both, not only the first
  'APPDYNO_IOS_UDID_2',
  'APPDYNO_IPHONE_UDID',
  'APPDYNO_HUB_SIM',
  'APPDYNO_HUB_SIMULATOR',
  'APPDYNO_HUB_DEVICES',
  'APPDYNO_NETPANE_SIM',
  'APPDYNO_VIEWS_DEVICE',
  'APPDYNO_PAIR',
  'APPDYNO_SEVERAL',
  'APPDYNO_PASSCODE_EMULATOR',
  'APPDYNO_PASSCODE_IPHONE',
];

export const devicesOfRun = (env: Record<string, string | undefined> = process.env) => [
  ...new Set(NAMED.flatMap((name) => env[name]?.split(',') ?? [])),
];
