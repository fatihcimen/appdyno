import {
  at,
  LISTED_AS,
  listOf,
  offered,
  SERVICE_IDLE_S,
  textAt,
  type CloudService,
} from './service.js';

/** The data centres its real devices are listed by. */
const REGIONS = ['us', 'eu', 'ap'];

/** Its Appium 3 drives iOS 15 and later; an earlier one gets the version the service picks. */
const APPIUM_3_FROM_IOS = 15;

/**
 * TestMu AI's real devices, LambdaTest until January 2026: its hosts, its `LT:Options` and its variables keep the old name.
 * https://www.testmuai.com/support/docs/desired-capabilities-in-appium/
 * https://www.testmuai.com/support/docs/upload-apps-on-real-device-cloud/ and https://www.testmuai.com/support/api-doc/
 */
export const testmu = (
  hosts = {
    hub: 'https://mobile-hub.lambdatest.com/wd/hub',
    api: 'https://mobile-api.lambdatest.com/mobile-automation/api/v1',
    apps: 'https://manual-api.lambdatest.com/app',
  },
): CloudService => ({
  id: 'testmu',
  name: 'TestMu',
  env: ['LT_USERNAME', 'LT_ACCESS_KEY'],
  hub: hosts.hub,
  dashboard: 'https://appautomation.lambdatest.com/build',
  capabilities: ({ platform, model, version }, app, { user, key }) => ({
    platformName: platform,
    'LT:Options': {
      w3c: true,
      user,
      accessKey: key,
      platformName: platform,
      deviceName: model,
      platformVersion: version,
      isRealMobile: true,
      app,
      build: LISTED_AS,
      name: LISTED_AS,
      ...((platform === 'android' || Number.parseFloat(version) >= APPIUM_3_FROM_IOS) && {
        appiumVersion: '3.9.0',
      }),
      idleTimeout: SERVICE_IDLE_S,
      // Appium's own limit, 60 s unless asked for: it would end a session that waits for a person's answer
      newCommandTimeout: SERVICE_IDLE_S,
      // the shortest it takes: with no device free by then, the call is refused rather than left waiting
      queueTimeout: 300,
      video: true,
      devicelog: true,
      lambdaMaskCommands: ['setValues'],
      // on by default for iOS: a prompt it answers would be one no flow ever saw
      autoAcceptAlerts: false,
    },
  }),
  upload: {
    url: `${hosts.apps}/upload/realDevice`,
    fields: (file, name, customId) => ({ appFile: file, name, custom_id: customId }),
  },
  earlier: (customId) => `${hosts.apps}/custom_id/${customId}?metadataPresent=true`,
  appOf: (answer) => {
    const app = listOf(answer)[0] ?? answer;
    const id = textAt(app, 'app_id');
    return textAt(app, 'app_url') ?? (id && `lt://${id}`);
  },
  devices: {
    urls: REGIONS.map((region) => `${hosts.api}/list?region=${region}`),
    read: (answer) =>
      listOf(answer).flatMap((d) =>
        offered('testmu', {
          os: textAt(d, 'platformName'),
          model: textAt(d, 'deviceName'),
          version: textAt(d, 'platformVersion'),
          busy: textAt(d, 'deviceStatus')?.toLowerCase() !== 'available',
        }),
      ),
  },
  room: {
    url: `${hosts.api}/org/concurrency`,
    read: (answer) => {
      const running = at(answer, 'data', 'running');
      const allowed = at(answer, 'data', 'max_concurrency');
      return typeof running === 'number' && typeof allowed === 'number'
        ? { running, allowed }
        : undefined;
    },
  },
  verdict: (passed, reason) =>
    `lambda-hook: ${JSON.stringify({
      action: 'setTestStatus',
      arguments: { status: passed ? 'passed' : 'failed', remark: reason },
    })}`,
});
