import type { DeviceProvider, ListedDevice, OfferedDevice, PlatformScreen } from '@appdyno/core';
import { DeviceError, type Platform } from '@appdyno/protocol';
import type { AppIdOf } from './apps.js';
import { browserstack } from './browserstack.js';
import { CloudDevice } from './device.js';
import { CloudHttp } from './http.js';
import type { CloudKeys, CloudService, Wanted } from './service.js';
import { testmu } from './testmu.js';

const LIST_MS = 30_000;

type Given = {
  /** How each platform's screens are told: its driver's own rules. */
  screens: Record<Platform, PlatformScreen>;
  /** How the id in each platform's build is read. */
  idOf: Record<Platform, AppIdOf>;
  env?: Record<string, string | undefined>;
  services?: CloudService[];
  idleMs?: number;
};

const SERVICES = [browserstack(), testmu()];

/**
 * The phones of the services this tool knows, each named `<service>:<model>-<version>`. None is listed until it is
 * used, as a service has hundreds; `cloud.offered` asks for them.
 */
export function cloudProvider(given: Given): DeviceProvider {
  const { env = process.env, services = SERVICES } = given;
  const opened = new Map<string, CloudDevice>();
  const serviceOf = (serial: string) => services.find((s) => serial.startsWith(`${s.id}:`));
  const keysOf = ({ env: [user, key] }: CloudService): CloudKeys | undefined =>
    env[user] && env[key] ? { user: env[user], key: env[key] } : undefined;
  const httpOf = (service: CloudService) => {
    const keys = keysOf(service);
    if (keys) return new CloudHttp(service, keys);
    throw new DeviceError(
      'PERMISSION_REQUIRED',
      `${service.name} needs a user name and an access key`,
      `set ${service.env.join(' and ')} in the environment appdyno starts in`,
    );
  };

  return {
    handles: (serial) => serviceOf(serial) !== undefined,
    // a device is one here while this process has a session on it, so that a list costs no request
    list: () =>
      Promise.resolve(
        [...opened.values()]
          .filter((d) => d.agentUp)
          .map((d): ListedDevice => ({
            serial: d.serial,
            state: 'cloud',
            ready: true,
            model: d.hello.model,
          })),
      ),
    open(serial) {
      const service = serviceOf(serial);
      if (!service) throw new DeviceError('NOT_FOUND', `no service has ${serial}`);
      const wanted = wantedOf(service, serial);
      const device = new CloudDevice(
        wanted,
        httpOf(service),
        given.screens[wanted.platform],
        given.idOf[wanted.platform],
        given.idleMs,
      );
      opened.set(serial, device);
      return device;
    },
    cloud: {
      async offered(words) {
        const keyed = services.filter((s) => keysOf(s));
        if (keyed.length === 0)
          throw new DeviceError(
            'PERMISSION_REQUIRED',
            `no key of a device service is set: ${services.map((s) => `${s.env.join(' and ')} for ${s.name}`).join('; ')}`,
            'set both of one in the environment appdyno starts in',
          );
        const all = await Promise.all(keyed.map((s) => offeredBy(httpOf(s))));
        return all.flat().filter((d) => matches(d, words));
      },
    },
  };
}

/** `browserstack:Google Pixel 9-16.0` in its parts: the version follows the last dash, as a model may have one. */
export function wantedOf(service: CloudService, serial: string): Wanted {
  const [, model, version] = /^[^:]+:(.+)-([^-]+)$/.exec(serial) ?? [];
  if (!model || !version)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `${serial} does not name a device and its version, as ${service.id}:Google Pixel 9-16.0 does`,
      'the list of devices with `cloud`, as `appdyno devices --cloud` prints it, names those offered',
    );
  return {
    id: serial,
    platform: /^(iPhone|iPad|iPod)/i.test(model) ? 'ios' : 'android',
    model,
    version,
  };
}

async function offeredBy(http: CloudHttp) {
  const { devices } = http.service;
  const answers = await Promise.all(
    devices.urls.map((url) => http.rest('GET', url, { ms: LIST_MS })),
  );
  // a service lists a kind of device once for each phone it has of it: free where any is
  const kinds = new Map<string, OfferedDevice>();
  for (const d of answers.flatMap((a) => devices.read(a))) {
    const known = kinds.get(d.id);
    if (!known || (known.busy && !d.busy)) kinds.set(d.id, d);
  }
  return [...kinds.values()];
}

/** Every word is in the device's id or its platform, as `pixel 16` or `browserstack ios`. */
const matches = (d: OfferedDevice, words: string) =>
  words
    .toLowerCase()
    .split(/\s+/)
    .every((w) => `${d.id} ${d.platform}`.toLowerCase().includes(w));
