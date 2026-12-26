import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { androidScreen } from '@appdyno/driver-android';
import { iosScreen } from '@appdyno/driver-apple';
import { browserstack, cloudProvider, testmu } from '@appdyno/driver-cloud';
import { CLOUD_KEYS } from '@appdyno/testing/fake-cloud.js';

export const PIXEL = 'browserstack:Google Pixel 9-16.0';
export const GALAXY = 'browserstack:Samsung Galaxy S25-15.0';
export const IPHONE = 'testmu:iPhone 17-26';

/** The variables a person sets for each service, with the fake's account in them. */
export const CLOUD_ENV = {
  BROWSERSTACK_USERNAME: CLOUD_KEYS.user,
  BROWSERSTACK_ACCESS_KEY: CLOUD_KEYS.key,
  LT_USERNAME: CLOUD_KEYS.user,
  LT_ACCESS_KEY: CLOUD_KEYS.key,
};

const shop = () => Promise.resolve('com.example.shop');

/** The driver as the product has it, its services' hosts the fake's at `url`. */
export const fakeServices = (url: string, env: Record<string, string | undefined> = CLOUD_ENV) =>
  cloudProvider({
    screens: { android: androidScreen, ios: iosScreen },
    idOf: { android: shop, ios: shop },
    env,
    services: [
      browserstack({ hub: `${url}/wd/hub`, api: `${url}/app-automate` }),
      testmu({
        hub: `${url}/wd/hub`,
        api: `${url}/mobile-automation/api/v1`,
        apps: `${url}/app`,
      }),
    ],
  });

export const buildFile = (name: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'appdyno-build-')), name);
  writeFileSync(file, `a build named ${name}`);
  return file;
};
