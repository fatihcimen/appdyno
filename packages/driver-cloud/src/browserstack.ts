import {
  at,
  LISTED_AS,
  listOf,
  offered,
  SERVICE_IDLE_S,
  textAt,
  type CloudService,
} from './service.js';

/**
 * BrowserStack App Automate, as its documentation has it:
 * https://www.browserstack.com/app-automate/capabilities
 * https://www.browserstack.com/docs/app-automate/api-reference/appium/apps (and `sessions`, `plan`, `devices`)
 */
export const browserstack = (
  hosts = {
    hub: 'https://hub-cloud.browserstack.com/wd/hub',
    api: 'https://api-cloud.browserstack.com/app-automate',
  },
): CloudService => ({
  id: 'browserstack',
  name: 'BrowserStack',
  env: ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY'],
  hub: hosts.hub,
  dashboard: 'https://app-automate.browserstack.com/dashboard',
  capabilities: ({ platform, model, version }, app, { user, key }) => ({
    platformName: platform,
    'appium:platformVersion': version,
    'appium:deviceName': model,
    'appium:app': app,
    // Appium's own limit, 60 s unless asked for: it would end a session that waits for a person's answer
    'appium:newCommandTimeout': SERVICE_IDLE_S,
    'bstack:options': {
      userName: user,
      accessKey: key,
      buildName: LISTED_AS,
      sessionName: LISTED_AS,
      appiumVersion: '3.9.0',
      idleTimeout: SERVICE_IDLE_S,
      // what is typed is masked in the session's text log alone: its Appium log and the video show it
      maskCommands: 'setValues',
    },
  }),
  upload: {
    url: `${hosts.api}/upload`,
    fields: (file, _name, customId) => ({ file, custom_id: customId }),
  },
  earlier: (customId) => `${hosts.api}/recent_apps/${customId}`,
  // one app of an upload, or the list of those with the id, the newest first
  appOf: (answer) => textAt(listOf(answer)[0] ?? answer, 'app_url'),
  devices: {
    urls: [`${hosts.api}/devices.json`],
    read: (answer) =>
      listOf(answer).flatMap((d) =>
        offered('browserstack', {
          os: textAt(d, 'os'),
          model: textAt(d, 'device'),
          version: textAt(d, 'os_version'),
        }),
      ),
  },
  room: {
    url: `${hosts.api}/plan.json`,
    read: (answer) => {
      const running = at(answer, 'parallel_sessions_running');
      const allowed = at(answer, 'parallel_sessions_max_allowed');
      return typeof running === 'number' && typeof allowed === 'number'
        ? { running, allowed }
        : undefined;
    },
  },
  page: {
    url: (session) => `${hosts.api}/sessions/${session}.json`,
    // `public_url` opens for anyone who has it, so it is never given
    read: (answer) => textAt(answer, 'automation_session', 'browser_url'),
  },
  verdict: (passed, reason) =>
    `browserstack_executor: ${JSON.stringify({
      action: 'setSessionStatus',
      arguments: { status: passed ? 'passed' : 'failed', reason },
    })}`,
});
